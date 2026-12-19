from __future__ import annotations

import math
import time
from typing import Any

import httpx
import pandas as pd

CITY_REFERENCE_COORDS: dict[str, tuple[float, float]] = {
    "new york": (40.7128, -74.0060),
    "singapore": (1.3521, 103.8198),
    "paris": (48.8566, 2.3522),
    "lyon": (45.7640, 4.8357),
    "bordeaux": (44.8378, -0.5792),
    "nice": (43.7102, 7.2620),
    "mumbai": (19.0760, 72.8777),
    "bengaluru": (12.9716, 77.5946),
    "guwahati": (26.1445, 91.7362),
    "delhi": (28.6139, 77.2090),
}

_POI_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_SEC = 1800.0


def resolve_coordinates(
    city: str,
    latitude: float | None,
    longitude: float | None,
) -> tuple[float | None, float | None, str]:
    if latitude is not None and longitude is not None:
        return float(latitude), float(longitude), "property_coordinates"
    key = city.strip().lower()
    if key in CITY_REFERENCE_COORDS:
        lat, lon = CITY_REFERENCE_COORDS[key]
        return lat, lon, "city_centroid_fallback"
    return None, None, "unavailable"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.asin(math.sqrt(a))


def fetch_osm_pois(latitude: float, longitude: float, radius_m: int = 1500) -> dict[str, Any]:
    """Fetch genuine nearby amenities from OpenStreetMap Overpass API with TTL caching and graceful fallback."""
    cache_key = f"{round(latitude, 3)}|{round(longitude, 3)}|{radius_m}"
    cached = _POI_CACHE.get(cache_key)
    if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_SEC:
        return cached[1]

    query = f"""
    [out:json][timeout:8];
    (
      node["amenity"~"school|hospital|clinic|pharmacy"](around:{radius_m},{latitude},{longitude});
      node["public_transport"="station"](around:{radius_m},{latitude},{longitude});
      node["railway"~"station|subway_entrance|tram_stop"](around:{radius_m},{latitude},{longitude});
      node["leisure"="park"](around:{radius_m},{latitude},{longitude});
      node["shop"="supermarket"](around:{radius_m},{latitude},{longitude});
    );
    out body 60;
    """
    mirrors = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ]
    last_exc: Exception | None = None
    elements: list[dict[str, Any]] | None = None
    used_mirror = mirrors[0]
    for mirror in mirrors:
        try:
            with httpx.Client(timeout=7.5, headers={"User-Agent": "EstateLensAI/1.0", "Accept": "application/json"}) as client:
                resp = client.post(mirror, data={"data": query})
                resp.raise_for_status()
                elements = resp.json().get("elements", [])
                used_mirror = mirror
                break
        except Exception as exc:
            last_exc = exc
            continue

    if elements is None:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "unavailable",
            "radius_m": radius_m,
            "counts": {"school": 0, "healthcare": 0, "transit": 0, "park": 0, "shopping": 0},
            "nearest_distance_m": {},
            "pois": [],
            "error": str(last_exc) if last_exc else "All Overpass mirrors timed out",
        }

    try:
        pois: list[dict[str, Any]] = []
        counts: dict[str, int] = {"school": 0, "healthcare": 0, "transit": 0, "park": 0, "shopping": 0}
        for el in elements:
            tags = el.get("tags", {})
            lat, lon = el.get("lat"), el.get("lon")
            if lat is None or lon is None:
                continue
            cat = "other"
            if tags.get("amenity") == "school":
                cat = "school"
            elif tags.get("amenity") in {"hospital", "clinic", "pharmacy"}:
                cat = "healthcare"
            elif tags.get("public_transport") or tags.get("railway"):
                cat = "transit"
            elif tags.get("leisure") == "park":
                cat = "park"
            elif tags.get("shop") == "supermarket":
                cat = "shopping"

            if cat in counts:
                counts[cat] += 1
            dist_m = round(_haversine_km(latitude, longitude, float(lat), float(lon)) * 1000.0)
            pois.append(
                {
                    "id": str(el.get("id")),
                    "name": tags.get("name") or cat.title(),
                    "category": cat,
                    "latitude": float(lat),
                    "longitude": float(lon),
                    "distance_m": dist_m,
                }
            )
        pois.sort(key=lambda p: p["distance_m"])
        payload = {
            "source": f"OpenStreetMap Overpass API ({used_mirror.split('/')[2]})",
            "status": "live",
            "radius_m": radius_m,
            "counts": counts,
            "nearest_distance_m": {
                cat: next((p["distance_m"] for p in pois if p["category"] == cat), None)
                for cat in counts
            },
            "pois": pois[:40],
        }
        _POI_CACHE[cache_key] = (time.monotonic(), payload)
        return payload
    except Exception as exc:
        return {
            "source": "OpenStreetMap Overpass API",
            "status": "unavailable",
            "error": str(exc),
            "radius_m": radius_m,
            "counts": {"school": 0, "healthcare": 0, "transit": 0, "park": 0, "shopping": 0},
            "nearest_distance_m": {},
            "pois": [],
        }


def build_spatial_heatmap(df: pd.DataFrame, city: str | None = None) -> dict[str, Any]:
    """
    Generate GeoJSON spatial grid cells from genuine geocoded records.
    Filters out sparse cells (< 5 observations) to prevent misleading heatmaps.
    """
    geo = df[df["latitude"].notna() & df["longitude"].notna()].copy()
    if city:
        geo = geo[geo["city"].str.lower() == city.strip().lower()]
    if geo.empty:
        return {
            "city": city,
            "status": "insufficient_geocoded_records",
            "note": "Only datasets with verified WGS-84 coordinates (e.g., France Geo-DVF) appear in coordinate heatmaps.",
            "features": [],
        }

    # 0.01 deg grid (~1.1 km)
    geo["lat_bin"] = geo["latitude"].round(2)
    geo["lon_bin"] = geo["longitude"].round(2)
    features: list[dict[str, Any]] = []
    for (lat_b, lon_b), grp in geo.groupby(["lat_bin", "lon_bin"]):
        if len(grp) < 5:
            continue
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [float(lon_b), float(lat_b)]},
                "properties": {
                    "city": str(grp["city"].mode().iloc[0]),
                    "record_count": int(len(grp)),
                    "median_price_usd": round(float(grp["price_usd"].median()), 0),
                    "median_ppsf_usd": round(float(grp["price_per_sqft_usd"].median()), 0),
                    "price_category": str(grp["price_category"].iloc[0]),
                },
            }
        )
    return {
        "city": city,
        "status": "ready" if features else "sparse",
        "cell_count": len(features),
        "min_records_per_cell": 5,
        "features": features[:400],
    }

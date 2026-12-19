from __future__ import annotations

import time
from typing import Any

import httpx

from ml.geospatial.engine import resolve_coordinates

_CLIMATE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_TTL_SEC = 1800.0


def fetch_environmental_profile(
    city: str,
    latitude: float | None = None,
    longitude: float | None = None,
) -> dict[str, Any]:
    """
    Query Open-Meteo Forecast, Air Quality, and GloFAS River Flood APIs for traceable environmental indicators.
    Never invents scores when coordinates or upstream APIs are unavailable.
    """
    lat, lon, coord_precision = resolve_coordinates(city, latitude, longitude)
    if lat is None or lon is None:
        return {
            "status": "coordinates_unavailable",
            "city": city,
            "coordinate_precision": coord_precision,
            "message": "Provide latitude/longitude or select a supported city to retrieve live environmental telemetry.",
            "indicators": [],
        }

    key = f"{round(lat, 3)}|{round(lon, 3)}"
    cached = _CLIMATE_CACHE.get(key)
    if cached and (time.monotonic() - cached[0]) < _TTL_SEC:
        return {**cached[1], "city": city, "coordinate_precision": coord_precision}

    indicators: list[dict[str, Any]] = []
    elevation_m: float | None = None
    errors: list[str] = []

    with httpx.Client(timeout=8.0, headers={"User-Agent": "EstateLensAI/1.0"}) as client:
        # 1. Air Quality (European AQI & PM2.5)
        try:
            r_aq = client.get(
                "https://air-quality-api.open-meteo.com/v1/air-quality",
                params={"latitude": lat, "longitude": lon, "current": "european_aqi,pm2_5,pm10"},
            )
            r_aq.raise_for_status()
            aq = r_aq.json().get("current", {})
            aqi = aq.get("european_aqi")
            pm25 = aq.get("pm2_5")
            if aqi is not None:
                lvl = "Low" if aqi <= 25 else ("Moderate" if aqi <= 50 else "Elevated")
                indicators.append(
                    {
                        "id": "air_quality",
                        "name": "Air Quality (European AQI / PM2.5)",
                        "value": f"AQI {aqi} · PM2.5 {pm25} µg/m³",
                        "risk_level": lvl,
                        "source": "Open-Meteo Air Quality API (CAMS)",
                        "horizon": "Current observation",
                    }
                )
        except Exception as exc:
            errors.append(f"Air Quality API: {exc}")

        # 2. Extreme Heat & Elevation Proxy
        try:
            r_wx = client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "daily": "temperature_2m_max,precipitation_sum",
                    "forecast_days": 7,
                },
            )
            r_wx.raise_for_status()
            wx_json = r_wx.json()
            elevation_m = wx_json.get("elevation")
            temps = wx_json.get("daily", {}).get("temperature_2m_max", [])
            precips = wx_json.get("daily", {}).get("precipitation_sum", [])
            if temps:
                peak_temp = max(temps)
                heat_level = "High" if peak_temp >= 35.0 else ("Moderate" if peak_temp >= 29.0 else "Low")
                indicators.append(
                    {
                        "id": "heat_exposure",
                        "name": "7-Day Peak Heat & Elevation Context",
                        "value": f"Peak {peak_temp:.1f}°C · Elevation {elevation_m}m",
                        "risk_level": heat_level,
                        "source": "Open-Meteo Weather Forecast + Copernicus DEM",
                        "horizon": "7-day short-term forecast",
                    }
                )
            if precips:
                tot_rain = sum(precips)
                indicators.append(
                    {
                        "id": "surface_precipitation",
                        "name": "7-Day Cumulative Precipitation",
                        "value": f"{tot_rain:.1f} mm",
                        "risk_level": "Elevated" if tot_rain >= 90.0 else "Low",
                        "source": "Open-Meteo Weather Forecast",
                        "horizon": "7-day short-term forecast",
                    }
                )
        except Exception as exc:
            errors.append(f"Weather API: {exc}")

        # 3. River Flood Discharge (GloFAS)
        try:
            r_fl = client.get(
                "https://flood-api.open-meteo.com/v1/flood",
                params={"latitude": lat, "longitude": lon, "daily": "river_discharge,river_discharge_mean"},
            )
            r_fl.raise_for_status()
            fl_daily = r_fl.json().get("daily", {})
            q_vals = [v for v in (fl_daily.get("river_discharge") or []) if v is not None]
            q_mean = [v for v in (fl_daily.get("river_discharge_mean") or []) if v is not None]
            if q_vals:
                cur_q = q_vals[0]
                base_q = q_mean[0] if q_mean and q_mean[0] > 0 else cur_q
                ratio = cur_q / max(0.01, base_q)
                fl_risk = "Elevated" if ratio >= 2.0 else ("Moderate" if ratio >= 1.35 else "Low")
                indicators.append(
                    {
                        "id": "river_flood",
                        "name": "River Discharge Anomaly (GloFAS)",
                        "value": f"{cur_q:.2f} m³/s ({ratio:.2f}x seasonal mean)",
                        "risk_level": fl_risk,
                        "source": "Open-Meteo GloFAS Flood API",
                        "horizon": "Current hydrological window",
                    }
                )
        except Exception as exc:
            errors.append(f"Flood API: {exc}")

    # Transparent composite score ONLY over retrieved indicators (no hidden weights)
    weights = {"Low": 20.0, "Moderate": 55.0, "Elevated": 75.0, "High": 85.0}
    composite = (
        round(sum(weights.get(ind["risk_level"], 40.0) for ind in indicators) / len(indicators), 1)
        if indicators
        else None
    )

    payload = {
        "status": "live" if indicators else "unavailable",
        "city": city,
        "latitude": lat,
        "longitude": lon,
        "elevation_m": elevation_m,
        "coordinate_precision": coord_precision,
        "transparent_composite_exposure_score": composite,
        "score_methodology": "Equal-weighted mean across retrieved live indicators (Low=20, Moderate=55, Elevated=75, High=85). Unmeasured hazards are not scored.",
        "indicators": indicators,
        "climate_scenarios": [
            {
                "scenario": "Current Baseline Telemetry",
                "horizon": "Present",
                "note": "Observed AQI, river discharge, and 7-day meteorological context.",
                "source": "Open-Meteo / CAMS / GloFAS",
            },
            {
                "scenario": "Medium-Term Urban Heat & Pluvial Stress (SSP2-4.5 Context)",
                "horizon": "2040–2050",
                "note": "Indicative planning context only (not a deterministic parcel flood-insurance quote). Coastal or low-elevation (<10m) zones require municipal flood-map verification.",
                "source": "IPCC AR6 Regional Hazard Guidance",
            },
        ],
        "errors": errors,
    }
    if indicators:
        _CLIMATE_CACHE[key] = (time.monotonic(), payload)
    return payload

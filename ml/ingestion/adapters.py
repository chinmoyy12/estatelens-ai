from __future__ import annotations

import csv
import gzip
import io
import json
import time
from abc import ABC, abstractmethod
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

BOROUGH_MAP = {
    "1": "Manhattan",
    "2": "Bronx",
    "3": "Brooklyn",
    "4": "Queens",
    "5": "Staten Island",
}

HDB_BEDROOM_MAP = {
    "1 ROOM": 1,
    "2 ROOM": 1,
    "3 ROOM": 2,
    "4 ROOM": 3,
    "5 ROOM": 4,
    "EXECUTIVE": 4,
    "MULTI-GENERATION": 5,
    "MULTI GENERATION": 5,
}


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).replace(",", "").replace("$", "").strip()
    if not s or s.lower() in {"nan", "none", "null", "-", "n/a"}:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _safe_int(val: Any) -> int | None:
    f = _safe_float(val)
    if f is None:
        return None
    return int(round(f))


class DataSourceAdapter(ABC):
    """Base adapter for legitimate property data sources."""

    source_name: str
    price_category: str
    license_name: str
    source_homepage: str

    @abstractmethod
    def fetch_records(self, max_records: int = 5000, raw_cache_dir: Path | None = None) -> list[dict[str, Any]]:
        """Fetch raw records preserving full provenance metadata."""


class NYCSocrataAdapter(DataSourceAdapter):
    """NYC Department of Finance Citywide Rolling Calendar Sales (Socrata UID: usep-8jbt)."""

    source_name = "NYC DOF Rolling Sales"
    price_category = "verified_transaction"
    license_name = "NYC Open Data Public Domain"
    source_homepage = "https://data.cityofnewyork.us/City-Government/NYC-Citywide-Rolling-Calendar-Sales/usep-8jbt"
    endpoint = "https://data.cityofnewyork.us/resource/usep-8jbt.json"

    def __init__(self, app_token: str | None = None) -> None:
        self.app_token = app_token

    def fetch_records(self, max_records: int = 7500, raw_cache_dir: Path | None = None) -> list[dict[str, Any]]:
        headers = {"User-Agent": "EstateLensAI/1.0 (OpenData Research)"}
        if self.app_token:
            headers["X-App-Token"] = self.app_token

        collected_at = datetime.now(UTC).isoformat()
        records: list[dict[str, Any]] = []
        offset = 0
        page_size = 2500

        with httpx.Client(timeout=30.0, headers=headers) as client:
            while len(records) < max_records:
                batch_limit = min(page_size, max_records - len(records))
                params = {
                    "$limit": str(batch_limit),
                    "$offset": str(offset),
                    "$order": "sale_date DESC",
                    "$where": "sale_price > 10000 AND gross_square_feet > 100",
                }
                resp = client.get(self.endpoint, params=params)
                resp.raise_for_status()
                rows = resp.json()
                if not rows:
                    break

                for row in rows:
                    borough_code = str(row.get("borough", "")).strip()
                    borough = BOROUGH_MAP.get(borough_code, borough_code or "New York")
                    neighborhood = str(row.get("neighborhood") or "").strip().title()
                    locality = f"{borough} - {neighborhood}" if neighborhood else borough
                    sale_date = str(row.get("sale_date") or "")[:10] or None
                    year_built = _safe_int(row.get("year_built"))
                    tx_year = int(sale_date[:4]) if sale_date and sale_date[:4].isdigit() else datetime.now(UTC).year
                    age = max(0, tx_year - year_built) if year_built and 1750 <= year_built <= tx_year else None
                    block = str(row.get("block") or "").strip()
                    lot = str(row.get("lot") or "").strip()
                    record_id = f"nyc-{borough_code}-{block}-{lot}-{sale_date or 'na'}-{row.get('sale_price', '0')}"

                    records.append(
                        {
                            "source_name": self.source_name,
                            "source_record_id": record_id,
                            "source_url": f"https://data.cityofnewyork.us/resource/usep-8jbt.json?block={block}&lot={lot}",
                            "collected_at": collected_at,
                            "listed_date": None,
                            "transaction_date": sale_date,
                            "country": "USA",
                            "state": "NY",
                            "city": "New York",
                            "locality": locality,
                            "postal_code": str(row.get("zip_code") or "").strip() or None,
                            "address": str(row.get("address") or "").strip().title() or None,
                            "latitude": None,
                            "longitude": None,
                            "raw_property_type": str(row.get("building_class_category") or ""),
                            "bedrooms": None,
                            "bathrooms": None,
                            "raw_area": _safe_float(row.get("gross_square_feet")),
                            "raw_area_unit": "sqft",
                            "property_age_years": age,
                            "floor_number": None,
                            "total_floors": None,
                            "furnishing_status": "unknown",
                            "has_parking": None,
                            "has_lift": "ELEVATOR" in str(row.get("building_class_category") or "").upper(),
                            "raw_price": _safe_float(row.get("sale_price")),
                            "currency": "USD",
                            "price_category": self.price_category,
                        }
                    )

                offset += len(rows)
                if len(rows) < batch_limit:
                    break
                time.sleep(0.25)

        if raw_cache_dir:
            raw_cache_dir.mkdir(parents=True, exist_ok=True)
            (raw_cache_dir / "nyc_rolling_sales.json").write_text(json.dumps(records[:200], indent=2), encoding="utf-8")

        return records


class SingaporeHDBAdapter(DataSourceAdapter):
    """Singapore Government Data.gov.sg HDB Resale Flat Prices (2017 - Present)."""

    source_name = "Singapore HDB Resale (data.gov.sg)"
    price_category = "verified_transaction"
    license_name = "Singapore Open Data Licence"
    source_homepage = "https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view"
    endpoint = "https://data.gov.sg/api/action/datastore_search"
    resource_id = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc"

    def fetch_records(self, max_records: int = 7500, raw_cache_dir: Path | None = None) -> list[dict[str, Any]]:
        headers = {"User-Agent": "EstateLensAI/1.0 (OpenData Research)"}
        collected_at = datetime.now(UTC).isoformat()
        records: list[dict[str, Any]] = []
        offset = 0
        page_size = 2500

        with httpx.Client(timeout=30.0, headers=headers) as client:
            while len(records) < max_records:
                batch_limit = min(page_size, max_records - len(records))
                params = {
                    "resource_id": self.resource_id,
                    "limit": str(batch_limit),
                    "offset": str(offset),
                    "sort": "_id desc",
                }
                resp = client.get(self.endpoint, params=params)
                resp.raise_for_status()
                payload = resp.json()
                rows = payload.get("result", {}).get("records", [])
                if not rows:
                    break

                for row in rows:
                    month = str(row.get("month") or "").strip()
                    tx_date = f"{month}-01" if len(month) == 7 else None
                    tx_year = int(month[:4]) if len(month) >= 4 and month[:4].isdigit() else datetime.now(UTC).year
                    lease_year = _safe_int(row.get("lease_commence_date"))
                    age = max(0, tx_year - lease_year) if lease_year and 1950 <= lease_year <= tx_year else None
                    flat_type = str(row.get("flat_type") or "").strip().upper()
                    bedrooms = HDB_BEDROOM_MAP.get(flat_type)

                    storey = str(row.get("storey_range") or "")
                    floor_num = None
                    if "TO" in storey:
                        parts = storey.split("TO")
                        low = _safe_int(parts[0])
                        high = _safe_int(parts[1])
                        if low is not None and high is not None:
                            floor_num = (low + high) // 2

                    town = str(row.get("town") or "").strip().title()
                    block = str(row.get("block") or "").strip()
                    street = str(row.get("street_name") or "").strip().title()

                    records.append(
                        {
                            "source_name": self.source_name,
                            "source_record_id": f"sg-hdb-{row.get('_id')}",
                            "source_url": self.source_homepage,
                            "collected_at": collected_at,
                            "listed_date": None,
                            "transaction_date": tx_date,
                            "country": "Singapore",
                            "state": "Singapore",
                            "city": "Singapore",
                            "locality": town,
                            "postal_code": None,
                            "address": f"Blk {block} {street}".strip(),
                            "latitude": None,
                            "longitude": None,
                            "raw_property_type": "apartment",
                            "bedrooms": bedrooms,
                            "bathrooms": None,
                            "raw_area": _safe_float(row.get("floor_area_sqm")),
                            "raw_area_unit": "sqm",
                            "property_age_years": age,
                            "floor_number": floor_num,
                            "total_floors": None,
                            "furnishing_status": "unknown",
                            "has_parking": None,
                            "has_lift": True,
                            "raw_price": _safe_float(row.get("resale_price")),
                            "currency": "SGD",
                            "price_category": self.price_category,
                        }
                    )

                offset += len(rows)
                if len(rows) < batch_limit:
                    break
                time.sleep(0.25)

        if raw_cache_dir:
            raw_cache_dir.mkdir(parents=True, exist_ok=True)
            (raw_cache_dir / "singapore_hdb_sample.json").write_text(json.dumps(records[:200], indent=2), encoding="utf-8")

        return records


class FranceDVFAdapter(DataSourceAdapter):
    """France DGFiP / Etalab Geo-DVF Official Property Transactions (Licence Ouverte 2.0)."""

    source_name = "France Geo-DVF (data.gouv.fr)"
    price_category = "verified_transaction"
    license_name = "Licence Ouverte 2.0"
    source_homepage = "https://files.data.gouv.fr/geo-dvf/latest/"
    departments = ("75", "69", "33", "06")
    dept_state_map = {
        "75": "Paris (Île-de-France)",
        "69": "Rhône (Auvergne-Rhône-Alpes)",
        "33": "Gironde (Nouvelle-Aquitaine)",
        "06": "Alpes-Maritimes (PACA)",
    }

    def fetch_records(self, max_records: int = 10000, raw_cache_dir: Path | None = None) -> list[dict[str, Any]]:
        headers = {"User-Agent": "EstateLensAI/1.0 (OpenData Research)"}
        collected_at = datetime.now(UTC).isoformat()
        records: list[dict[str, Any]] = []
        per_dept_cap = max(1000, max_records // len(self.departments))

        with httpx.Client(timeout=60.0, headers=headers, follow_redirects=True) as client:
            for dept in self.departments:
                if len(records) >= max_records:
                    break
                url = f"https://files.data.gouv.fr/geo-dvf/latest/csv/2024/departements/{dept}.csv.gz"
                resp = client.get(url)
                resp.raise_for_status()
                decompressed = gzip.decompress(resp.content).decode("utf-8", errors="replace")
                reader = csv.DictReader(io.StringIO(decompressed))

                # Group by id_mutation to keep unambiguous single-property residential sales
                grouped: dict[str, list[dict[str, str]]] = {}
                for row in reader:
                    if row.get("nature_mutation") != "Vente":
                        continue
                    if row.get("type_local") not in {"Appartement", "Maison"}:
                        continue
                    mid = row.get("id_mutation") or ""
                    if not mid:
                        continue
                    grouped.setdefault(mid, []).append(row)

                dept_count = 0
                for mid, rows in grouped.items():
                    if len(rows) != 1:
                        continue
                    row = rows[0]
                    price = _safe_float(row.get("valeur_fonciere"))
                    area = _safe_float(row.get("surface_reelle_bati"))
                    if not price or not area or price <= 0 or area <= 0:
                        continue
                    pieces = _safe_int(row.get("nombre_pieces_principales"))
                    bedrooms = (0 if pieces == 1 else pieces - 1) if pieces and pieces > 0 else None
                    commune = str(row.get("nom_commune") or "").strip()
                    city = "Paris" if commune.upper().startswith("PARIS ") else ("Lyon" if commune.upper().startswith("LYON ") else commune.title())
                    locality = commune.title()
                    street = " ".join(
                        p for p in [row.get("adresse_numero"), row.get("adresse_nom_voie")] if p
                    ).strip().title()

                    records.append(
                        {
                            "source_name": self.source_name,
                            "source_record_id": f"fr-dvf-{mid}-{row.get('numero_disposition', '1')}",
                            "source_url": url,
                            "collected_at": collected_at,
                            "listed_date": None,
                            "transaction_date": str(row.get("date_mutation") or "")[:10] or None,
                            "country": "France",
                            "state": self.dept_state_map.get(dept, dept),
                            "city": city,
                            "locality": locality,
                            "postal_code": str(row.get("code_postal") or "").strip() or None,
                            "address": street or None,
                            "latitude": _safe_float(row.get("latitude")),
                            "longitude": _safe_float(row.get("longitude")),
                            "raw_property_type": row.get("type_local"),
                            "bedrooms": bedrooms,
                            "bathrooms": None,
                            "raw_area": area,
                            "raw_area_unit": "sqm",
                            "property_age_years": None,
                            "floor_number": None,
                            "total_floors": None,
                            "furnishing_status": "unknown",
                            "has_parking": None,
                            "has_lift": None,
                            "raw_price": price,
                            "currency": "EUR",
                            "price_category": self.price_category,
                        }
                    )
                    dept_count += 1
                    if dept_count >= per_dept_cap or len(records) >= max_records:
                        break

        if raw_cache_dir:
            raw_cache_dir.mkdir(parents=True, exist_ok=True)
            (raw_cache_dir / "france_dvf_sample.json").write_text(json.dumps(records[:200], indent=2), encoding="utf-8")

        return records


class CSVImportAdapter(DataSourceAdapter):
    """Adapter for authorized external CSV property datasets."""

    license_name = "User-Supplied Dataset"
    source_homepage = "local-csv-upload"

    def __init__(self, csv_content: str, source_name: str, price_category: str = "asking_price") -> None:
        self.csv_content = csv_content
        self.source_name = source_name
        self.price_category = price_category

    def fetch_records(self, max_records: int = 50000, raw_cache_dir: Path | None = None) -> list[dict[str, Any]]:
        collected_at = datetime.now(UTC).isoformat()
        reader = csv.DictReader(io.StringIO(self.csv_content))
        records: list[dict[str, Any]] = []

        for idx, row in enumerate(reader):
            if idx >= max_records:
                break
            norm = {k.strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in row.items() if k}
            records.append(
                {
                    "source_name": self.source_name,
                    "source_record_id": norm.get("source_record_id") or norm.get("id") or f"csv-{idx + 1}",
                    "source_url": norm.get("source_url") or norm.get("url") or None,
                    "collected_at": collected_at,
                    "listed_date": norm.get("listed_date") or None,
                    "transaction_date": norm.get("transaction_date") or norm.get("sale_date") or None,
                    "country": norm.get("country") or "",
                    "state": norm.get("state") or None,
                    "city": norm.get("city") or "",
                    "locality": norm.get("locality") or norm.get("neighborhood") or "",
                    "postal_code": norm.get("postal_code") or norm.get("zip_code") or None,
                    "address": norm.get("address") or None,
                    "latitude": _safe_float(norm.get("latitude")),
                    "longitude": _safe_float(norm.get("longitude")),
                    "raw_property_type": norm.get("property_type") or "",
                    "bedrooms": _safe_int(norm.get("bedrooms")),
                    "bathrooms": _safe_float(norm.get("bathrooms")),
                    "raw_area": _safe_float(norm.get("area") or norm.get("built_up_area")),
                    "raw_area_unit": norm.get("area_unit") or "",
                    "property_age_years": _safe_float(norm.get("property_age_years") or norm.get("age")),
                    "floor_number": _safe_int(norm.get("floor_number")),
                    "total_floors": _safe_int(norm.get("total_floors")),
                    "furnishing_status": norm.get("furnishing_status") or "unknown",
                    "has_parking": None,
                    "has_lift": None,
                    "raw_price": _safe_float(norm.get("price") or norm.get("sale_price") or norm.get("listed_price")),
                    "currency": norm.get("currency") or "USD",
                    "price_category": self.price_category,
                }
            )
        return records

from __future__ import annotations

import hashlib
from collections import Counter
from typing import Any

import pandas as pd

from ml.common.units import (
    normalize_area_to_sqft,
    normalize_price_to_usd,
    normalize_property_type,
)

MIN_VALID_PRICE_USD = 5_000.0
MAX_VALID_PRICE_USD = 50_000_000.0
MIN_VALID_AREA_SQFT = 120.0
MAX_VALID_AREA_SQFT = 100_000.0
MIN_PPSF_USD = 15.0
MAX_PPSF_USD = 12_000.0


def _content_fingerprint(rec: dict[str, Any], area_sqft: float, price_usd: float) -> str:
    raw = "|".join(
        [
            str(rec.get("country", "")).strip().lower(),
            str(rec.get("city", "")).strip().lower(),
            str(rec.get("locality", "")).strip().lower(),
            str(rec.get("address") or "").strip().lower(),
            str(rec.get("transaction_date") or rec.get("listed_date") or "").strip().lower(),
            str(round(area_sqft, 0)),
            str(round(price_usd, -2)),
        ]
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def validate_and_clean_records(raw_records: list[dict[str, Any]]) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """
    Validate, normalize, deduplicate, and classify raw property records.
    Returns (validated_df, rejected_df, quality_report).
    """
    validated_rows: list[dict[str, Any]] = []
    rejected_rows: list[dict[str, Any]] = []
    rejection_counts: Counter[str] = Counter()

    seen_source_ids: set[tuple[str, str]] = set()
    seen_content_fps: set[str] = set()
    duplicate_count = 0
    missing_price_count = 0
    incomplete_location_count = 0

    for rec in raw_records:
        source_name = str(rec.get("source_name") or "unknown").strip()
        source_record_id = str(rec.get("source_record_id") or "").strip()

        if (source_name, source_record_id) in seen_source_ids:
            duplicate_count += 1
            rejection_counts["duplicate_source_record"] += 1
            rejected_rows.append({**rec, "rejection_reason": "duplicate_source_record"})
            continue

        country = str(rec.get("country") or "").strip()
        city = str(rec.get("city") or "").strip()
        locality = str(rec.get("locality") or "").strip()
        if not country or not city or not locality:
            incomplete_location_count += 1
            rejection_counts["incomplete_location"] += 1
            rejected_rows.append({**rec, "rejection_reason": "incomplete_location"})
            continue

        raw_price = rec.get("raw_price")
        if raw_price is None or float(raw_price) <= 0:
            missing_price_count += 1
            rejection_counts["missing_or_zero_price"] += 1
            rejected_rows.append({**rec, "rejection_reason": "missing_or_zero_price"})
            continue

        price_usd, canonical_currency = normalize_price_to_usd(float(raw_price), rec.get("currency"))
        if price_usd is None or canonical_currency is None:
            rejection_counts["unsupported_currency"] += 1
            rejected_rows.append({**rec, "rejection_reason": "unsupported_currency"})
            continue

        if price_usd < MIN_VALID_PRICE_USD or price_usd > MAX_VALID_PRICE_USD:
            rejection_counts["extreme_price_outlier"] += 1
            rejected_rows.append({**rec, "rejection_reason": "extreme_price_outlier"})
            continue

        raw_area = rec.get("raw_area")
        area_sqft, canonical_area_unit = normalize_area_to_sqft(
            float(raw_area) if raw_area is not None else None,
            rec.get("raw_area_unit"),
        )
        if area_sqft is None or canonical_area_unit is None:
            rejection_counts["missing_or_unknown_area_unit"] += 1
            rejected_rows.append({**rec, "rejection_reason": "missing_or_unknown_area_unit"})
            continue

        if area_sqft < MIN_VALID_AREA_SQFT or area_sqft > MAX_VALID_AREA_SQFT:
            rejection_counts["invalid_area_range"] += 1
            rejected_rows.append({**rec, "rejection_reason": "invalid_area_range"})
            continue

        ppsf = price_usd / area_sqft
        if ppsf < MIN_PPSF_USD or ppsf > MAX_PPSF_USD:
            rejection_counts["extreme_price_per_sqft_outlier"] += 1
            rejected_rows.append({**rec, "rejection_reason": "extreme_price_per_sqft_outlier"})
            continue

        prop_type = normalize_property_type(rec.get("raw_property_type"))
        if prop_type is None:
            rejection_counts["unsupported_property_type"] += 1
            rejected_rows.append({**rec, "rejection_reason": "unsupported_property_type"})
            continue

        fp = _content_fingerprint(rec, area_sqft, price_usd)
        if fp in seen_content_fps:
            duplicate_count += 1
            rejection_counts["duplicate_content_fingerprint"] += 1
            rejected_rows.append({**rec, "rejection_reason": "duplicate_content_fingerprint"})
            continue

        seen_source_ids.add((source_name, source_record_id))
        seen_content_fps.add(fp)

        # Group identifier to prevent project/building/address leakage across train/test splits
        group_key = hashlib.sha256(
            f"{country.lower()}|{city.lower()}|{locality.lower()}|{str(rec.get('address') or rec.get('postal_code') or locality).lower()}".encode()
        ).hexdigest()[:16]

        validated_rows.append(
            {
                "id": hashlib.sha256(f"{source_name}|{source_record_id}".encode()).hexdigest()[:24],
                "source_name": source_name,
                "source_record_id": source_record_id,
                "source_url": rec.get("source_url"),
                "collected_at": rec.get("collected_at"),
                "listed_date": rec.get("listed_date"),
                "transaction_date": rec.get("transaction_date"),
                "country": country,
                "state": rec.get("state"),
                "city": city,
                "locality": locality,
                "postal_code": rec.get("postal_code"),
                "address": rec.get("address"),
                "latitude": rec.get("latitude"),
                "longitude": rec.get("longitude"),
                "property_type": prop_type,
                "bedrooms": rec.get("bedrooms"),
                "bathrooms": rec.get("bathrooms"),
                "area_sqft": round(area_sqft, 2),
                "original_area": float(raw_area) if raw_area is not None else round(area_sqft, 2),
                "original_area_unit": canonical_area_unit,
                "property_age_years": rec.get("property_age_years"),
                "floor_number": rec.get("floor_number"),
                "total_floors": rec.get("total_floors"),
                "furnishing_status": rec.get("furnishing_status") or "unknown",
                "has_parking": rec.get("has_parking"),
                "has_lift": rec.get("has_lift"),
                "price_usd": round(price_usd, 2),
                "original_price": float(raw_price),
                "original_currency": canonical_currency,
                "price_per_sqft_usd": round(ppsf, 2),
                "price_category": rec.get("price_category") or "verified_transaction",
                "quality_status": "validated",
                "content_fingerprint": fp,
                "split_group_key": group_key,
            }
        )

    validated_df = pd.DataFrame(validated_rows)
    rejected_df = pd.DataFrame(rejected_rows)

    collection_dates = [r["collected_at"] for r in validated_rows if r.get("collected_at")]
    tx_dates = [r["transaction_date"] for r in validated_rows if r.get("transaction_date")]

    report: dict[str, Any] = {
        "total_imported_records": len(raw_records),
        "unique_property_records": len(raw_records) - duplicate_count,
        "duplicate_records": duplicate_count,
        "validated_records": len(validated_rows),
        "rejected_records": len(rejected_rows),
        "missing_price_records": missing_price_count,
        "incomplete_location_records": incomplete_location_count,
        "usable_ml_records": len(validated_rows),
        "meets_5000_threshold": len(validated_rows) >= 5000,
        "earliest_collection_date": min(collection_dates) if collection_dates else None,
        "latest_collection_date": max(collection_dates) if collection_dates else None,
        "earliest_transaction_date": min(tx_dates) if tx_dates else None,
        "latest_transaction_date": max(tx_dates) if tx_dates else None,
        "records_by_city": (
            [{"name": str(k), "count": int(v)} for k, v in validated_df["city"].value_counts().items()]
            if not validated_df.empty
            else []
        ),
        "records_by_property_type": (
            [{"name": str(k), "count": int(v)} for k, v in validated_df["property_type"].value_counts().items()]
            if not validated_df.empty
            else []
        ),
        "records_by_source": (
            [
                {
                    "name": str(name),
                    "count": int(grp.shape[0]),
                    "price_category": str(grp["price_category"].iloc[0]),
                }
                for name, grp in validated_df.groupby("source_name")
            ]
            if not validated_df.empty
            else []
        ),
        "rejection_reasons": [{"reason": k, "count": int(v)} for k, v in rejection_counts.most_common()],
    }

    return validated_df, rejected_df, report

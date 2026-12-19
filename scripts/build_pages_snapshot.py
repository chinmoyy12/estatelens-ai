from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.geospatial.engine import build_spatial_heatmap  # noqa: E402
from ml.governance.cards import build_data_card, build_model_card  # noqa: E402

OUT_DIR = ROOT / "apps" / "web" / "public" / "static-snapshot"


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    csv_path = ROOT / "ml" / "datasets" / "processed" / "validated_properties.csv"
    quality_path = ROOT / "ml" / "datasets" / "processed" / "data_quality_report.json"
    eval_path = ROOT / "ml" / "model_registry" / "evaluation_report.json"
    ablation_path = ROOT / "ml" / "model_registry" / "multimodal_ablation.json"

    df = pd.read_csv(csv_path, low_memory=False)
    quality = json.loads(quality_path.read_text(encoding="utf-8"))
    eval_report = json.loads(eval_path.read_text(encoding="utf-8"))
    ablation = json.loads(ablation_path.read_text(encoding="utf-8"))

    # Copy canonical JSON reports verbatim
    (OUT_DIR / "data_quality.json").write_text(json.dumps(quality, indent=2), encoding="utf-8")
    (OUT_DIR / "model_performance.json").write_text(json.dumps(eval_report, indent=2), encoding="utf-8")
    (OUT_DIR / "multimodal_ablation.json").write_text(json.dumps(ablation, indent=2), encoding="utf-8")
    (OUT_DIR / "model_card.json").write_text(json.dumps(build_model_card(eval_report), indent=2), encoding="utf-8")
    (OUT_DIR / "data_card.json").write_text(json.dumps(build_data_card(quality), indent=2), encoding="utf-8")

    # Overview snapshot
    overview: dict[str, Any] = {
        "total_properties": int(len(df)),
        "total_cities": int(df["city"].nunique()),
        "total_localities": int(df["locality"].nunique()),
        "total_predictions_run": 0,
        "saved_properties_count": 0,
        "median_price_usd": round(float(df["price_usd"].median()), 2),
        "median_price_per_sqft_usd": round(float(df["price_per_sqft_usd"].median()), 2),
        "latest_transaction_date": str(df["transaction_date"].dropna().max()),
        "latest_collection_date": str(df["collected_at"].dropna().max()),
        "active_model_name": eval_report["active_model_name"],
        "active_model_version": eval_report["active_model_version"],
        "price_category_breakdown": [
            {"category": str(k), "count": int(v)} for k, v in df["price_category"].value_counts().items()
        ],
        "recent_predictions": [],
    }
    (OUT_DIR / "overview.json").write_text(json.dumps(overview), encoding="utf-8")

    # Cities & markets
    city_groups = []
    for (country, city), grp in df.groupby(["country", "city"]):
        city_groups.append(
            {
                "country": str(country),
                "city": str(city),
                "record_count": int(len(grp)),
                "median_price_usd": round(float(grp["price_usd"].median()), 2),
                "mean_price_usd": round(float(grp["price_usd"].mean()), 2),
                "median_price_per_sqft_usd": round(float(grp["price_per_sqft_usd"].median()), 2),
                "price_category": "verified_transaction",
                "latest_transaction_date": str(grp["transaction_date"].dropna().max())
                if grp["transaction_date"].notna().any()
                else None,
            }
        )
    city_groups.sort(key=lambda x: x["record_count"], reverse=True)
    (OUT_DIR / "cities.json").write_text(json.dumps({"items": city_groups[:25]}), encoding="utf-8")

    # Localities
    loc_rows = []
    for (country, city, locality), grp in df.groupby(["country", "city", "locality"]):
        if len(grp) < 3:
            continue
        loc_rows.append(
            {
                "country": str(country),
                "city": str(city),
                "locality": str(locality),
                "record_count": int(len(grp)),
                "median_price_usd": round(float(grp["price_usd"].median()), 2),
                "median_price_per_sqft_usd": round(float(grp["price_per_sqft_usd"].median()), 2),
                "min_price_usd": round(float(grp["price_usd"].min()), 2),
                "max_price_usd": round(float(grp["price_usd"].max()), 2),
                "latitude": round(float(grp["latitude"].dropna().median()), 5)
                if grp["latitude"].notna().any()
                else None,
                "longitude": round(float(grp["longitude"].dropna().median()), 5)
                if grp["longitude"].notna().any()
                else None,
            }
        )
    loc_rows.sort(key=lambda x: x["record_count"], reverse=True)
    (OUT_DIR / "localities.json").write_text(json.dumps({"items": loc_rows[:120]}), encoding="utf-8")

    # Markets charts
    by_type = [
        {
            "property_type": str(pt),
            "count": int(len(grp)),
            "median_price_usd": round(float(grp["price_usd"].median()), 2),
        }
        for pt, grp in df.groupby("property_type")
    ]
    beds_df = df[df["bedrooms"].notna() & (df["bedrooms"] >= 0) & (df["bedrooms"] <= 6)]
    by_beds = [
        {
            "bedrooms": int(b),
            "count": int(len(grp)),
            "median_price_usd": round(float(grp["price_usd"].median()), 2),
        }
        for b, grp in beds_df.groupby("bedrooms")
    ]
    buckets = {
        "< $250K": int((df["price_usd"] < 250_000).sum()),
        "$250K–$500K": int(((df["price_usd"] >= 250_000) & (df["price_usd"] < 500_000)).sum()),
        "$500K–$750K": int(((df["price_usd"] >= 500_000) & (df["price_usd"] < 750_000)).sum()),
        "$750K–$1M": int(((df["price_usd"] >= 750_000) & (df["price_usd"] < 1_000_000)).sum()),
        "$1M–$2M": int(((df["price_usd"] >= 1_000_000) & (df["price_usd"] < 2_000_000)).sum()),
        "> $2M": int((df["price_usd"] >= 2_000_000).sum()),
    }
    sample_df = df.sample(min(180, len(df)), random_state=42)
    markets = {
        "cities": city_groups[:25],
        "property_type_distribution": by_type,
        "price_histogram": [{"bucket": k, "count": v} for k, v in buckets.items()],
        "bedroom_stats": sorted(by_beds, key=lambda x: x["bedrooms"]),
        "price_vs_area_sample": [
            {
                "area_sqft": round(float(r["area_sqft"]), 0),
                "price_usd": round(float(r["price_usd"]), 0),
                "city": str(r["city"]),
                "property_type": str(r["property_type"]),
            }
            for _, r in sample_df.iterrows()
        ],
    }
    (OUT_DIR / "markets.json").write_text(json.dumps(markets), encoding="utf-8")

    # Trends snapshot
    tdf = df[df["transaction_date"].notna()].copy()
    tdf["period"] = tdf["transaction_date"].astype(str).str.slice(0, 7)
    trends = [
        {
            "period": str(period),
            "record_count": int(len(grp)),
            "median_price_usd": round(float(grp["price_usd"].median()), 2),
            "mean_price_usd": round(float(grp["price_usd"].mean()), 2),
            "median_price_per_sqft_usd": round(float(grp["price_per_sqft_usd"].median()), 2),
            "price_category": "verified_transaction",
        }
        for period, grp in tdf.groupby("period")
        if len(grp) >= 20
    ]
    trends.sort(key=lambda x: x["period"])
    (OUT_DIR / "trends.json").write_text(json.dumps({"items": trends[-36:], "note": "Verified public transaction series."}), encoding="utf-8")

    # Representative properties sample (120 rows across NYC, Singapore, France)
    prop_sample = pd.concat(
        [g.sample(min(40, len(g)), random_state=42) for _, g in df.groupby("country")],
        ignore_index=True,
    )
    props_out = []
    for _, r in prop_sample.iterrows():
        props_out.append(
            {
                "id": str(r["id"]),
                "source_name": str(r["source_name"]),
                "source_record_id": str(r["source_record_id"]),
                "source_url": None if pd.isna(r.get("source_url")) else str(r["source_url"]),
                "country": str(r["country"]),
                "state": None if pd.isna(r.get("state")) else str(r["state"]),
                "city": str(r["city"]),
                "locality": str(r["locality"]),
                "property_type": str(r["property_type"]),
                "bedrooms": None if pd.isna(r.get("bedrooms")) else int(r["bedrooms"]),
                "bathrooms": None if pd.isna(r.get("bathrooms")) else float(r["bathrooms"]),
                "area_sqft": float(r["area_sqft"]),
                "original_area": float(r["original_area"]),
                "original_area_unit": str(r["original_area_unit"]),
                "price_usd": float(r["price_usd"]),
                "original_price": float(r["original_price"]),
                "original_currency": str(r["original_currency"]),
                "price_per_sqft_usd": float(r["price_per_sqft_usd"]),
                "price_category": str(r["price_category"]),
                "transaction_date": None if pd.isna(r.get("transaction_date")) else str(r["transaction_date"]),
                "collected_at": str(r["collected_at"]),
                "quality_status": str(r.get("quality_status") or "validated"),
            }
        )
    (OUT_DIR / "properties.json").write_text(json.dumps({"items": props_out, "total": int(len(df))}), encoding="utf-8")

    # Paris spatial heatmap snapshot
    (OUT_DIR / "heatmap_paris.json").write_text(json.dumps(build_spatial_heatmap(df, city="Paris")), encoding="utf-8")
    print(f"Generated static snapshot files in {OUT_DIR}")


if __name__ == "__main__":
    main()

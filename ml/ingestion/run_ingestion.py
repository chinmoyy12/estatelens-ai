from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from ml.ingestion.adapters import FranceDVFAdapter, NYCSocrataAdapter, SingaporeHDBAdapter
from ml.preprocessing.cleaner import validate_and_clean_records

DEFAULT_DATASET_DIR = Path("ml/datasets")


def run_full_ingestion(
    dataset_dir: Path = DEFAULT_DATASET_DIR,
    nyc_limit: int = 7500,
    sg_limit: int = 7500,
    fr_limit: int = 9000,
) -> dict[str, Any]:
    """Fetch genuine open-data records from official government portals, validate, deduplicate, and persist."""
    raw_dir = dataset_dir / "raw"
    processed_dir = dataset_dir / "processed"
    raw_dir.mkdir(parents=True, exist_ok=True)
    processed_dir.mkdir(parents=True, exist_ok=True)

    adapters = [
        ("NYC DOF Rolling Sales", NYCSocrataAdapter(app_token=os.getenv("NYC_OPEN_DATA_APP_TOKEN")), nyc_limit),
        ("Singapore HDB Resale", SingaporeHDBAdapter(), sg_limit),
        ("France Geo-DVF", FranceDVFAdapter(), fr_limit),
    ]

    all_raw: list[dict[str, Any]] = []
    source_summaries: list[dict[str, Any]] = []

    for label, adapter, limit in adapters:
        try:
            rows = adapter.fetch_records(max_records=limit, raw_cache_dir=raw_dir)
            all_raw.extend(rows)
            source_summaries.append(
                {
                    "source_name": adapter.source_name,
                    "license": adapter.license_name,
                    "homepage": adapter.source_homepage,
                    "price_category": adapter.price_category,
                    "fetched_rows": len(rows),
                    "status": "success",
                }
            )
            print(f"[ingestion] {label}: fetched {len(rows)} raw records")
        except Exception as exc:
            source_summaries.append(
                {
                    "source_name": adapter.source_name,
                    "license": adapter.license_name,
                    "homepage": adapter.source_homepage,
                    "price_category": adapter.price_category,
                    "fetched_rows": 0,
                    "status": f"error: {exc}",
                }
            )
            print(f"[ingestion] {label} failed: {exc}")

    validated_df, rejected_df, report = validate_and_clean_records(all_raw)
    report["sources_metadata"] = source_summaries

    validated_path = processed_dir / "validated_properties.csv"
    rejected_path = processed_dir / "rejected_records.csv"
    report_path = processed_dir / "data_quality_report.json"

    validated_df.to_csv(validated_path, index=False)
    rejected_df.to_csv(rejected_path, index=False)
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(
        f"[ingestion] Complete: raw={report['total_imported_records']}, "
        f"unique={report['unique_property_records']}, "
        f"validated={report['validated_records']}, "
        f"rejected={report['rejected_records']}"
    )
    return report


if __name__ == "__main__":
    run_full_ingestion()

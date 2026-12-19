from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb


def export_parquet_and_profile(
    csv_path: Path = Path("ml/datasets/processed/validated_properties.csv"),
    parquet_path: Path = Path("ml/datasets/processed/validated_properties.parquet"),
) -> dict[str, Any]:
    """Convert validated CSV to columnar Parquet and run DuckDB analytical profiling."""
    if not csv_path.exists():
        return {"status": "missing_source", "parquet_exists": False}

    con = duckdb.connect(database=":memory:")
    try:
        parquet_path.parent.mkdir(parents=True, exist_ok=True)
        rel = con.read_csv(str(csv_path.resolve()), sample_size=-1)
        rel.write_parquet(str(parquet_path.resolve()), compression="zstd")

        summary = con.execute(
            """
            SELECT
                COUNT(*) AS total_rows,
                COUNT(DISTINCT country) AS countries,
                COUNT(DISTINCT city) AS cities,
                COUNT(DISTINCT locality) AS localities,
                ROUND(MEDIAN(price_usd), 2) AS median_price_usd,
                ROUND(MEDIAN(price_per_sqft_usd), 2) AS median_ppsf_usd,
                SUM(CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL THEN 1 ELSE 0 END) AS geocoded_rows,
                SUM(CASE WHEN bedrooms IS NOT NULL THEN 1 ELSE 0 END) AS bedrooms_present_rows,
                SUM(CASE WHEN property_age_years IS NOT NULL THEN 1 ELSE 0 END) AS age_present_rows
            FROM read_parquet(?)
            """,
            [str(parquet_path.resolve())],
        ).fetchone()
        if summary is None:
            return {"status": "empty_parquet", "parquet_exists": False}

        source_health = con.execute(
            """
            SELECT
                source_name,
                price_category,
                COUNT(*) AS rows,
                MIN(transaction_date) AS earliest_tx,
                MAX(transaction_date) AS latest_tx,
                ROUND(AVG(area_sqft), 1) AS avg_area_sqft,
                ROUND(MEDIAN(price_usd), 2) AS median_price_usd
            FROM read_parquet(?)
            GROUP BY source_name, price_category
            ORDER BY rows DESC
            """,
            [str(parquet_path.resolve())],
        ).fetchall()

        return {
            "status": "operational",
            "engine": "DuckDB + ZSTD Parquet",
            "parquet_path": str(parquet_path),
            "parquet_size_kb": round(parquet_path.stat().st_size / 1024.0, 1),
            "summary": {
                "total_rows": int(summary[0]),
                "countries": int(summary[1]),
                "cities": int(summary[2]),
                "localities": int(summary[3]),
                "median_price_usd": float(summary[4]),
                "median_ppsf_usd": float(summary[5]),
                "geocoded_rows": int(summary[6]),
                "bedrooms_present_rows": int(summary[7]),
                "age_present_rows": int(summary[8]),
            },
            "source_health": [
                {
                    "source_name": r[0],
                    "price_category": r[1],
                    "rows": int(r[2]),
                    "earliest_tx": r[3],
                    "latest_tx": r[4],
                    "avg_area_sqft": float(r[5]),
                    "median_price_usd": float(r[6]),
                }
                for r in source_health
            ],
        }
    finally:
        con.close()

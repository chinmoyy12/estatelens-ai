from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user, get_current_user_optional
from apps.api.app.models import DataIngestionRun, DatasetSnapshot, DataSource, PropertyRecord, User
from apps.api.app.services.events import event_bus
from ml.currency.live_fx import get_live_fx_rates
from ml.data_ops.observatory import export_parquet_and_profile
from ml.ingestion.adapters import CSVImportAdapter
from ml.preprocessing.cleaner import validate_and_clean_records

router = APIRouter(prefix="/data", tags=["Dataset & Quality"])


@router.get("/status")
def data_status(db: Session = Depends(get_db)) -> dict[str, Any]:
    total = db.scalar(select(func.count()).select_from(PropertyRecord)) or 0
    snapshot = db.scalar(select(DatasetSnapshot).order_by(desc(DatasetSnapshot.created_at)).limit(1))
    last_run = db.scalar(select(DataIngestionRun).order_by(desc(DataIngestionRun.started_at)).limit(1))
    return {
        "status": "ready" if total > 0 else "empty",
        "active_snapshot_id": snapshot.version_tag if snapshot else None,
        "total_usable_records": int(total),
        "last_run": {
            "id": last_run.id,
            "status": last_run.status,
            "total_raw_records": last_run.total_raw_records,
            "validated_records": last_run.validated_records,
            "rejected_records": last_run.rejected_records,
            "duplicate_records": last_run.duplicate_records,
            "completed_at": last_run.completed_at.isoformat() if last_run.completed_at else None,
        }
        if last_run
        else None,
    }


@router.get("/sources")
def data_sources(db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.scalars(select(DataSource).order_by(DataSource.name)).all()
    counts = dict(
        db.execute(select(PropertyRecord.source_name, func.count()).group_by(PropertyRecord.source_name)).all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "name": r.name,
                "source_type": r.source_type,
                "license_name": r.license_name,
                "homepage_url": r.homepage_url,
                "price_category": r.price_category,
                "is_active": r.is_active,
                "record_count": int(counts.get(r.name, 0)),
            }
            for r in rows
        ]
    }


@router.get("/quality")
def data_quality(db: Session = Depends(get_db)) -> dict[str, Any]:
    settings = get_settings()
    report_path = Path(settings.DATASET_DIR) / "processed" / "data_quality_report.json"
    if report_path.exists():
        return json.loads(report_path.read_text(encoding="utf-8"))

    snapshot = db.scalar(select(DatasetSnapshot).order_by(desc(DatasetSnapshot.created_at)).limit(1))
    if snapshot:
        return json.loads(snapshot.quality_report_json)

    return {
        "total_imported_records": 0,
        "unique_property_records": 0,
        "duplicate_records": 0,
        "validated_records": 0,
        "rejected_records": 0,
        "missing_price_records": 0,
        "incomplete_location_records": 0,
        "usable_ml_records": 0,
        "meets_5000_threshold": False,
        "records_by_city": [],
        "records_by_property_type": [],
        "records_by_source": [],
        "rejection_reasons": [],
    }


@router.post("/import", status_code=status.HTTP_201_CREATED)
async def import_csv_dataset(
    file: UploadFile = File(...),
    source_name: str = Form("User CSV Upload"),
    price_category: str = Form("asking_price"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if price_category not in {"asking_price", "verified_transaction", "rental_price"}:
        raise HTTPException(status_code=422, detail="Invalid price_category.")
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=422, detail="Only .csv files are supported.")

    raw_bytes = await file.read()
    if len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds 10MB upload limit.")

    text = raw_bytes.decode("utf-8", errors="replace")
    adapter = CSVImportAdapter(text, source_name=source_name.strip(), price_category=price_category)
    raw_rows = adapter.fetch_records()
    validated_df, _, report = validate_and_clean_records(raw_rows)

    inserted = 0
    for row in validated_df.to_dict(orient="records"):
        exists = db.get(PropertyRecord, str(row["id"]))
        if exists:
            continue
        db.add(
            PropertyRecord(
                id=str(row["id"]),
                source_name=str(row["source_name"]),
                source_record_id=str(row["source_record_id"]),
                source_url=row.get("source_url"),
                collected_at=str(row["collected_at"]),
                listed_date=row.get("listed_date"),
                transaction_date=row.get("transaction_date"),
                country=str(row["country"]),
                state=row.get("state"),
                city=str(row["city"]),
                locality=str(row["locality"]),
                postal_code=row.get("postal_code"),
                address=row.get("address"),
                latitude=row.get("latitude"),
                longitude=row.get("longitude"),
                property_type=str(row["property_type"]),
                bedrooms=row.get("bedrooms"),
                bathrooms=row.get("bathrooms"),
                area_sqft=float(row["area_sqft"]),
                original_area=float(row["original_area"]),
                original_area_unit=str(row["original_area_unit"]),
                property_age_years=row.get("property_age_years"),
                floor_number=row.get("floor_number"),
                total_floors=row.get("total_floors"),
                price_usd=float(row["price_usd"]),
                original_price=float(row["original_price"]),
                original_currency=str(row["original_currency"]),
                price_per_sqft_usd=float(row["price_per_sqft_usd"]),
                price_category=str(row["price_category"]),
                quality_status="validated",
            )
        )
        inserted += 1

    if not db.scalar(select(DataSource).where(DataSource.name == source_name.strip())):
        db.add(
            DataSource(
                name=source_name.strip(),
                source_type="csv_import",
                license_name="User-Supplied",
                homepage_url="local-csv-upload",
                price_category=price_category,
                is_active=True,
            )
        )
    db.add(
        DataIngestionRun(
            status="completed",
            total_raw_records=report["total_imported_records"],
            validated_records=inserted,
            rejected_records=report["rejected_records"],
            duplicate_records=report["duplicate_records"],
            notes=f"CSV import by user {current_user.email}",
            completed_at=datetime.now(UTC),
        )
    )
    db.commit()
    event_bus.publish("dataset.synced", {"inserted_records": inserted, "source": source_name.strip()})
    return {"inserted_records": inserted, "quality_report": report}


@router.post("/sync-online")
def sync_online_feeds(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    """Probe live open-data upstream APIs, refresh ECB FX rates, re-index Parquet observatory, and broadcast SSE sync."""
    probes = [
        ("NYC DOF Rolling Sales", "https://data.cityofnewyork.us/api/views/usep-8jbt.json"),
        (
            "Singapore HDB Resale",
            "https://api-production.data.gov.sg/v2/public/api/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/metadata",
        ),
        ("France Etalab Geo-DVF", "https://files.data.gouv.fr/geo-dvf/latest/csv/2024/departements/75.csv.gz"),
    ]
    source_checks: list[dict[str, Any]] = []
    with httpx.Client(timeout=6.0, follow_redirects=True, headers={"User-Agent": "EstateLensAI/1.0"}) as client:
        for name, url in probes:
            try:
                resp = client.head(url) if url.endswith(".gz") else client.get(url)
                source_checks.append(
                    {"source": name, "url": url, "http_status": resp.status_code, "reachable": resp.status_code < 400}
                )
            except Exception as exc:
                source_checks.append({"source": name, "url": url, "http_status": None, "reachable": False, "error": str(exc)})

    fx = get_live_fx_rates(force_refresh=True)
    settings = get_settings()
    csv_path = Path(settings.DATASET_DIR) / "processed" / "validated_properties.csv"
    pq_path = Path(settings.DATASET_DIR) / "processed" / "validated_properties.parquet"
    parquet_profile = export_parquet_and_profile(csv_path, pq_path) if csv_path.exists() else {"status": "missing"}
    total_rows = int(db.scalar(select(func.count()).select_from(PropertyRecord)) or 0)

    event_payload = {
        "synced_at": datetime.now(UTC).isoformat(),
        "triggered_by": current_user.email if current_user else "anonymous",
        "total_usable_records": total_rows,
        "fx_status": fx.get("status"),
        "reachable_sources": sum(1 for s in source_checks if s["reachable"]),
        "total_sources_checked": len(source_checks),
    }
    event_bus.publish("dataset.synced", event_payload)
    return {
        **event_payload,
        "source_checks": source_checks,
        "fx_rates": fx,
        "parquet_profile": parquet_profile,
    }

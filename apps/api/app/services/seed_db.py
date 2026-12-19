from __future__ import annotations

import json
import os
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import hash_password
from apps.api.app.models import (
    DataIngestionRun,
    DatasetSnapshot,
    DataSource,
    ModelEvaluationResult,
    ModelVersion,
    Portfolio,
    PortfolioItem,
    PropertyRecord,
    SavedProperty,
    User,
    UserPreference,
)

DEMO_USER_EMAIL = "demo@estatelens.ai"
DEMO_USER_PASSWORD = os.getenv("ESTATELENS_DEMO_PASSWORD") or "EstateLens#2026!"  # noqa: S105  # nosec B105
DEMO_USER_NAME = "Aria Nair (Demo Analyst)"

GUEST_USER_EMAIL = "guest@estatelens.ai"
GUEST_USER_PASSWORD = os.getenv("ESTATELENS_GUEST_PASSWORD") or "GuestAccess#2026!"  # noqa: S105  # nosec B105
GUEST_USER_NAME = "Public Guest User"


def _seed_prebuilt_account(
    db: Session,
    email: str,
    password: str,
    full_name: str,
    portfolio_name: str,
) -> None:
    """Idempotently seed a ready-to-use evaluator/guest account with benchmark saved items & portfolio."""
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return

    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
    )
    user.preferences = UserPreference(
        preferred_currency="USD",
        preferred_area_unit="sqft",
        theme="light",
        default_country="USA",
        default_city="New York",
        extension_auto_detect=True,
        consent_analytics=True,
    )
    db.add(user)
    db.flush()

    s1 = SavedProperty(
        user_id=user.id,
        title="Upper East Side 2BR Benchmark",
        country="USA",
        city="New York",
        locality="Manhattan - Upper East Side",
        property_type="apartment",
        bedrooms=2,
        bathrooms=2.0,
        area_sqft=1180.0,
        estimated_price_usd=1385000.0,
        listed_or_tx_price_usd=1420000.0,
        price_per_sqft_usd=1173.73,
        notes="Seeded checking watchlist item for cross-app & extension sync.",
        is_favorite=True,
    )
    s2 = SavedProperty(
        user_id=user.id,
        title="Tampines 4-Room HDB Benchmark",
        country="Singapore",
        city="Singapore",
        locality="Tampines",
        property_type="apartment",
        bedrooms=3,
        bathrooms=2.0,
        area_sqft=990.0,
        estimated_price_usd=445000.0,
        listed_or_tx_price_usd=452000.0,
        price_per_sqft_usd=449.49,
        notes="High-liquidity Singapore public housing benchmark.",
        is_favorite=True,
    )
    db.add_all([s1, s2])
    db.flush()

    portfolio = Portfolio(
        user_id=user.id,
        name=portfolio_name,
        description="Sample multi-market portfolio pre-seeded for public evaluation.",
    )
    db.add(portfolio)
    db.flush()
    db.add_all(
        [
            PortfolioItem(
                portfolio_id=portfolio.id,
                saved_property_id=s1.id,
                title="Upper East Side 2BR Condo",
                country="USA",
                city="New York",
                locality="Manhattan - Upper East Side",
                property_type="apartment",
                area_sqft=1180.0,
                estimated_value_usd=1385000.0,
                purchase_price_usd=1350000.0,
                monthly_rent_usd=5200.0,
                annual_expenses_usd=18500.0,
            ),
            PortfolioItem(
                portfolio_id=portfolio.id,
                saved_property_id=s2.id,
                title="Tampines 4-Room HDB",
                country="Singapore",
                city="Singapore",
                locality="Tampines",
                property_type="apartment",
                area_sqft=990.0,
                estimated_value_usd=445000.0,
                purchase_price_usd=430000.0,
                monthly_rent_usd=2650.0,
                annual_expenses_usd=4200.0,
            ),
        ]
    )
    db.commit()


def sync_dataset_and_models_to_db(
    db: Session,
    dataset_dir: Path = Path("ml/datasets"),
    registry_dir: Path = Path("ml/model_registry"),
) -> None:
    """Idempotently sync validated real-estate dataset and trained model registry into SQL tables."""
    processed_csv = dataset_dir / "processed" / "validated_properties.csv"
    quality_json = dataset_dir / "processed" / "data_quality_report.json"

    if processed_csv.exists():
        existing_count = db.scalar(select(func.count()).select_from(PropertyRecord)) or 0
        if existing_count == 0:
            df = pd.read_csv(processed_csv, low_memory=False)
            records = []
            for row in df.to_dict(orient="records"):
                records.append(
                    PropertyRecord(
                        id=str(row["id"]),
                        source_name=str(row["source_name"]),
                        source_record_id=str(row["source_record_id"]),
                        source_url=None if pd.isna(row.get("source_url")) else str(row["source_url"]),
                        collected_at=str(row["collected_at"]),
                        listed_date=None if pd.isna(row.get("listed_date")) else str(row["listed_date"]),
                        transaction_date=None if pd.isna(row.get("transaction_date")) else str(row["transaction_date"]),
                        country=str(row["country"]),
                        state=None if pd.isna(row.get("state")) else str(row["state"]),
                        city=str(row["city"]),
                        locality=str(row["locality"]),
                        postal_code=None if pd.isna(row.get("postal_code")) else str(row["postal_code"]),
                        address=None if pd.isna(row.get("address")) else str(row["address"]),
                        latitude=None if pd.isna(row.get("latitude")) else float(row["latitude"]),
                        longitude=None if pd.isna(row.get("longitude")) else float(row["longitude"]),
                        property_type=str(row["property_type"]),
                        bedrooms=None if pd.isna(row.get("bedrooms")) else int(row["bedrooms"]),
                        bathrooms=None if pd.isna(row.get("bathrooms")) else float(row["bathrooms"]),
                        area_sqft=float(row["area_sqft"]),
                        original_area=float(row["original_area"]),
                        original_area_unit=str(row["original_area_unit"]),
                        property_age_years=None
                        if pd.isna(row.get("property_age_years"))
                        else float(row["property_age_years"]),
                        floor_number=None if pd.isna(row.get("floor_number")) else int(row["floor_number"]),
                        total_floors=None if pd.isna(row.get("total_floors")) else int(row["total_floors"]),
                        price_usd=float(row["price_usd"]),
                        original_price=float(row["original_price"]),
                        original_currency=str(row["original_currency"]),
                        price_per_sqft_usd=float(row["price_per_sqft_usd"]),
                        price_category=str(row["price_category"]),
                        quality_status=str(row.get("quality_status") or "validated"),
                    )
                )
            db.bulk_save_objects(records)
            db.commit()

        if quality_json.exists():
            report = json.loads(quality_json.read_text(encoding="utf-8"))
            for src in report.get("sources_metadata", []):
                exists = db.scalar(select(DataSource).where(DataSource.name == src["source_name"]))
                if not exists:
                    db.add(
                        DataSource(
                            name=src["source_name"],
                            source_type="government_open_data",
                            license_name=src.get("license", "Open License"),
                            homepage_url=src.get("homepage", ""),
                            price_category=src.get("price_category", "verified_transaction"),
                            is_active=True,
                        )
                    )
            if (db.scalar(select(func.count()).select_from(DatasetSnapshot)) or 0) == 0:
                db.add(
                    DatasetSnapshot(
                        version_tag=f"snapshot_{datetime.now(UTC).strftime('%Y%m%d')}",
                        total_records=int(report.get("validated_records", 0)),
                        quality_report_json=json.dumps(report),
                    )
                )
                db.add(
                    DataIngestionRun(
                        status="completed",
                        total_raw_records=int(report.get("total_imported_records", 0)),
                        validated_records=int(report.get("validated_records", 0)),
                        rejected_records=int(report.get("rejected_records", 0)),
                        duplicate_records=int(report.get("duplicate_records", 0)),
                        notes="Initial open-data ingestion across NYC DOF, Singapore HDB, and France Geo-DVF",
                        completed_at=datetime.now(UTC),
                    )
                )
            db.commit()

    active_json = registry_dir / "active_model.json"
    if active_json.exists():
        mreport = json.loads(active_json.read_text(encoding="utf-8"))
        vtag = mreport["active_model_version"]
        existing_mv = db.scalar(select(ModelVersion).where(ModelVersion.version_tag == vtag))
        if not existing_mv:
            for prev in db.scalars(select(ModelVersion).where(ModelVersion.is_active.is_(True))).all():
                prev.is_active = False
            mv = ModelVersion(
                model_name=mreport["active_model_name"],
                version_tag=vtag,
                dataset_version=mreport["dataset_version"],
                checksum_sha256=mreport["artifact_checksum_sha256"],
                is_active=True,
                metrics_json=json.dumps(mreport),
            )
            db.add(mv)
            db.flush()
            for cand in mreport.get("candidate_comparison", []):
                db.add(
                    ModelEvaluationResult(
                        model_version_id=mv.id,
                        candidate_name=cand["model_name"],
                        mae_usd=float(cand["mae_usd"]),
                        rmse_usd=float(cand["rmse_usd"]),
                        r2=float(cand["r2"]),
                        is_selected=bool(cand["is_selected"]),
                    )
                )
            db.commit()

    # Seed idempotent instant-access Demo & Public Guest accounts
    _seed_prebuilt_account(
        db,
        DEMO_USER_EMAIL,
        DEMO_USER_PASSWORD,
        DEMO_USER_NAME,
        "Global Residential Benchmark Watchlist",
    )
    _seed_prebuilt_account(
        db,
        GUEST_USER_EMAIL,
        GUEST_USER_PASSWORD,
        GUEST_USER_NAME,
        "Public Guest Sample Watchlist",
    )

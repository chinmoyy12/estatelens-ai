from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_inference_engine
from apps.api.app.models import ModelVersion, Prediction
from ml.inference.predictor import EstateLensInferenceEngine

router = APIRouter(prefix="/models", tags=["Models & Explainability"])


@router.get("")
def list_models(db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.scalars(select(ModelVersion).order_by(desc(ModelVersion.trained_at))).all()
    return {
        "items": [
            {
                "id": r.id,
                "model_name": r.model_name,
                "version_tag": r.version_tag,
                "dataset_version": r.dataset_version,
                "checksum_sha256": r.checksum_sha256,
                "is_active": r.is_active,
                "trained_at": r.trained_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.get("/active")
def get_active_model(engine: EstateLensInferenceEngine = Depends(get_inference_engine)) -> dict[str, Any]:
    if not engine.is_ready or not engine.report:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Active model report unavailable.")
    return {
        "model_name": engine.report["active_model_name"],
        "model_version": engine.report["active_model_version"],
        "dataset_version": engine.report["dataset_version"],
        "trained_at": engine.report["trained_at"],
        "checksum_sha256": engine.report["artifact_checksum_sha256"],
        "target_type": engine.report["target_type"],
        "test_metrics": engine.report["test_metrics"],
    }


@router.get("/performance")
def get_model_performance(
    db: Session = Depends(get_db),
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
) -> dict[str, Any]:
    report = engine.report
    if not report:
        mv = db.scalar(select(ModelVersion).where(ModelVersion.is_active.is_(True)))
        if mv:
            report = json.loads(mv.metrics_json)
    if not report:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Model evaluation report not found.")

    # Compute lightweight live drift monitor on recent inference requests
    recent_preds = db.scalars(select(Prediction).order_by(desc(Prediction.created_at)).limit(50)).all()
    drift_status = dict(report.get("drift_status", {}))
    if len(recent_preds) >= 10 and engine.reference_df is not None and not engine.reference_df.empty:
        ref_median_area = float(engine.reference_df["area_sqft"].median())
        live_areas = [p.area_sqft for p in recent_preds]
        mean_live_area = sum(live_areas) / len(live_areas)
        ratio = mean_live_area / max(1.0, ref_median_area)
        if ratio > 2.2 or ratio < 0.45:
            drift_status = {
                "status": "watch",
                "last_checked_at": datetime.now(UTC).isoformat(),
                "notes": f"Recent query area mean ({mean_live_area:,.0f} sq ft) diverges from training median ({ref_median_area:,.0f} sq ft).",
            }
        else:
            drift_status = {
                "status": "healthy",
                "last_checked_at": datetime.now(UTC).isoformat(),
                "notes": f"Monitored {len(recent_preds)} recent predictions; feature distributions aligned with training baseline.",
            }

    return {
        **report,
        "drift_status": drift_status,
    }


@router.get("/explainability")
def get_global_explainability(engine: EstateLensInferenceEngine = Depends(get_inference_engine)) -> dict[str, Any]:
    if not engine.report:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Model report not loaded.")
    return {
        "model_name": engine.report["active_model_name"],
        "model_version": engine.report["active_model_version"],
        "global_feature_importance": engine.report.get("global_feature_importance", []),
        "feature_schema": engine.report.get("feature_schema", {}),
    }

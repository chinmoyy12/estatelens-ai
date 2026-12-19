from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user, get_inference_engine
from apps.api.app.models import Prediction, User, ValuationReview
from apps.api.app.schemas import ReviewCreateRequest
from apps.api.app.services.events import event_bus
from ml.governance.cards import build_data_card, build_model_card
from ml.inference.predictor import EstateLensInferenceEngine

router = APIRouter(prefix="/governance", tags=["AVM Governance"])


@router.get("/model-card")
def get_model_card(engine: EstateLensInferenceEngine = Depends(get_inference_engine)) -> dict[str, Any]:
    if not engine.report:
        raise HTTPException(status_code=503, detail="Model evaluation report unavailable.")
    return build_model_card(engine.report)


@router.get("/data-card")
def get_data_card() -> dict[str, Any]:
    settings = get_settings()
    report_path = Path(settings.DATASET_DIR) / "processed" / "data_quality_report.json"
    if not report_path.exists():
        raise HTTPException(status_code=404, detail="Data quality report unavailable.")
    return build_data_card(json.loads(report_path.read_text(encoding="utf-8")))


@router.get("/reviews")
def list_reviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.scalars(
        select(ValuationReview)
        .where(ValuationReview.reviewer_user_id == current_user.id)
        .order_by(desc(ValuationReview.updated_at))
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": r.id,
                "prediction_id": r.prediction_id,
                "status": r.status,
                "reason": r.reason,
                "reviewer_notes": r.reviewer_notes,
                "revised_price_usd": r.revised_price_usd,
                "created_at": r.created_at.isoformat(),
                "updated_at": r.updated_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/reviews/{prediction_id}", status_code=status.HTTP_201_CREATED)
def submit_valuation_review(
    prediction_id: str,
    body: ReviewCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    pred = db.get(Prediction, prediction_id)
    if not pred:
        raise HTTPException(status_code=404, detail="Prediction not found.")
    if pred.user_id is not None and pred.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to review another user's prediction.")

    review = ValuationReview(
        prediction_id=prediction_id,
        reviewer_user_id=current_user.id,
        status=body.status,
        reason=body.reason,
        reviewer_notes=body.reviewer_notes,
        revised_price_usd=body.revised_price_usd,
        evidence_json=json.dumps({"ai_expected_usd": pred.expected_price_usd, "model_version": pred.model_version}),
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    event_bus.publish("review.updated", {"review_id": review.id, "prediction_id": prediction_id})
    return {
        "id": review.id,
        "prediction_id": review.prediction_id,
        "status": review.status,
        "reason": review.reason,
        "reviewer_notes": review.reviewer_notes,
        "revised_price_usd": review.revised_price_usd,
        "created_at": review.created_at.isoformat(),
    }

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user, get_current_user_optional, get_inference_engine
from apps.api.app.models import (
    ComparableLink,
    Prediction,
    PredictionExplanation,
    User,
    UserFeedback,
)
from apps.api.app.schemas import (
    ComparePredictionsRequest,
    FeedbackRequest,
    PredictionRequestSchema,
)
from apps.api.app.services.events import event_bus
from apps.api.app.services.pdf_export import generate_prediction_pdf
from ml.inference.predictor import EstateLensInferenceEngine

router = APIRouter(prefix="/predictions", tags=["Predictions"])


def _persist_prediction(
    db: Session,
    result: dict[str, Any],
    inp: PredictionRequestSchema,
    user: User | None,
) -> None:
    pred_row = Prediction(
        id=result["id"],
        user_id=user.id if user else None,
        country=inp.country,
        state=inp.state,
        city=inp.city,
        locality=inp.locality,
        property_type=inp.property_type,
        area_sqft=float(result["normalized_area_sqft"]),
        bedrooms=inp.bedrooms,
        currency=result["currency"],
        expected_price=float(result["expected_price"]),
        expected_price_usd=float(result["expected_price_usd"]),
        lower_price_usd=float(result["lower_price_usd"]),
        upper_price_usd=float(result["upper_price_usd"]),
        model_name=result["model_name"],
        model_version=result["model_version"],
        dataset_version=result["dataset_version"],
        source_platform=inp.source_platform,
        input_json=json.dumps(inp.model_dump()),
        response_json=json.dumps(result),
    )
    db.add(pred_row)
    db.flush()

    for f in result.get("shap_factors", []):
        db.add(
            PredictionExplanation(
                prediction_id=pred_row.id,
                feature_name=f["feature"],
                impact_usd=float(f["impact_usd"]),
                direction=f["direction"],
                explanation=f["explanation"],
            )
        )
    for c in result.get("comparable_properties", []):
        db.add(
            ComparableLink(
                prediction_id=pred_row.id,
                property_id=c["id"],
                similarity_score=float(c["similarity_score"]),
                distance_km=c.get("distance_km"),
            )
        )
    db.commit()


@router.post("", status_code=status.HTTP_201_CREATED)
def create_prediction(
    body: PredictionRequestSchema,
    db: Session = Depends(get_db),
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    if not engine.is_ready:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Trained ML model not loaded.")
    try:
        result = engine.predict(body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    _persist_prediction(db, result, body, current_user)
    event_bus.publish(
        "prediction.created",
        {
            "prediction_id": result["id"],
            "city": result["input_summary"]["city"],
            "expected_price_usd": result["expected_price_usd"],
        },
    )
    return result


@router.get("/history")
def list_prediction_history(
    limit: int = 25,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    total = db.scalar(select(func.count()).select_from(Prediction).where(Prediction.user_id == current_user.id)) or 0
    rows = db.scalars(
        select(Prediction)
        .where(Prediction.user_id == current_user.id)
        .order_by(desc(Prediction.created_at))
        .offset(offset)
        .limit(limit)
    ).all()
    items = [
        {
            "id": r.id,
            "created_at": r.created_at.isoformat(),
            "country": r.country,
            "city": r.city,
            "locality": r.locality,
            "property_type": r.property_type,
            "area_sqft": r.area_sqft,
            "bedrooms": r.bedrooms,
            "expected_price_usd": r.expected_price_usd,
            "lower_price_usd": r.lower_price_usd,
            "upper_price_usd": r.upper_price_usd,
            "currency": r.currency,
            "expected_price": r.expected_price,
            "model_version": r.model_version,
            "model_name": r.model_name,
            "source_platform": r.source_platform,
        }
        for r in rows
    ]
    return {"items": items, "total": int(total)}


@router.post("/compare")
def compare_predictions(
    body: ComparePredictionsRequest,
    db: Session = Depends(get_db),
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    if not engine.is_ready:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Trained ML model not loaded.")
    results: list[dict[str, Any]] = []
    for prop in body.properties:
        res = engine.predict(prop.model_dump())
        _persist_prediction(db, res, prop, current_user)
        results.append(res)
    return {"results": results}


@router.get("/{prediction_id}")
def get_prediction(
    prediction_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    row = db.get(Prediction, prediction_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found.")
    if row.user_id is not None and (current_user is None or current_user.id != row.user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to access this prediction.")
    return json.loads(row.response_json)


@router.post("/{prediction_id}/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(
    prediction_id: str,
    body: FeedbackRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict[str, str]:
    row = db.get(Prediction, prediction_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found.")
    if row.user_id is not None and row.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")
    fb = UserFeedback(
        prediction_id=prediction_id,
        user_id=current_user.id,
        reported_price=body.reported_price,
        currency=body.currency.upper(),
        price_category=body.price_category,
        notes=body.notes,
        verification_status="pending_review",
    )
    db.add(fb)
    db.commit()
    return {"id": fb.id, "status": fb.verification_status}


@router.get("/{prediction_id}/export/pdf")
def export_prediction_pdf(
    prediction_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> Response:
    row = db.get(Prediction, prediction_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prediction not found.")
    if row.user_id is not None and (current_user is None or current_user.id != row.user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to export this prediction.")
    pdf_bytes = generate_prediction_pdf(json.loads(row.response_json))
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="estatelens-valuation-{prediction_id[:8]}.pdf"'},
    )

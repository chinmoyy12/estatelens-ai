from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user_optional, get_inference_engine
from apps.api.app.models import DocumentAnalysisRecord, User, VisionAnalysisRecord
from apps.api.app.schemas import (
    CircleRateCompareRequest,
    InvestmentRequestSchema,
    PredictionRequestSchema,
)
from ml.climate.environmental import fetch_environmental_profile
from ml.data_ops.observatory import export_parquet_and_profile
from ml.documents.extractor import analyze_uploaded_document
from ml.finance.calculator import run_investment_analysis
from ml.forecasting.engine import detect_market_anomalies, forecast_city_market
from ml.geospatial.engine import build_spatial_heatmap, fetch_osm_pois, resolve_coordinates
from ml.india.intelligence import (
    INDIA_LAND_PORTAL_REGISTRY,
    INDIA_REGIONAL_UNITS_TO_SQFT,
    INDICATIVE_CIRCLE_RATE_SCHEDULES,
    compare_circle_rate,
)
from ml.inference.predictor import EstateLensInferenceEngine
from ml.multimodal.vision import analyze_floorplan_image, analyze_property_image

router = APIRouter(tags=["Next-Gen Intelligence"])

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_DOC_BYTES = 15 * 1024 * 1024


@router.post("/vision/analyze", status_code=status.HTTP_201_CREATED)
async def analyze_vision_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    raw = await file.read()
    if len(raw) > MAX_IMAGE_BYTES or len(raw) == 0:
        raise HTTPException(status_code=422, detail="Image must be between 1 byte and 10 MB.")
    fname = file.filename or "uploaded_photo.jpg"
    existing_hashes = set(db.scalars(select(VisionAnalysisRecord.perceptual_dhash)).all())
    try:
        res = analyze_property_image(raw, fname, known_hashes=existing_hashes)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid image file: {exc}") from exc

    rec = VisionAnalysisRecord(
        user_id=current_user.id if current_user else None,
        filename=fname,
        perceptual_dhash=res["perceptual_dhash"],
        quality_score=float(res["quality_assessment"]["overall_quality_score"]),
        result_json=json.dumps(res),
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id, **res}


@router.post("/vision/floorplan")
async def analyze_floorplan(
    file: UploadFile = File(...),
    known_total_area_sqft: float | None = Form(None),
) -> dict[str, Any]:
    raw = await file.read()
    if len(raw) > MAX_IMAGE_BYTES or len(raw) == 0:
        raise HTTPException(status_code=422, detail="Floor plan image must be between 1 byte and 10 MB.")
    try:
        return analyze_floorplan_image(raw, file.filename or "floorplan.png", known_total_area_sqft)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not parse floor plan image: {exc}") from exc


@router.get("/vision/ablation")
def get_multimodal_ablation() -> dict[str, Any]:
    settings = get_settings()
    path = Path(settings.MODEL_REGISTRY_DIR) / "multimodal_ablation.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Modality ablation report not generated yet.")
    return json.loads(path.read_text(encoding="utf-8"))


@router.post("/documents/analyze", status_code=status.HTTP_201_CREATED)
async def analyze_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    raw = await file.read()
    if len(raw) > MAX_DOC_BYTES or len(raw) == 0:
        raise HTTPException(status_code=422, detail="Document must be between 1 byte and 15 MB.")
    fname = file.filename or "document.pdf"
    try:
        res = analyze_uploaded_document(raw, fname)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Document parsing failed: {exc}") from exc

    rec = DocumentAnalysisRecord(
        user_id=current_user.id if current_user else None,
        filename=fname,
        file_type=res["file_type"],
        page_count=int(res["page_count"]),
        confidence_score=float(res["confidence_score"]),
        result_json=json.dumps(res),
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id, **res}


@router.get("/geospatial/pois")
def geospatial_pois(
    city: str = "Paris",
    latitude: float | None = None,
    longitude: float | None = None,
    radius_m: int = 1500,
) -> dict[str, Any]:
    lat, lon, precision = resolve_coordinates(city, latitude, longitude)
    if lat is None or lon is None:
        return {
            "status": "coordinates_unavailable",
            "city": city,
            "precision": precision,
            "pois": [],
            "counts": {},
        }
    poi_res = fetch_osm_pois(lat, lon, radius_m=min(3000, max(300, radius_m)))
    return {"city": city, "latitude": lat, "longitude": lon, "precision": precision, **poi_res}


@router.get("/geospatial/heatmap")
def geospatial_heatmap(
    city: str | None = None,
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
) -> dict[str, Any]:
    if engine.reference_df is None or engine.reference_df.empty:
        return {"status": "empty", "features": []}
    return build_spatial_heatmap(engine.reference_df, city=city)


@router.get("/climate/profile")
def climate_profile(
    city: str = "Paris",
    latitude: float | None = None,
    longitude: float | None = None,
) -> dict[str, Any]:
    return fetch_environmental_profile(city=city, latitude=latitude, longitude=longitude)


@router.get("/forecasting/market")
def market_forecast(
    city: str | None = None,
    horizon_months: int = 6,
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
) -> dict[str, Any]:
    if engine.reference_df is None or engine.reference_df.empty:
        return {"status": "empty"}
    return forecast_city_market(engine.reference_df, city=city, horizon_months=min(12, max(1, horizon_months)))


@router.get("/forecasting/anomalies")
def market_anomalies(
    city: str | None = None,
    limit: int = 25,
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
) -> dict[str, Any]:
    if engine.reference_df is None or engine.reference_df.empty:
        return {"status": "empty", "anomalies": []}
    return detect_market_anomalies(engine.reference_df, city=city, limit=min(100, max(1, limit)))


@router.post("/finance/simulate")
def simulate_investment(body: InvestmentRequestSchema) -> dict[str, Any]:
    return run_investment_analysis(body.model_dump())


@router.get("/india/portals")
def india_portals() -> dict[str, Any]:
    return {
        "portals": INDIA_LAND_PORTAL_REGISTRY,
        "indicative_circle_rates": INDICATIVE_CIRCLE_RATE_SCHEDULES,
        "regional_units": INDIA_REGIONAL_UNITS_TO_SQFT,
    }


@router.post("/india/circle-rate")
def india_circle_rate_compare(body: CircleRateCompareRequest) -> dict[str, Any]:
    try:
        return compare_circle_rate(
            city=body.city,
            area_value=body.area_value,
            area_unit=body.area_unit,
            official_circle_rate_inr_per_sqft=body.official_circle_rate_inr_per_sqft,
            asking_or_market_price_inr=body.asking_or_market_price_inr,
            urban_rural=body.urban_rural,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/observatory/parquet")
def observatory_parquet() -> dict[str, Any]:
    settings = get_settings()
    csv_path = Path(settings.DATASET_DIR) / "processed" / "validated_properties.csv"
    pq_path = Path(settings.DATASET_DIR) / "processed" / "validated_properties.parquet"
    return export_parquet_and_profile(csv_path, pq_path)


@router.post("/lab/compare-models")
def lab_compare_models(
    body: PredictionRequestSchema,
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
) -> dict[str, Any]:
    if not engine.is_ready:
        raise HTTPException(status_code=503, detail="ML model bundle not loaded.")
    return engine.compare_all_models_live(body.model_dump())

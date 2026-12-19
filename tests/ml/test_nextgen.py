from __future__ import annotations

import io
from pathlib import Path

import pandas as pd
import pytest
from PIL import Image, ImageDraw

from ml.currency.live_fx import get_live_fx_rates
from ml.data_ops.observatory import export_parquet_and_profile
from ml.documents.extractor import analyze_uploaded_document
from ml.finance.calculator import run_investment_analysis
from ml.forecasting.engine import detect_market_anomalies, forecast_city_market
from ml.geospatial.engine import resolve_coordinates
from ml.india.intelligence import compare_circle_rate
from ml.multimodal.vision import analyze_floorplan_image, analyze_property_image


def _make_sample_photo(width: int = 800, height: int = 600, dark: bool = False) -> bytes:
    color = (20, 20, 20) if dark else (210, 220, 215)
    img = Image.new("RGB", (width, height), color)
    draw = ImageDraw.Draw(img)
    if not dark:
        draw.rectangle([50, 250, 350, 550], fill=(70, 140, 80))
        draw.rectangle([400, 100, 720, 450], fill=(235, 235, 230), outline=(40, 40, 40), width=4)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _make_sample_floorplan() -> bytes:
    img = Image.new("L", (400, 400), 255)
    draw = ImageDraw.Draw(img)
    # Outer walls + 2 interior rooms
    draw.rectangle([30, 30, 370, 370], outline=0, width=8)
    draw.line([200, 30, 200, 370], fill=0, width=8)
    draw.line([30, 220, 200, 220], fill=0, width=8)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_computer_vision_quality_and_duplicate_detection() -> None:
    good = analyze_property_image(_make_sample_photo(), "living.jpg")
    assert good["dimensions"]["width"] == 800
    assert "perceptual_dhash" in good

    dup = analyze_property_image(_make_sample_photo(), "living_copy.jpg", known_hashes={good["perceptual_dhash"]})
    assert dup["is_duplicate"] is True
    assert any("Duplicate" in w for w in dup["quality_assessment"]["warnings"])

    dark = analyze_property_image(_make_sample_photo(width=320, height=240, dark=True), "dark.jpg")
    assert dark["quality_assessment"]["usable_for_inspection"] is False
    assert any("Low resolution" in w for w in dark["quality_assessment"]["warnings"])


def test_floorplan_segmentation_respects_missing_scale() -> None:
    fp_bytes = _make_sample_floorplan()
    unscaled = analyze_floorplan_image(fp_bytes, "plan.png")
    assert unscaled["detected_room_count"] >= 2
    assert unscaled["scale_provided"] is False
    assert all(r["estimated_sqft"] is None for r in unscaled["rooms"])

    scaled = analyze_floorplan_image(fp_bytes, "plan.png", known_total_area_sqft=1200.0)
    assert scaled["scale_provided"] is True
    assert all(r["estimated_sqft"] is not None and r["estimated_sqft"] > 0 for r in scaled["rooms"])


def test_investment_calculator_irr_emi_and_scenarios() -> None:
    res = run_investment_analysis(
        {
            "purchase_price": 500_000,
            "down_payment_pct": 20,
            "annual_interest_rate_pct": 6.0,
            "loan_term_years": 30,
            "monthly_rent": 3000,
            "vacancy_rate_pct": 5,
            "holding_years": 10,
            "renovation_cost": 20_000,
            "assumed_renovation_uplift": 35_000,
        }
    )
    m = res["metrics"]
    # 400k loan @ 6% 30yr => ~$2,398.20/mo
    assert m["monthly_emi"] == pytest.approx(2398.20, abs=1.0)
    assert m["gross_yield_pct"] == pytest.approx(7.2, abs=0.05)
    assert m["irr_pct"] is not None
    assert len(res["scenarios"]) == 7
    assert res["renovation_analysis"]["estimated_net_gain"] == 15_000.0


def test_document_extraction_and_india_circle_rate() -> None:
    txt = b"Sale Agreement dated 2026-04-12 for Apartment measuring 1,250 sq ft at PIN 781005. Total consideration Rs. 54,00,000."
    doc = analyze_uploaded_document(txt, "deed_summary.txt")
    assert doc["page_count"] == 1
    assert any(f["field"] == "property_area" for f in doc["extracted_facts"])
    assert any(f["field"] == "postal_or_pin_code" and f["value"] == "781005" for f in doc["extracted_facts"])
    assert "NEVER establishes legal title" in doc["disclaimer"]

    cr = compare_circle_rate("Guwahati", 1.0, "katha_assam", 3400.0, 12_000_000.0)
    assert cr["area_sqft"] == pytest.approx(2880.0)
    assert cr["circle_baseline_total_inr"] == pytest.approx(2880.0 * 3400.0)


def test_forecasting_anomalies_and_duckdb_observatory() -> None:
    csv_path = Path("ml/datasets/processed/validated_properties.csv")
    if not csv_path.exists():
        pytest.skip("Ingested dataset missing")
    df = pd.read_csv(csv_path, low_memory=False)
    fc = forecast_city_market(df, city="Singapore", horizon_months=6)
    assert fc["status"] in {"ready", "insufficient_history"}
    if fc["status"] == "ready":
        assert len(fc["forecast"]) == 6
        assert len(fc["backtest_comparison"]) >= 1

    anom = detect_market_anomalies(df, city="New York", limit=10)
    assert anom["status"] == "ready"
    assert len(anom["anomalies"]) <= 10

    obs = export_parquet_and_profile(csv_path, Path("ml/datasets/processed/validated_properties.parquet"))
    assert obs["status"] == "operational"
    assert obs["summary"]["total_rows"] >= 5000


def test_live_fx_and_coordinate_resolution() -> None:
    fx = get_live_fx_rates()
    assert fx["base"] == "USD"
    assert fx["rates"]["INR"] > 40.0
    assert fx["rates"]["SGD"] > 1.0
    lat, lon, src = resolve_coordinates("Guwahati", None, None)
    assert lat == pytest.approx(26.1445)
    assert lon == pytest.approx(91.7362)
    assert src == "city_centroid_fallback"

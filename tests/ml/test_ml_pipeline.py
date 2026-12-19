from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from ml.common.units import normalize_area_to_sqft, normalize_price_to_usd, normalize_property_type
from ml.feature_engineering.featurizer import PropertyFeaturePipeline
from ml.inference.predictor import EstateLensInferenceEngine
from ml.preprocessing.cleaner import validate_and_clean_records


def test_area_unit_normalization_never_guesses_unknown() -> None:
    sqft, unit = normalize_area_to_sqft(100, "sqm")
    assert unit == "sqm"
    assert sqft == pytest.approx(1076.39104, rel=1e-4)

    sqyd, unit2 = normalize_area_to_sqft(100, "sqyd")
    assert unit2 == "sqyd"
    assert sqyd == pytest.approx(900.0)

    acres, unit3 = normalize_area_to_sqft(1, "acres")
    assert unit3 == "acres"
    assert acres == pytest.approx(43560.0)

    unknown_area, unknown_unit = normalize_area_to_sqft(1000, "bigha_unknown")
    assert unknown_area is None
    assert unknown_unit is None


def test_currency_and_property_type_normalization() -> None:
    usd, code = normalize_price_to_usd(100000, "SGD")
    assert code == "SGD"
    assert usd == pytest.approx(74500.0)
    assert normalize_property_type("07 RENTALS - WALKUP APARTMENTS") == "apartment"
    assert normalize_property_type("01 ONE FAMILY DWELLINGS") == "independent_house"
    assert normalize_property_type("21 OFFICE BUILDINGS") is None


def test_validation_deduplication_and_rejections() -> None:
    raw = [
        {
            "source_name": "TestSource",
            "source_record_id": "1",
            "country": "USA",
            "city": "New York",
            "locality": "Brooklyn",
            "address": "10 Main St",
            "raw_property_type": "apartment",
            "raw_area": 1000,
            "raw_area_unit": "sqft",
            "raw_price": 650000,
            "currency": "USD",
            "transaction_date": "2026-01-15",
            "collected_at": "2026-12-18T00:00:00Z",
            "price_category": "verified_transaction",
        },
        # Duplicate content fingerprint
        {
            "source_name": "OtherSource",
            "source_record_id": "2",
            "country": "USA",
            "city": "New York",
            "locality": "Brooklyn",
            "address": "10 Main St",
            "raw_property_type": "apartment",
            "raw_area": 1000,
            "raw_area_unit": "sqft",
            "raw_price": 650000,
            "currency": "USD",
            "transaction_date": "2026-01-15",
            "collected_at": "2026-12-18T00:00:00Z",
            "price_category": "verified_transaction",
        },
        # Missing price
        {
            "source_name": "TestSource",
            "source_record_id": "3",
            "country": "USA",
            "city": "New York",
            "locality": "Queens",
            "raw_property_type": "apartment",
            "raw_area": 900,
            "raw_area_unit": "sqft",
            "raw_price": None,
            "currency": "USD",
        },
        # Unknown area unit
        {
            "source_name": "TestSource",
            "source_record_id": "4",
            "country": "USA",
            "city": "New York",
            "locality": "Queens",
            "raw_property_type": "apartment",
            "raw_area": 900,
            "raw_area_unit": "mystery_unit",
            "raw_price": 500000,
            "currency": "USD",
        },
    ]
    val_df, rej_df, report = validate_and_clean_records(raw)
    assert len(val_df) == 1
    assert len(rej_df) == 3
    assert report["duplicate_records"] == 1
    assert report["missing_price_records"] == 1


def test_feature_pipeline_handles_unseen_categories_and_missing_values() -> None:
    train_df = pd.DataFrame(
        [
            {
                "id": f"r{i}",
                "country": "USA",
                "city": "New York",
                "locality": "Brooklyn",
                "property_type": "apartment",
                "area_sqft": 900 + i * 50,
                "bedrooms": 2 if i % 2 == 0 else None,
                "bathrooms": None,
                "property_age_years": 20.0,
                "floor_number": 3,
                "total_floors": None,
                "latitude": None,
                "longitude": None,
                "transaction_date": "2026-02-01",
                "split_group_key": f"g{i}",
            }
            for i in range(12)
        ]
    )
    y_log = np.log1p(np.linspace(500_000, 900_000, 12))
    pipe = PropertyFeaturePipeline(smoothing_m=5.0)
    X_train = pipe.fit_transform_train(train_df, y_log, train_df["split_group_key"], n_splits=3)
    assert X_train.isna().sum().sum() == 0

    unseen_df = pd.DataFrame(
        [
            {
                "country": "Mars",
                "city": "Olympus",
                "locality": "Crater",
                "property_type": "villa",
                "area_sqft": 2000,
                "bedrooms": None,
                "bathrooms": None,
                "property_age_years": None,
                "floor_number": None,
                "total_floors": None,
                "latitude": None,
                "longitude": None,
                "transaction_date": None,
            }
        ]
    )
    X_unseen = pipe.transform(unseen_df)
    assert X_unseen.shape == (1, X_train.shape[1])
    assert X_unseen.isna().sum().sum() == 0


def test_production_inference_engine_conformal_and_shap() -> None:
    bundle_path = Path("ml/model_registry/active_model_bundle.joblib")
    if not bundle_path.exists():
        pytest.skip("Trained model bundle not yet built")

    engine = EstateLensInferenceEngine()
    assert engine.is_ready

    known = engine.predict(
        {
            "country": "Singapore",
            "city": "Singapore",
            "locality": "Tampines",
            "property_type": "apartment",
            "bedrooms": 3,
            "built_up_area": 95,
            "area_unit": "sqm",
            "property_age_years": 15,
            "target_currency": "USD",
        }
    )
    assert known["lower_price_usd"] <= known["expected_price_usd"] <= known["upper_price_usd"]
    assert len(known["shap_factors"]) > 0
    assert len(known["comparable_properties"]) > 0
    assert known["data_coverage_warning"] is None

    unseen = engine.predict(
        {
            "country": "Canada",
            "city": "Toronto",
            "locality": "Yorkville",
            "property_type": "apartment",
            "built_up_area": 900,
            "area_unit": "sqft",
            "target_currency": "USD",
        }
    )
    assert unseen["data_coverage_warning"] is not None
    assert unseen["lower_price_usd"] < unseen["expected_price_usd"] < unseen["upper_price_usd"]

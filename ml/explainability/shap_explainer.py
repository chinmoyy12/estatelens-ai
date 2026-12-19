from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import shap

from ml.feature_engineering.featurizer import ALL_MODEL_FEATURES, FEATURE_DISPLAY_NAMES


def build_shap_explainer(model: Any, background_x: pd.DataFrame) -> Any:
    """Build an exact TreeExplainer (or LinearExplainer / Kernel fallback) for the trained model."""
    cls_name = type(model).__name__.lower()
    if any(k in cls_name for k in ("xgb", "lgbm", "catboost", "forest", "trees", "histgradient", "gradientboosting")):
        return shap.TreeExplainer(model)
    if any(k in cls_name for k in ("linear", "ridge", "huber")):
        return shap.LinearExplainer(model, background_x)
    return shap.Explainer(model.predict, background_x.iloc[: min(100, len(background_x))])


def compute_global_importance(explainer: Any, sample_x: pd.DataFrame) -> list[dict[str, Any]]:
    """Compute mean absolute SHAP values across a validation sample."""
    sv = explainer.shap_values(sample_x)
    if isinstance(sv, list):
        sv = sv[0]
    mean_abs = np.mean(np.abs(np.asarray(sv)), axis=0)
    total = float(np.sum(mean_abs)) or 1.0
    items: list[dict[str, Any]] = [
        {
            "feature": col,
            "display_name": FEATURE_DISPLAY_NAMES.get(col, col),
            "importance": round(float(val / total), 4),
        }
        for col, val in zip(ALL_MODEL_FEATURES, mean_abs, strict=True)
    ]
    items.sort(key=lambda x: x["importance"], reverse=True)
    return items[:15]


def explain_single_prediction(
    explainer: Any,
    row_x: pd.DataFrame,
    raw_input: dict[str, Any],
    expected_price_usd: float,
    top_k: int = 8,
) -> list[dict[str, Any]]:
    """
    Generate authentic local SHAP explanations for a single prediction.
    Converts log-space SHAP contributions into USD impact relative to the predicted value.
    """
    sv = explainer.shap_values(row_x)
    if isinstance(sv, list):
        sv = sv[0]
    shap_vec = np.asarray(sv)[0]

    # Map log-space attribution to proportional USD impact
    abs_sum = float(np.sum(np.abs(shap_vec)))
    factors: list[dict[str, Any]] = []

    for idx, col in enumerate(ALL_MODEL_FEATURES):
        s_val = float(shap_vec[idx])
        if abs(s_val) < 1e-4:
            continue
        # Approximate marginal USD effect around expected_price_usd
        usd_delta = float(expected_price_usd * (np.expm1(s_val)))
        direction = "positive" if s_val > 0 else "negative"
        display_name = FEATURE_DISPLAY_NAMES.get(col, col)
        val_str = _format_feature_value(col, row_x.iloc[0][col], raw_input)

        verb = "increases" if s_val > 0 else "reduces"
        factors.append(
            {
                "feature": col,
                "display_name": display_name,
                "feature_value": val_str,
                "impact_usd": round(usd_delta, 2),
                "direction": direction,
                "explanation": f"{display_name} ({val_str}) {verb} the estimate relative to the market baseline.",
                "_abs": abs(s_val) if abs_sum > 0 else 0.0,
            }
        )

    factors.sort(key=lambda x: x["_abs"], reverse=True)
    trimmed = factors[:top_k]
    for item in trimmed:
        item.pop("_abs", None)
    return trimmed


def _format_feature_value(col: str, encoded_val: float, raw_input: dict[str, Any]) -> str:
    if col in {"area_sqft", "log_area_sqft"}:
        return f"{float(raw_input.get('area_sqft') or encoded_val):,.0f} sq ft"
    if col == "bedrooms":
        b = raw_input.get("bedrooms")
        return f"{int(b)} beds" if b is not None else "Imputed from area"
    if col == "bathrooms":
        b = raw_input.get("bathrooms")
        return f"{b} baths" if b is not None else "Imputed"
    if col == "property_age_years":
        a = raw_input.get("property_age_years")
        return f"{int(round(float(a)))} yrs" if a is not None else "Imputed"
    if col in {"locality_te_log_price", "locality_te_log_ppsf"}:
        return str(raw_input.get("locality") or "Locality")
    if col in {"city_te_log_price", "city_te_log_ppsf", "city_cat"}:
        return str(raw_input.get("city") or "City")
    if col in {"country_te_log_price", "country_cat"}:
        return str(raw_input.get("country") or "Country")
    if col == "property_type_cat":
        return str(raw_input.get("property_type") or "Property").replace("_", " ").title()
    if col == "furnishing_cat":
        return str(raw_input.get("furnishing_status") or "unknown").replace("_", " ").title()
    if col == "floor_number":
        f = raw_input.get("floor_number")
        return f"Floor {int(f)}" if f is not None else "Imputed"
    if col in {"has_parking", "has_balcony", "has_lift", "has_security", "is_gated_community"}:
        return "Yes" if float(encoded_val) >= 0.5 else "No"
    return f"{encoded_val:.2f}"

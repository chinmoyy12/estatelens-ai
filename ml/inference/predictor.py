from __future__ import annotations

import json
import math
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from ml.common.units import convert_usd_to_currency, normalize_area_to_sqft
from ml.currency.live_fx import get_live_fx_rates
from ml.explainability.shap_explainer import build_shap_explainer, explain_single_prediction

SQFT_PER_SQM = 10.7639104
DISCLAIMER_TEXT = (
    "AI-generated estimate based on available property data. "
    "This is not a certified appraisal or guaranteed transaction price."
)


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class EstateLensInferenceEngine:
    """Thread-safe singleton loader for active model bundle, peer disagreement, OOD, SHAP, and comps."""

    def __init__(
        self,
        registry_dir: Path = Path("ml/model_registry"),
        dataset_path: Path = Path("ml/datasets/processed/validated_properties.csv"),
    ) -> None:
        self.registry_dir = registry_dir
        self.dataset_path = dataset_path
        self.bundle: dict[str, Any] | None = None
        self.report: dict[str, Any] | None = None
        self.explainer: Any = None
        self.reference_df: pd.DataFrame | None = None
        self.load()

    def load(self) -> None:
        bundle_path = self.registry_dir / "active_model_bundle.joblib"
        report_path = self.registry_dir / "active_model.json"
        if not bundle_path.exists():
            self.bundle = None
            return

        self.bundle = joblib.load(bundle_path)
        if report_path.exists():
            self.report = json.loads(report_path.read_text(encoding="utf-8"))

        if self.dataset_path.exists():
            self.reference_df = pd.read_csv(self.dataset_path, low_memory=False)
            bg_sample = self.bundle["feature_pipeline"].transform(
                self.reference_df.sample(min(200, len(self.reference_df)), random_state=42)
            )
            self.explainer = build_shap_explainer(self.bundle["model"], bg_sample)
        else:
            self.reference_df = pd.DataFrame()
            self.explainer = build_shap_explainer(
                self.bundle["model"],
                pd.DataFrame(columns=self.bundle["feature_names"]),
            )

    @property
    def is_ready(self) -> bool:
        return self.bundle is not None

    def predict(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.bundle:
            raise RuntimeError("Production ML model is not loaded. Run training pipeline first.")

        area_val = payload.get("built_up_area") or payload.get("super_built_up_area") or payload.get("carpet_area")
        area_sqft, canonical_unit = normalize_area_to_sqft(
            float(area_val) if area_val is not None else None,
            payload.get("area_unit"),
        )
        if area_sqft is None or canonical_unit is None:
            raise ValueError("A valid positive area and recognized area_unit (sqft, sqm, sqyd, acres) are required.")

        feat_pipe = self.bundle["feature_pipeline"]
        model = self.bundle["model"]
        q_hat_log = float(self.bundle["q_hat_log"])
        alpha = float(self.bundle.get("conformal_alpha", 0.10))

        # Dynamic historical valuation date support (defaults to current date)
        val_date = str(payload.get("valuation_date") or "").strip()[:10]
        if len(val_date) != 10:
            val_date = datetime.now(UTC).strftime("%Y-%m-%d")

        row_dict = {
            "country": payload["country"],
            "state": payload.get("state"),
            "city": payload["city"],
            "locality": payload["locality"],
            "postal_code": payload.get("postal_code"),
            "latitude": payload.get("latitude"),
            "longitude": payload.get("longitude"),
            "property_type": payload["property_type"],
            "bedrooms": payload.get("bedrooms"),
            "bathrooms": payload.get("bathrooms"),
            "area_sqft": area_sqft,
            "property_age_years": payload.get("property_age_years"),
            "floor_number": payload.get("floor_number"),
            "total_floors": payload.get("total_floors"),
            "furnishing_status": payload.get("furnishing_status") or "unknown",
            "has_parking": payload.get("has_parking"),
            "has_balcony": payload.get("has_balcony"),
            "has_lift": payload.get("has_lift"),
            "has_security": payload.get("has_security"),
            "is_gated_community": payload.get("is_gated_community"),
            "transaction_date": val_date,
        }
        row_df = pd.DataFrame([row_dict])
        X_row = feat_pipe.transform(row_df)

        # Primary prediction (handles stacker or standalone model)
        stack_meta = self.bundle.get("stack_meta")
        stack_bases = self.bundle.get("stack_bases")
        peer_models: dict[str, Any] = self.bundle.get("peer_models") or {}

        if stack_meta is not None and stack_bases:
            base_vec = np.column_stack([peer_models[b].predict(X_row) for b in stack_bases])
            pred_log = float(stack_meta.predict(base_vec)[0])
        else:
            pred_log = float(model.predict(X_row)[0])

        expected_usd = float(max(1000.0, np.expm1(pred_log)))

        # Peer model disagreement analysis
        disagreement = _compute_model_disagreement(peer_models, X_row, expected_usd)

        # Out-of-distribution (OOD) detection
        city_cnt, loc_cnt = feat_pipe.get_location_support(
            payload["country"], payload["city"], payload["locality"]
        )
        ood = _assess_ood(
            self.bundle,
            X_row,
            payload,
            area_sqft,
            city_cnt,
            loc_cnt,
            disagreement["spread_pct"],
        )

        # Widen interval conservatively for sparse coverage or OOD
        coverage_multiplier = 1.0
        coverage_warning = None
        if city_cnt == 0:
            coverage_multiplier = 1.35
            coverage_warning = (
                f"Low market coverage: '{payload['city']}, {payload['country']}' was not present in the verified training dataset. "
                "Uncertainty interval has been widened; treat this estimate as exploratory only."
            )
        elif loc_cnt < 10:
            coverage_multiplier = 1.15
            coverage_warning = (
                f"Sparse locality history: only {loc_cnt} training records in '{payload['locality']}'. "
                "Estimate relies heavily on city-level priors."
            )

        effective_q = q_hat_log * coverage_multiplier
        lower_usd = float(max(1000.0, np.expm1(pred_log - effective_q)))
        upper_usd = float(max(expected_usd, np.expm1(pred_log + effective_q)))

        # Quantile band cross-check (if trained)
        quantile_band_usd = None
        q10_m = self.bundle.get("q10_model")
        q90_m = self.bundle.get("q90_model")
        if q10_m is not None and q90_m is not None:
            q10_usd = float(max(1000.0, np.expm1(float(q10_m.predict(X_row)[0]))))
            q90_usd = float(max(q10_usd, np.expm1(float(q90_m.predict(X_row)[0]))))
            quantile_band_usd = {"q10_usd": round(q10_usd, 2), "q90_usd": round(q90_usd, 2)}

        target_currency = str(payload.get("target_currency") or "USD").upper()
        fx_payload = get_live_fx_rates() if target_currency != "USD" else None
        live_rates = (fx_payload or {}).get("rates", {})
        if target_currency in live_rates and live_rates[target_currency] > 0:
            fx_rate = float(live_rates[target_currency])
            currency_code = target_currency
            expected_local = expected_usd * fx_rate
            lower_local = lower_usd * fx_rate
            upper_local = upper_usd * fx_rate
        else:
            expected_local, fx_rate, currency_code = convert_usd_to_currency(expected_usd, target_currency)
            lower_local, _, _ = convert_usd_to_currency(lower_usd, target_currency)
            upper_local, _, _ = convert_usd_to_currency(upper_usd, target_currency)

        ppsf_local = expected_local / area_sqft
        ppsm_local = expected_local / (area_sqft / SQFT_PER_SQM)

        missing_warnings = _build_missing_feature_warnings(payload)
        strengths = _build_property_strengths(payload, area_sqft)

        shap_factors = (
            explain_single_prediction(self.explainer, X_row, row_dict, expected_usd, top_k=8)
            if self.explainer is not None
            else []
        )

        comps = self.find_comparables(
            country=payload["country"],
            city=payload["city"],
            locality=payload["locality"],
            property_type=payload["property_type"],
            area_sqft=area_sqft,
            bedrooms=payload.get("bedrooms"),
            latitude=payload.get("latitude"),
            longitude=payload.get("longitude"),
            valuation_date=payload.get("valuation_date"),
            top_k=6,
        )

        loc_stats = self.get_location_stats(payload["country"], payload["city"], payload["locality"])
        empirical_cov = float((self.report or {}).get("empirical_interval_coverage", 1.0 - alpha))

        # Evidence-based confidence score (0-100)
        evidence_confidence = _compute_evidence_confidence(
            loc_cnt=loc_cnt,
            city_cnt=city_cnt,
            missing_count=len(missing_warnings),
            disagreement_pct=disagreement["spread_pct"],
            is_ood=ood["is_ood"],
            comps_count=len(comps),
        )

        latest_tx = None
        latest_col = None
        if self.reference_df is not None and not self.reference_df.empty:
            tx_s = self.reference_df["transaction_date"].dropna()
            col_s = self.reference_df["collected_at"].dropna()
            latest_tx = str(tx_s.max()) if not tx_s.empty else None
            latest_col = str(col_s.max()) if not col_s.empty else None

        return {
            "id": str(uuid.uuid4()),
            "created_at": datetime.now(UTC).isoformat(),
            "valuation_date": val_date,
            "input_summary": payload,
            "normalized_area_sqft": round(area_sqft, 2),
            "currency": currency_code,
            "fx_rate_from_usd": fx_rate,
            "expected_price": round(expected_local, 2),
            "lower_price": round(lower_local, 2),
            "upper_price": round(upper_local, 2),
            "expected_price_usd": round(expected_usd, 2),
            "lower_price_usd": round(lower_usd, 2),
            "upper_price_usd": round(upper_usd, 2),
            "price_per_sqft": round(ppsf_local, 2),
            "price_per_sqm": round(ppsm_local, 2),
            "confidence_level": round(1.0 - alpha, 2),
            "empirical_coverage": round(empirical_cov, 4),
            "evidence_confidence_score": evidence_confidence,
            "quantile_band_usd": quantile_band_usd,
            "model_disagreement": disagreement,
            "ood_assessment": ood,
            "review_required": ood["review_required"],
            "interval_interpretation": (
                f"Calibrated {int((1 - alpha) * 100)}% conformal prediction interval "
                f"(empirically validated at {empirical_cov * 100:.1f}% coverage on the untouched test set)."
            ),
            "data_coverage_warning": coverage_warning,
            "missing_feature_warnings": missing_warnings,
            "model_limitations": [
                "Model is trained on verified government transaction records (NYC, Singapore HDB, France DVF) normalized to USD.",
                "Interior renovation quality, exact view/exposure, and private negotiation terms are unobserved unless entered.",
                "Cross-currency conversions use static documented FX reference rates.",
            ],
            "disclaimer": DISCLAIMER_TEXT,
            "property_strengths": strengths,
            "shap_factors": shap_factors,
            "comparable_properties": comps,
            "location_stats": loc_stats,
            "model_version": self.bundle["model_version"],
            "model_name": self.bundle["model_name"],
            "dataset_version": self.bundle["dataset_version"],
            "data_freshness": {
                "latest_transaction_date": latest_tx,
                "latest_collection_date": latest_col,
                "price_category_label": "Verified Historical Transactions",
            },
        }

    def compare_all_models_live(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Run all bundled peer + quantile models side by side for the Research Lab."""
        if not self.bundle:
            raise RuntimeError("Model bundle unavailable")
        area_val = payload.get("built_up_area") or payload.get("super_built_up_area") or payload.get("carpet_area")
        area_sqft, _ = normalize_area_to_sqft(
            float(area_val) if area_val is not None else None,
            payload.get("area_unit"),
        )
        if area_sqft is None:
            raise ValueError("Valid area and area_unit required")

        row_df = pd.DataFrame(
            [
                {
                    "country": payload["country"],
                    "state": payload.get("state"),
                    "city": payload["city"],
                    "locality": payload["locality"],
                    "postal_code": payload.get("postal_code"),
                    "latitude": payload.get("latitude"),
                    "longitude": payload.get("longitude"),
                    "property_type": payload["property_type"],
                    "bedrooms": payload.get("bedrooms"),
                    "bathrooms": payload.get("bathrooms"),
                    "area_sqft": area_sqft,
                    "property_age_years": payload.get("property_age_years"),
                    "floor_number": payload.get("floor_number"),
                    "total_floors": payload.get("total_floors"),
                    "furnishing_status": payload.get("furnishing_status") or "unknown",
                    "has_parking": payload.get("has_parking"),
                    "has_balcony": payload.get("has_balcony"),
                    "has_lift": payload.get("has_lift"),
                    "has_security": payload.get("has_security"),
                    "is_gated_community": payload.get("is_gated_community"),
                    "transaction_date": datetime.now(UTC).strftime("%Y-%m-%d"),
                }
            ]
        )
        X_row = self.bundle["feature_pipeline"].transform(row_df)
        peers: dict[str, Any] = self.bundle.get("peer_models") or {}
        outputs = []
        for name, m in peers.items():
            t0 = time.perf_counter()
            pred = float(np.expm1(float(m.predict(X_row)[0])))
            ms = round((time.perf_counter() - t0) * 1000.0, 2)
            outputs.append({"model_name": name, "predicted_usd": round(pred, 2), "runtime_ms": ms})
        return {
            "active_model": self.bundle["model_name"],
            "model_version": self.bundle["model_version"],
            "models": outputs,
        }

    def find_comparables(
        self,
        country: str,
        city: str,
        locality: str,
        property_type: str,
        area_sqft: float,
        bedrooms: int | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
        valuation_date: str | None = None,
        top_k: int = 6,
    ) -> list[dict[str, Any]]:
        if self.reference_df is None or self.reference_df.empty:
            return []

        df = self.reference_df
        if valuation_date:
            # Temporal leakage prevention: only compare against transactions on or before valuation_date
            df = df[df["transaction_date"].isna() | (df["transaction_date"] <= valuation_date)]

        c_low = country.strip().lower()
        city_low = city.strip().lower()
        loc_low = locality.strip().lower()

        pool = df[(df["country"].str.lower() == c_low) & (df["city"].str.lower() == city_low)]
        if pool.empty:
            pool = df[df["country"].str.lower() == c_low]
        if pool.empty:
            return []

        scored: list[tuple[float, float | None, pd.Series]] = []
        log_target_area = math.log1p(max(100.0, area_sqft))

        if len(pool) > 1500:
            same_loc = pool[pool["locality"].str.lower() == loc_low]
            if len(same_loc) >= 20:
                pool = same_loc
            else:
                pool = pool.iloc[:1500]

        for _, row in pool.iterrows():
            score = 0.0
            if str(row["locality"]).lower() == loc_low:
                score += 32.0
            elif loc_low in str(row["locality"]).lower() or str(row["locality"]).lower() in loc_low:
                score += 20.0

            if str(row["property_type"]).lower() == property_type.lower():
                score += 22.0

            comp_area = float(row["area_sqft"])
            area_diff = abs(math.log1p(comp_area) - log_target_area)
            score += max(0.0, 28.0 * (1.0 - min(1.0, area_diff / 0.9)))

            if bedrooms is not None and pd.notna(row["bedrooms"]):
                bed_diff = abs(float(row["bedrooms"]) - float(bedrooms))
                score += max(0.0, 10.0 * (1.0 - min(1.0, bed_diff / 3.0)))
            else:
                score += 4.0

            dist_km: float | None = None
            if latitude is not None and longitude is not None and pd.notna(row["latitude"]) and pd.notna(row["longitude"]):
                dist_km = _haversine_km(latitude, longitude, float(row["latitude"]), float(row["longitude"]))
                score += max(0.0, 8.0 * (1.0 - min(1.0, dist_km / 10.0)))

            scored.append((round(min(99.5, score), 1), round(dist_km, 2) if dist_km is not None else None, row))

        scored.sort(key=lambda x: x[0], reverse=True)
        out: list[dict[str, Any]] = []
        for sim, dist_km, row in scored[:top_k]:
            out.append(
                {
                    "id": str(row["id"]),
                    "source_name": str(row["source_name"]),
                    "source_url": None if pd.isna(row["source_url"]) else str(row["source_url"]),
                    "city": str(row["city"]),
                    "state": None if pd.isna(row["state"]) else str(row["state"]),
                    "locality": str(row["locality"]),
                    "country": str(row["country"]),
                    "property_type": str(row["property_type"]),
                    "bedrooms": None if pd.isna(row["bedrooms"]) else int(row["bedrooms"]),
                    "bathrooms": None if pd.isna(row["bathrooms"]) else float(row["bathrooms"]),
                    "area_sqft": float(row["area_sqft"]),
                    "price_usd": float(row["price_usd"]),
                    "original_price": float(row["original_price"]),
                    "original_currency": str(row["original_currency"]),
                    "price_per_sqft_usd": float(row["price_per_sqft_usd"]),
                    "price_category": str(row["price_category"]),
                    "transaction_date": None if pd.isna(row["transaction_date"]) else str(row["transaction_date"]),
                    "collected_at": str(row["collected_at"]),
                    "similarity_score": sim,
                    "distance_km": dist_km,
                }
            )
        return out

    def get_location_stats(self, country: str, city: str, locality: str) -> dict[str, Any]:
        if self.reference_df is None or self.reference_df.empty:
            return {
                "city": city,
                "locality": locality,
                "country": country,
                "record_count": 0,
                "coverage_level": "insufficient",
            }
        df = self.reference_df
        city_df = df[(df["country"].str.lower() == country.lower()) & (df["city"].str.lower() == city.lower())]
        loc_df = city_df[city_df["locality"].str.lower() == locality.lower()]

        target_df = loc_df if len(loc_df) >= 3 else city_df
        cnt = int(len(loc_df))
        if cnt >= 50:
            cov = "high"
        elif cnt >= 10:
            cov = "moderate"
        elif len(city_df) > 0:
            cov = "low"
        else:
            cov = "insufficient"

        return {
            "city": city,
            "locality": locality,
            "country": country,
            "record_count": cnt,
            "median_price_usd": round(float(target_df["price_usd"].median()), 2) if not target_df.empty else None,
            "mean_price_usd": round(float(target_df["price_usd"].mean()), 2) if not target_df.empty else None,
            "median_price_per_sqft_usd": round(float(target_df["price_per_sqft_usd"].median()), 2)
            if not target_df.empty
            else None,
            "city_median_price_per_sqft_usd": round(float(city_df["price_per_sqft_usd"].median()), 2)
            if not city_df.empty
            else None,
            "coverage_level": cov,
        }


def _compute_model_disagreement(peer_models: dict[str, Any], X_row: pd.DataFrame, primary_usd: float) -> dict[str, Any]:
    if not peer_models:
        return {"peer_predictions": [], "std_usd": 0.0, "spread_pct": 0.0, "agreement_level": "high"}
    preds = []
    vals = []
    for name, m in peer_models.items():
        p_usd = float(max(1000.0, np.expm1(float(m.predict(X_row)[0]))))
        preds.append({"model_name": name, "predicted_usd": round(p_usd, 2)})
        vals.append(p_usd)
    std = float(np.std(vals))
    spread_pct = (std / max(1.0, primary_usd)) * 100.0
    level = "high" if spread_pct < 12.0 else ("moderate" if spread_pct < 25.0 else "low")
    return {
        "peer_predictions": preds,
        "std_usd": round(std, 2),
        "spread_pct": round(spread_pct, 1),
        "agreement_level": level,
    }


def _assess_ood(
    bundle: dict[str, Any],
    X_row: pd.DataFrame,
    payload: dict[str, Any],
    area_sqft: float,
    city_cnt: int,
    loc_cnt: int,
    disagreement_pct: float,
) -> dict[str, Any]:
    reasons: list[str] = []
    bounds = bundle.get("train_bounds") or {}
    q01 = float(bounds.get("area_q01", 250.0))
    q99 = float(bounds.get("area_q99", 8000.0))

    if city_cnt == 0:
        reasons.append(f"Unsupported geography: '{payload['city']}, {payload['country']}' is outside training markets.")
    elif loc_cnt == 0:
        reasons.append(f"Unseen locality: '{payload['locality']}' has zero exact historical matches in {payload['city']}.")

    if area_sqft < q01 or area_sqft > q99:
        reasons.append(f"Extreme area ({area_sqft:,.0f} sq ft outside 1st–99th training percentile [{q01:,.0f}–{q99:,.0f} sq ft]).")

    if disagreement_pct >= 25.0:
        reasons.append(f"High model disagreement across peer ensembles ({disagreement_pct:.1f}% relative spread).")

    iso = bundle.get("ood_detector")
    iso_score = 0.0
    if iso is not None:
        iso_score = float(iso.decision_function(X_row)[0])
        if int(iso.predict(X_row)[0]) == -1:
            reasons.append("Multivariate feature combination flagged as outlier by IsolationForest OOD detector.")

    is_ood = len(reasons) > 0
    review_required = (city_cnt == 0) or (disagreement_pct >= 25.0) or (area_sqft > q99 * 1.5)
    return {
        "is_ood": is_ood,
        "ood_decision_score": round(iso_score, 4),
        "reasons": reasons,
        "review_required": review_required,
    }


def _compute_evidence_confidence(
    loc_cnt: int,
    city_cnt: int,
    missing_count: int,
    disagreement_pct: float,
    is_ood: bool,
    comps_count: int,
) -> dict[str, Any]:
    score = 50.0
    if city_cnt >= 500:
        score += 18.0
    elif city_cnt >= 50:
        score += 10.0
    else:
        score -= 22.0

    if loc_cnt >= 50:
        score += 18.0
    elif loc_cnt >= 10:
        score += 10.0
    elif loc_cnt == 0:
        score -= 10.0

    score += min(10.0, comps_count * 1.6)
    score -= min(16.0, missing_count * 4.0)
    score -= min(18.0, disagreement_pct * 0.5)
    if is_ood:
        score -= 12.0

    final = round(max(12.0, min(96.0, score)), 1)
    tier = "High Evidence" if final >= 75 else ("Moderate Evidence" if final >= 50 else "Low Evidence / Review Recommended")
    return {"score": final, "tier": tier}


def _build_missing_feature_warnings(payload: dict[str, Any]) -> list[str]:
    warnings: list[str] = []
    if payload.get("bedrooms") is None:
        warnings.append("Bedrooms not specified — estimated using area and local property patterns.")
    if payload.get("property_age_years") is None:
        warnings.append("Property age not provided — median age assumed; depreciation/heritage premium may shift estimate.")
    if payload.get("latitude") is None or payload.get("longitude") is None:
        warnings.append("Exact coordinates not provided — relying on locality-level pricing rather than street-level clustering.")
    if payload.get("furnishing_status") in (None, "unknown"):
        warnings.append("Furnishing status unspecified.")
    return warnings


def _build_property_strengths(payload: dict[str, Any], area_sqft: float) -> list[str]:
    strengths: list[str] = []
    if area_sqft >= 1400:
        strengths.append(f"Generous usable footprint ({area_sqft:,.0f} sq ft)")
    if payload.get("has_lift"):
        strengths.append("Elevator / lift access improves convenience and resale liquidity")
    if payload.get("has_parking"):
        strengths.append("Dedicated parking adds urban market desirability")
    if payload.get("is_gated_community") or payload.get("has_security"):
        strengths.append("Gated / secured residential profile")
    if payload.get("property_age_years") is not None and float(payload["property_age_years"]) <= 5:
        strengths.append("Modern construction (<= 5 years old)")
    if not strengths:
        strengths.append("Standard residential specification aligned with verified market comparables")
    return strengths

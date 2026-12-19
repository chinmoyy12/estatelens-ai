from __future__ import annotations

from typing import Any


def build_model_card(eval_report: dict[str, Any]) -> dict[str, Any]:
    """Generate a live IAAO/NIST-aligned Model Card from evaluation_report.json."""
    tm = eval_report.get("test_metrics", {})
    return {
        "model_name": eval_report.get("active_model_name"),
        "model_version": eval_report.get("active_model_version"),
        "dataset_version": eval_report.get("dataset_version"),
        "trained_at": eval_report.get("trained_at"),
        "artifact_checksum_sha256": eval_report.get("artifact_checksum_sha256"),
        "governance_framework_reference": [
            "IAAO Standard on Automated Valuation Models (Methodological Reference)",
            "NIST AI Risk Management Framework (Transparency, Calibration & Human Oversight)",
            "RICS Responsible Use of AI in Surveying Practice (Interpretability Guidance)",
        ],
        "certification_disclaimer": "Methodological alignment only; not an officially certified regulatory appraisal system.",
        "intended_use": {
            "primary_purpose": "Automated residential property transaction-price estimation with conformal uncertainty bounds and SHAP explainability.",
            "intended_users": "Homebuyers, real-estate analysts, researchers, and portfolio managers.",
            "out_of_scope": [
                "Legally binding mortgage underwriting appraisals",
                "Commercial/industrial valuation",
                "Automated credit or housing eligibility decisions",
                "Geographies outside verified training coverage without OOD escalation",
            ],
        },
        "target_and_splits": {
            "target_variable": "Verified Transaction Price (USD normalized; strictly separated from asking/rental prices)",
            "splitting_strategy": "GroupShuffleSplit by property address/parcel group key (prevents building leakage)",
            "train_records": eval_report.get("train_size"),
            "validation_calibration_records": eval_report.get("validation_size"),
            "untouched_test_records": eval_report.get("test_size"),
        },
        "quantitative_performance": {
            "test_mae_usd": tm.get("mae_usd"),
            "test_rmse_usd": tm.get("rmse_usd"),
            "test_median_ae_usd": tm.get("median_ae_usd"),
            "test_r2": tm.get("r2"),
            "test_smape_pct": tm.get("smape_pct"),
            "conformal_nominal_coverage": round(1.0 - float(eval_report.get("conformal_alpha", 0.10)), 2),
            "conformal_empirical_coverage": eval_report.get("empirical_interval_coverage"),
            "mean_interval_width_usd": eval_report.get("mean_interval_width_usd"),
        },
        "fairness_and_protected_attributes": {
            "protected_attributes_excluded": True,
            "excluded_fields": ["race", "ethnicity", "religion", "gender", "age_of_applicant", "nationality", "income_source"],
            "segment_error_disparity_audit": eval_report.get("segment_performance", [])[:12],
        },
        "known_limitations": [
            "Interior renovation state, view/orientation, and private off-market concessions are unobserved unless entered.",
            "Multi-unit whole-building NYC sales drive higher tail RMSE in the New York segment compared with standardized Singapore HDB apartments.",
            "Out-of-distribution cities trigger widened uncertainty and human-review escalation flags.",
        ],
    }


def build_data_card(quality_report: dict[str, Any]) -> dict[str, Any]:
    """Generate a live Data Card documenting provenance, licensing, missingness, and bias."""
    return {
        "dataset_name": "EstateLens Multi-Region Verified Transaction Corpus",
        "total_raw_records": quality_report.get("total_imported_records"),
        "unique_records": quality_report.get("unique_property_records"),
        "validated_usable_records": quality_report.get("validated_records"),
        "rejected_records": quality_report.get("rejected_records"),
        "meets_5000_threshold": quality_report.get("meets_5000_threshold"),
        "temporal_coverage": {
            "earliest_transaction": quality_report.get("earliest_transaction_date"),
            "latest_transaction": quality_report.get("latest_transaction_date"),
            "collection_timestamp": quality_report.get("latest_collection_date"),
        },
        "sources": quality_report.get("sources_metadata", []),
        "validation_rules": [
            "Explicit area-unit enforcement (rejects unknown area units; never defaults unknown to sqft)",
            "Strict price bounds ($5,000 to $50,000,000 USD) and PPSF bounds ($15 to $12,000 USD/sqft)",
            "Composite content-fingerprint deduplication",
            "Residential property-type filtering (rejects purely commercial/industrial/office sales)",
        ],
        "rejection_breakdown": quality_report.get("rejection_reasons", []),
        "known_biases_and_missingness": [
            "NYC DOF Rolling Sales omits bedroom/bathroom counts; Singapore HDB omits bathroom counts and exact WGS-84 coordinates.",
            "Only France Geo-DVF provides parcel-level WGS-84 latitude/longitude in the public CSV.",
            "Geographic representation is concentrated in New York (USA), Singapore, and 4 French departments (75, 69, 33, 06).",
        ],
    }

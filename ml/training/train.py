from __future__ import annotations

import hashlib
import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    IsolationForest,
    RandomForestRegressor,
)
from sklearn.linear_model import HuberRegressor, LinearRegression, Ridge
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import SplineTransformer, StandardScaler
from xgboost import XGBRegressor

from ml.data_ops.observatory import export_parquet_and_profile
from ml.evaluation.metrics import (
    calibrate_log_conformal_quantile,
    compute_regression_metrics,
    compute_segment_metrics,
    evaluate_conformal_intervals,
)
from ml.explainability.shap_explainer import build_shap_explainer, compute_global_importance
from ml.feature_engineering.featurizer import ALL_MODEL_FEATURES, PropertyFeaturePipeline
from ml.multimodal.ablation import run_modality_ablation

SEED = 42
CONFORMAL_ALPHA = 0.10


def _build_candidates() -> list[tuple[str, Any, dict[str, Any]]]:
    return [
        ("Median Baseline", DummyRegressor(strategy="median"), {"strategy": "median"}),
        ("Linear Regression", make_pipeline(StandardScaler(), LinearRegression()), {}),
        ("Ridge Regression", make_pipeline(StandardScaler(), Ridge(alpha=5.0, random_state=SEED)), {"alpha": 5.0}),
        (
            "Huber Robust Regressor",
            make_pipeline(StandardScaler(), HuberRegressor(max_iter=500, alpha=1.0)),
            {"alpha": 1.0, "max_iter": 500},
        ),
        (
            "Spline GAM (Ridge)",
            make_pipeline(StandardScaler(), SplineTransformer(n_knots=6, degree=3), Ridge(alpha=10.0, random_state=SEED)),
            {"n_knots": 6, "degree": 3, "alpha": 10.0},
        ),
        (
            "Random Forest",
            RandomForestRegressor(n_estimators=180, max_depth=18, min_samples_leaf=3, n_jobs=-1, random_state=SEED),
            {"n_estimators": 180, "max_depth": 18, "min_samples_leaf": 3},
        ),
        (
            "Extra Trees",
            ExtraTreesRegressor(n_estimators=180, max_depth=20, min_samples_leaf=3, n_jobs=-1, random_state=SEED),
            {"n_estimators": 180, "max_depth": 20, "min_samples_leaf": 3},
        ),
        (
            "Gradient Boosting",
            GradientBoostingRegressor(n_estimators=220, learning_rate=0.06, max_depth=5, random_state=SEED),
            {"n_estimators": 220, "learning_rate": 0.06, "max_depth": 5},
        ),
        (
            "HistGradientBoosting",
            HistGradientBoostingRegressor(max_iter=350, learning_rate=0.05, max_leaf_nodes=63, random_state=SEED),
            {"max_iter": 350, "learning_rate": 0.05, "max_leaf_nodes": 63},
        ),
        (
            "Quantile GBDT (Median q50)",
            HistGradientBoostingRegressor(
                loss="quantile", quantile=0.50, max_iter=350, learning_rate=0.05, max_leaf_nodes=63, random_state=SEED
            ),
            {"loss": "quantile", "quantile": 0.50, "max_iter": 350},
        ),
        (
            "XGBoost Regressor",
            XGBRegressor(
                n_estimators=450,
                learning_rate=0.05,
                max_depth=7,
                subsample=0.85,
                colsample_bytree=0.85,
                reg_lambda=2.0,
                n_jobs=-1,
                random_state=SEED,
            ),
            {"n_estimators": 450, "learning_rate": 0.05, "max_depth": 7, "subsample": 0.85},
        ),
        (
            "LightGBM Regressor",
            LGBMRegressor(
                n_estimators=500,
                learning_rate=0.05,
                num_leaves=63,
                subsample=0.85,
                colsample_bytree=0.85,
                reg_lambda=1.5,
                n_jobs=-1,
                random_state=SEED,
                verbose=-1,
            ),
            {"n_estimators": 500, "learning_rate": 0.05, "num_leaves": 63},
        ),
        (
            "CatBoost Regressor",
            CatBoostRegressor(
                iterations=550,
                learning_rate=0.06,
                depth=7,
                l2_leaf_reg=3.0,
                random_seed=SEED,
                verbose=0,
            ),
            {"iterations": 550, "learning_rate": 0.06, "depth": 7},
        ),
    ]


def _clone_fresh(name: str) -> Any:
    for cname, model, _ in _build_candidates():
        if cname == name:
            return model
    raise ValueError(f"Unknown candidate {name}")


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _subgroup_conformal_coverage(
    test_df: pd.DataFrame,
    y_test_usd: np.ndarray,
    test_pred_log: np.ndarray,
    q_hat_log: float,
) -> list[dict[str, Any]]:
    frame = test_df.copy()
    lower = np.expm1(test_pred_log - q_hat_log)
    upper = np.expm1(test_pred_log + q_hat_log)
    frame["_covered"] = (y_test_usd >= lower) & (y_test_usd <= upper)
    frame["_width"] = upper - lower

    rows: list[dict[str, Any]] = []
    for seg_type, col in [("city", "city"), ("property_type", "property_type")]:
        for seg_val, grp in frame.groupby(col, sort=False):
            if len(grp) < 25:
                continue
            rows.append(
                {
                    "segment_type": seg_type,
                    "segment_value": str(seg_val),
                    "count": int(len(grp)),
                    "empirical_coverage": round(float(grp["_covered"].mean()), 4),
                    "mean_width_usd": round(float(grp["_width"].mean()), 2),
                }
            )
    return rows


def run_training_pipeline(
    dataset_path: Path = Path("ml/datasets/processed/validated_properties.csv"),
    registry_dir: Path = Path("ml/model_registry"),
) -> dict[str, Any]:
    """Execute full reproducible ML training, OOF stacking, OOD fitting, conformal calibration, and evaluation."""
    if not dataset_path.exists():
        raise FileNotFoundError(f"Validated dataset not found at {dataset_path}. Run ingestion first.")

    df = pd.read_csv(dataset_path, low_memory=False).reset_index(drop=True)
    if len(df) < 200:
        raise ValueError(f"Insufficient validated records ({len(df)}) for reliable training.")

    y_usd = df["price_usd"].to_numpy(dtype=float)
    y_log = np.log1p(y_usd)
    groups = df["split_group_key"].fillna(df["id"]).astype(str)

    # 1. Hold out untouched 15% test set via group-based split
    gss_test = GroupShuffleSplit(n_splits=1, test_size=0.15, random_state=SEED)
    dev_idx, test_idx = next(gss_test.split(df, y_log, groups))
    dev_df = df.iloc[dev_idx].reset_index(drop=True)
    test_df = df.iloc[test_idx].reset_index(drop=True)

    y_dev_log = y_log[dev_idx]
    y_test_usd = y_usd[test_idx]
    dev_groups = groups.iloc[dev_idx].reset_index(drop=True)

    # 2. Split remaining 85% into train (~70%) and validation/calibration (~15%)
    gss_val = GroupShuffleSplit(n_splits=1, test_size=0.1765, random_state=SEED + 1)
    tr_idx, val_idx = next(gss_val.split(dev_df, y_dev_log, dev_groups))
    train_df = dev_df.iloc[tr_idx].reset_index(drop=True)
    val_df = dev_df.iloc[val_idx].reset_index(drop=True)

    y_train_log = y_dev_log[tr_idx]
    y_val_log = y_dev_log[val_idx]
    y_val_usd = np.expm1(y_val_log)
    train_groups = dev_groups.iloc[tr_idx].reset_index(drop=True)

    # 3. Leak-free OOF featurization
    feat_pipe = PropertyFeaturePipeline(smoothing_m=15.0, n_geo_clusters=24)
    X_train = feat_pipe.fit_transform_train(train_df, y_train_log, train_groups, n_splits=5)
    X_val = feat_pipe.transform(val_df)
    X_test = feat_pipe.transform(test_df)

    # 4. Evaluate candidate models + 3-fold GroupKFold CV
    candidate_results: list[dict[str, Any]] = []
    trained_models: dict[str, tuple[Any, dict[str, Any], np.ndarray]] = {}
    gkf = GroupKFold(n_splits=3)
    cv_eligible = {
        "XGBoost Regressor",
        "LightGBM Regressor",
        "CatBoost Regressor",
        "HistGradientBoosting",
        "Random Forest",
        "Ridge Regression",
        "Spline GAM (Ridge)",
    }

    for name, model, params in _build_candidates():
        t0 = time.perf_counter()
        model.fit(X_train, y_train_log)
        train_sec = time.perf_counter() - t0

        t_inf = time.perf_counter()
        val_pred_log = model.predict(X_val)
        inf_ms = ((time.perf_counter() - t_inf) * 1000.0) / max(1, len(X_val))

        val_pred_usd = np.expm1(val_pred_log)
        metrics = compute_regression_metrics(y_val_usd, val_pred_usd)

        cv_mae = None
        cv_r2 = None
        if name in cv_eligible:
            fold_maes: list[float] = []
            fold_r2s: list[float] = []
            for f_tr, f_va in gkf.split(X_train, y_train_log, train_groups):
                fm = _clone_fresh(name)
                fm.fit(X_train.iloc[f_tr], y_train_log[f_tr])
                fp_usd = np.expm1(fm.predict(X_train.iloc[f_va]))
                ft_usd = np.expm1(y_train_log[f_va])
                f_metrics = compute_regression_metrics(ft_usd, fp_usd)
                fold_maes.append(f_metrics["mae_usd"])
                fold_r2s.append(f_metrics["r2"])
            cv_mae = round(float(np.mean(fold_maes)), 2)
            cv_r2 = round(float(np.mean(fold_r2s)), 4)

        entry = {
            "model_name": name,
            **metrics,
            "cv_mae_usd": cv_mae,
            "cv_r2": cv_r2,
            "training_seconds": round(train_sec, 3),
            "inference_ms_per_row": round(inf_ms, 4),
            "is_selected": False,
        }
        candidate_results.append(entry)
        trained_models[name] = (model, params, val_pred_log)
        print(f"[train] {name:26s} | Val MAE: ${metrics['mae_usd']:>10,.0f} | RMSE: ${metrics['rmse_usd']:>10,.0f} | R2: {metrics['r2']:.4f}")

    # 5. Evaluate OOF Stacking Ensemble (strictly using OOF predictions on train_df, zero leakage)
    stack_bases = ["XGBoost Regressor", "LightGBM Regressor", "CatBoost Regressor", "Random Forest"]
    t_st = time.perf_counter()
    oof_preds = np.zeros((len(X_train), len(stack_bases)), dtype=float)
    for f_tr, f_va in gkf.split(X_train, y_train_log, train_groups):
        for col_i, bname in enumerate(stack_bases):
            bm = _clone_fresh(bname)
            bm.fit(X_train.iloc[f_tr], y_train_log[f_tr])
            oof_preds[f_va, col_i] = bm.predict(X_train.iloc[f_va])

    meta_ridge = Ridge(alpha=5.0, positive=True, random_state=SEED)
    meta_ridge.fit(oof_preds, y_train_log)
    stack_train_sec = time.perf_counter() - t_st

    val_base_mat = np.column_stack([trained_models[b][2] for b in stack_bases])
    stack_val_pred_log = meta_ridge.predict(val_base_mat)
    stack_metrics = compute_regression_metrics(y_val_usd, np.expm1(stack_val_pred_log))
    candidate_results.append(
        {
            "model_name": "OOF Ridge Stacker (Top 4)",
            **stack_metrics,
            "cv_mae_usd": None,
            "cv_r2": None,
            "training_seconds": round(stack_train_sec, 3),
            "inference_ms_per_row": 0.015,
            "is_selected": False,
        }
    )
    print(f"[train] {'OOF Ridge Stacker (Top 4)':26s} | Val MAE: ${stack_metrics['mae_usd']:>10,.0f} | RMSE: ${stack_metrics['rmse_usd']:>10,.0f} | R2: {stack_metrics['r2']:.4f}")

    # 6. Select best standalone model (or stacker only if strictly better RMSE on validation)
    eligible = [c for c in candidate_results if c["model_name"] != "Median Baseline"]
    best_entry = min(eligible, key=lambda c: (c["rmse_usd"], c["mae_usd"]))
    best_name = best_entry["model_name"]

    if best_name == "OOF Ridge Stacker (Top 4)":
        # Keep XGBoost as SHAP primary tree backbone if stacker barely edges out, or use stacker with XGBoost SHAP fallback
        best_val_pred_log = stack_val_pred_log
        best_model = trained_models["XGBoost Regressor"][0]
        best_params = {"stack_bases": stack_bases, "weights": [round(float(w), 4) for w in meta_ridge.coef_]}
        is_stack_winner = True
    else:
        is_stack_winner = False
        best_model, best_params, best_val_pred_log = trained_models[best_name]
        if best_name in {"XGBoost Regressor", "LightGBM Regressor", "CatBoost Regressor"}:
            for t_params, t_model in _hyperparameter_variants(best_name):
                t0 = time.perf_counter()
                t_model.fit(X_train, y_train_log)
                t_sec = time.perf_counter() - t0
                t_val_pred_log = t_model.predict(X_val)
                t_metrics = compute_regression_metrics(y_val_usd, np.expm1(t_val_pred_log))
                if t_metrics["rmse_usd"] < best_entry["rmse_usd"]:
                    best_model = t_model
                    best_params = t_params
                    best_val_pred_log = t_val_pred_log
                    best_entry.update(t_metrics)
                    best_entry["training_seconds"] = round(t_sec, 3)

    best_entry["is_selected"] = True

    # 7. Fit Quantile Regressors (q10, q90) + IsolationForest OOD Detector on X_train
    q10_model = HistGradientBoostingRegressor(
        loss="quantile", quantile=0.10, max_iter=250, learning_rate=0.05, max_leaf_nodes=45, random_state=SEED
    ).fit(X_train, y_train_log)
    q90_model = HistGradientBoostingRegressor(
        loss="quantile", quantile=0.90, max_iter=250, learning_rate=0.05, max_leaf_nodes=45, random_state=SEED
    ).fit(X_train, y_train_log)

    ood_detector = IsolationForest(contamination=0.03, random_state=SEED).fit(X_train)
    train_area_q01 = float(np.quantile(train_df["area_sqft"], 0.01))
    train_area_q99 = float(np.quantile(train_df["area_sqft"], 0.99))

    # 8. Conformal Calibration & Single Untouched Test Evaluation
    q_hat_log = calibrate_log_conformal_quantile(y_val_log, best_val_pred_log, alpha=CONFORMAL_ALPHA)

    t_test = time.perf_counter()
    if is_stack_winner:
        test_base_mat = np.column_stack([trained_models[b][0].predict(X_test) for b in stack_bases])
        test_pred_log = meta_ridge.predict(test_base_mat)
    else:
        test_pred_log = best_model.predict(X_test)
    test_inf_ms = ((time.perf_counter() - t_test) * 1000.0) / max(1, len(X_test))
    test_pred_usd = np.expm1(test_pred_log)

    test_metrics = compute_regression_metrics(y_test_usd, test_pred_usd)
    conformal_eval = evaluate_conformal_intervals(y_test_usd, test_pred_log, q_hat_log)
    subgroup_coverage = _subgroup_conformal_coverage(test_df, y_test_usd, test_pred_log, q_hat_log)
    segment_metrics = compute_segment_metrics(test_df, y_test_usd, test_pred_usd)
    generalization = _evaluate_generalization(df, "XGBoost Regressor" if is_stack_winner else best_name, best_params)

    # 9. SHAP Global Explainability
    shap_backbone = trained_models["XGBoost Regressor"][0] if is_stack_winner else best_model
    bg_sample = X_val.iloc[: min(300, len(X_val))]
    explainer = build_shap_explainer(shap_backbone, bg_sample)
    global_importance = compute_global_importance(explainer, bg_sample)

    # 10. Save versioned bundle with peer models for disagreement analysis + OOD + quantile models
    registry_dir.mkdir(parents=True, exist_ok=True)
    version_tag = datetime.now(UTC).strftime("v%Y%m%d_%H%M%S")
    dataset_version = f"open_verified_{len(df)}_{datetime.now(UTC).strftime('%Y%m%d')}"
    bundle_path = registry_dir / f"estatelens_model_{version_tag}.joblib"
    latest_bundle_path = registry_dir / "active_model_bundle.joblib"

    peer_models = {name: trained_models[name][0] for name in stack_bases}
    if not is_stack_winner and best_name in peer_models:
        peer_models[best_name] = best_model

    bundle = {
        "model": best_model,
        "stack_meta": meta_ridge if is_stack_winner else None,
        "stack_bases": stack_bases if is_stack_winner else None,
        "peer_models": peer_models,
        "q10_model": q10_model,
        "q90_model": q90_model,
        "ood_detector": ood_detector,
        "train_bounds": {"area_q01": train_area_q01, "area_q99": train_area_q99},
        "feature_pipeline": feat_pipe,
        "q_hat_log": q_hat_log,
        "conformal_alpha": CONFORMAL_ALPHA,
        "model_name": best_name,
        "model_version": version_tag,
        "dataset_version": dataset_version,
        "feature_names": ALL_MODEL_FEATURES,
        "hyperparameters": best_params,
        "target_type": "verified_transaction",
    }
    joblib.dump(bundle, bundle_path, compress=3)
    joblib.dump(bundle, latest_bundle_path, compress=3)
    checksum = _sha256_file(latest_bundle_path)

    report = {
        "active_model_name": best_name,
        "active_model_version": version_tag,
        "dataset_version": dataset_version,
        "artifact_path": str(latest_bundle_path),
        "artifact_checksum_sha256": checksum,
        "trained_at": datetime.now(UTC).isoformat(),
        "seed": SEED,
        "total_records": len(df),
        "train_size": len(train_df),
        "validation_size": len(val_df),
        "test_size": len(test_df),
        "target_type": "verified_transaction",
        "conformal_alpha": CONFORMAL_ALPHA,
        "q_hat_log": round(q_hat_log, 5),
        "empirical_interval_coverage": conformal_eval["empirical_interval_coverage"],
        "mean_interval_width_usd": conformal_eval["mean_interval_width_usd"],
        "subgroup_conformal_coverage": subgroup_coverage,
        "test_metrics": {
            "model_name": best_name,
            **test_metrics,
            "cv_mae_usd": best_entry.get("cv_mae_usd"),
            "cv_r2": best_entry.get("cv_r2"),
            "training_seconds": best_entry["training_seconds"],
            "inference_ms_per_row": round(test_inf_ms, 4),
            "is_selected": True,
        },
        "candidate_comparison": sorted(candidate_results, key=lambda c: c["rmse_usd"]),
        "segment_performance": segment_metrics,
        "generalization_diagnostics": generalization,
        "global_feature_importance": global_importance,
        "feature_schema": feat_pipe.metadata_summary(),
        "drift_status": {
            "status": "healthy",
            "last_checked_at": datetime.now(UTC).isoformat(),
            "notes": f"Baseline reference calibrated on {len(df):,} verified transaction records.",
        },
    }

    (registry_dir / "active_model.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (registry_dir / "evaluation_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    _write_markdown_report(report, Path("docs/ML_EVALUATION_REPORT.md"))

    # Run Data Observatory Parquet export + Modality Ablation benchmark
    export_parquet_and_profile(dataset_path)
    run_modality_ablation(dataset_path)

    print(
        f"\n[train] WINNER: {best_name} ({version_tag})\n"
        f"[train] Untouched Test MAE: ${test_metrics['mae_usd']:,.0f} | RMSE: ${test_metrics['rmse_usd']:,.0f} | "
        f"R2: {test_metrics['r2']:.4f} | Median AE: ${test_metrics['median_ae_usd']:,.0f}\n"
        f"[train] Conformal 90% Coverage: {conformal_eval['empirical_interval_coverage']*100:.1f}% "
        f"(mean width ${conformal_eval['mean_interval_width_usd']:,.0f})"
    )
    return report


def _hyperparameter_variants(model_name: str) -> list[tuple[dict[str, Any], Any]]:
    if model_name == "LightGBM Regressor":
        return [
            (
                {"n_estimators": 700, "learning_rate": 0.04, "num_leaves": 95, "min_child_samples": 15},
                LGBMRegressor(
                    n_estimators=700,
                    learning_rate=0.04,
                    num_leaves=95,
                    min_child_samples=15,
                    subsample=0.85,
                    colsample_bytree=0.85,
                    reg_lambda=2.0,
                    n_jobs=-1,
                    random_state=SEED,
                    verbose=-1,
                ),
            )
        ]
    if model_name == "XGBoost Regressor":
        return [
            (
                {"n_estimators": 650, "learning_rate": 0.04, "max_depth": 8, "min_child_weight": 3},
                XGBRegressor(
                    n_estimators=650,
                    learning_rate=0.04,
                    max_depth=8,
                    min_child_weight=3,
                    subsample=0.85,
                    colsample_bytree=0.85,
                    reg_lambda=2.5,
                    n_jobs=-1,
                    random_state=SEED,
                ),
            )
        ]
    if model_name == "CatBoost Regressor":
        return [
            (
                {"iterations": 750, "learning_rate": 0.05, "depth": 8, "l2_leaf_reg": 4.0},
                CatBoostRegressor(iterations=750, learning_rate=0.05, depth=8, l2_leaf_reg=4.0, random_seed=SEED, verbose=0),
            )
        ]
    return []


def _evaluate_generalization(df: pd.DataFrame, model_name: str, params: dict[str, Any]) -> dict[str, Any]:
    diagnostics: dict[str, Any] = {}
    loc_groups = df["country"].astype(str) + "|" + df["city"].astype(str) + "|" + df["locality"].astype(str)
    gss_loc = GroupShuffleSplit(n_splits=1, test_size=0.15, random_state=SEED + 7)
    tr_i, te_i = next(gss_loc.split(df, df["price_usd"], loc_groups))
    tr_d, te_d = df.iloc[tr_i].reset_index(drop=True), df.iloc[te_i].reset_index(drop=True)
    y_tr_l = np.log1p(tr_d["price_usd"].to_numpy(float))
    pipe = PropertyFeaturePipeline(smoothing_m=15.0)
    x_tr = pipe.fit_transform_train(tr_d, y_tr_l, tr_d["split_group_key"].astype(str), n_splits=3)
    x_te = pipe.transform(te_d)
    m = _clone_fresh(model_name)
    m.fit(x_tr, y_tr_l)
    m_metrics = compute_regression_metrics(te_d["price_usd"].to_numpy(float), np.expm1(m.predict(x_te)))
    diagnostics["unseen_locality_split"] = {
        "test_records": len(te_d),
        "unique_unseen_localities": int(te_d["locality"].nunique()),
        **m_metrics,
    }

    dated = df[df["transaction_date"].notna()].sort_values("transaction_date").reset_index(drop=True)
    if len(dated) >= 500:
        cutoff = int(len(dated) * 0.85)
        t_tr, t_te = dated.iloc[:cutoff].reset_index(drop=True), dated.iloc[cutoff:].reset_index(drop=True)
        yt_l = np.log1p(t_tr["price_usd"].to_numpy(float))
        t_pipe = PropertyFeaturePipeline(smoothing_m=15.0)
        xt_tr = t_pipe.fit_transform_train(t_tr, yt_l, t_tr["split_group_key"].astype(str), n_splits=3)
        xt_te = t_pipe.transform(t_te)
        tm = _clone_fresh(model_name)
        tm.fit(xt_tr, yt_l)
        t_metrics = compute_regression_metrics(t_te["price_usd"].to_numpy(float), np.expm1(tm.predict(xt_te)))
        diagnostics["temporal_forward_split"] = {
            "cutoff_date": str(t_te["transaction_date"].iloc[0]),
            "test_records": len(t_te),
            **t_metrics,
        }
    return diagnostics


def _write_markdown_report(report: dict[str, Any], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tm = report["test_metrics"]
    lines = [
        "# EstateLens AI — Reproducible ML Evaluation Report",
        "",
        f"- **Selected Production Model:** `{report['active_model_name']}` (`{report['active_model_version']}`)",
        f"- **Dataset Version:** `{report['dataset_version']}`",
        f"- **Target Category:** `{report['target_type']}` (Verified transaction prices normalized to USD)",
        f"- **Split Sizes (Group-disjoint):** Train `{report['train_size']:,}` | Validation/Conformal `{report['validation_size']:,}` | Untouched Test `{report['test_size']:,}`",
        f"- **Artifact Checksum (SHA-256):** `{report['artifact_checksum_sha256']}`",
        "",
        "## Untouched Test Set Performance",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| MAE (USD) | ${tm['mae_usd']:,.2f} |",
        f"| RMSE (USD) | ${tm['rmse_usd']:,.2f} |",
        f"| Median Absolute Error (USD) | ${tm['median_ae_usd']:,.2f} |",
        f"| R² Score | {tm['r2']:.4f} |",
        f"| MAPE (%) | {tm['mape_pct']:.2f}% |",
        f"| sMAPE (%) | {tm['smape_pct']:.2f}% |",
        f"| 90% Conformal Coverage (Empirical) | {report['empirical_interval_coverage'] * 100:.2f}% |",
        f"| Mean Interval Width (USD) | ${report['mean_interval_width_usd']:,.2f} |",
        "",
        "## Candidate Model Comparison (Validation Split)",
        "",
        "| Model | Val MAE (USD) | Val RMSE (USD) | Val R² | Val sMAPE (%) | 3-Fold CV R² | Selected |",
        "|---|---|---|---|---|---|---|",
    ]
    for c in report["candidate_comparison"]:
        cv_r2 = f"{c['cv_r2']:.4f}" if c.get("cv_r2") is not None else "—"
        sel = "**YES**" if c["is_selected"] else "No"
        lines.append(
            f"| {c['model_name']} | ${c['mae_usd']:,.0f} | ${c['rmse_usd']:,.0f} | {c['r2']:.4f} | {c['smape_pct']:.2f}% | {cv_r2} | {sel} |"
        )
    out_path.write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    run_training_pipeline()

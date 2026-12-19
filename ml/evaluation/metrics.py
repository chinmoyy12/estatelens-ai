from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import (
    mean_absolute_error,
    median_absolute_error,
    r2_score,
    root_mean_squared_error,
)


def compute_regression_metrics(y_true_usd: np.ndarray, y_pred_usd: np.ndarray) -> dict[str, float]:
    """Compute honest monetary and relative regression metrics on USD prices."""
    y_true = np.asarray(y_true_usd, dtype=float)
    y_pred = np.clip(np.asarray(y_pred_usd, dtype=float), 1.0, None)

    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(root_mean_squared_error(y_true, y_pred))
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) > 1 else 0.0
    med_ae = float(median_absolute_error(y_true, y_pred))
    mape = float(np.mean(np.abs(y_true - y_pred) / np.clip(y_true, 1.0, None)) * 100.0)
    smape = float(
        np.mean(2.0 * np.abs(y_true - y_pred) / np.clip(np.abs(y_true) + np.abs(y_pred), 1.0, None)) * 100.0
    )

    return {
        "mae_usd": round(mae, 2),
        "rmse_usd": round(rmse, 2),
        "r2": round(r2, 4),
        "median_ae_usd": round(med_ae, 2),
        "mape_pct": round(mape, 2),
        "smape_pct": round(smape, 2),
    }


def compute_segment_metrics(
    df: pd.DataFrame,
    y_true_usd: np.ndarray,
    y_pred_usd: np.ndarray,
) -> list[dict[str, Any]]:
    """Evaluate model error across property types, cities, and price ranges."""
    frame = df.copy()
    frame["_y_true"] = y_true_usd
    frame["_y_pred"] = y_pred_usd
    frame["_price_tier"] = pd.cut(
        frame["_y_true"],
        bins=[0, 350_000, 750_000, 1_500_000, float("inf")],
        labels=["Under $350K", "$350K–$750K", "$750K–$1.5M", "Over $1.5M"],
    ).astype(str)

    results: list[dict[str, Any]] = []
    for seg_type, col in [("property_type", "property_type"), ("city", "city"), ("price_range", "_price_tier")]:
        for seg_val, grp in frame.groupby(col, sort=False):
            if len(grp) < 10:
                continue
            m = compute_regression_metrics(grp["_y_true"].to_numpy(), grp["_y_pred"].to_numpy())
            results.append(
                {
                    "segment_type": seg_type,
                    "segment_value": str(seg_val),
                    "count": int(len(grp)),
                    "mae_usd": m["mae_usd"],
                    "rmse_usd": m["rmse_usd"],
                    "r2": m["r2"],
                }
            )
    return results


def calibrate_log_conformal_quantile(
    y_cal_log: np.ndarray,
    y_cal_pred_log: np.ndarray,
    alpha: float = 0.10,
) -> float:
    """
    Split conformal calibration in log-price space:
    nonconformity score = |y_cal_log - y_cal_pred_log|.
    Returns finite-sample quantile q_hat guaranteeing >= (1 - alpha) marginal coverage under exchangeability.
    """
    residuals = np.abs(y_cal_log - y_cal_pred_log)
    n = len(residuals)
    q_level = min(1.0, ((n + 1) * (1.0 - alpha)) / max(1, n))
    return float(np.quantile(residuals, q_level, method="higher"))


def evaluate_conformal_intervals(
    y_true_usd: np.ndarray,
    y_pred_log: np.ndarray,
    q_hat_log: float,
) -> dict[str, float]:
    """Measure empirical coverage and mean interval width on held-out data."""
    lower = np.expm1(y_pred_log - q_hat_log)
    upper = np.expm1(y_pred_log + q_hat_log)
    covered = (y_true_usd >= lower) & (y_true_usd <= upper)
    return {
        "empirical_interval_coverage": round(float(np.mean(covered)), 4),
        "mean_interval_width_usd": round(float(np.mean(upper - lower)), 2),
    }

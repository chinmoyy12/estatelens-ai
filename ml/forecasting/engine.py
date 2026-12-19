from __future__ import annotations

import logging
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.statespace.sarimax import SARIMAX

logger = logging.getLogger("estatelens.forecasting")


def forecast_city_market(
    df: pd.DataFrame,
    city: str | None = None,
    horizon_months: int = 6,
) -> dict[str, Any]:
    """
    Backtest Naive, Holt-Winters Exponential Smoothing, and ARIMA/SARIMAX models
    via rolling-origin evaluation on verified monthly median transaction prices.
    """
    sub = df[df["transaction_date"].notna()].copy()
    if city:
        sub = sub[sub["city"].str.lower() == city.strip().lower()]
    if sub.empty:
        return {"status": "insufficient_data", "message": "No timestamped records for selected market."}

    sub["period"] = sub["transaction_date"].astype(str).str.slice(0, 7)
    monthly = (
        sub.groupby("period")
        .agg(median_ppsf=("price_per_sqft_usd", "median"), cnt=("id", "count"))
        .reset_index()
        .sort_values("period")
    )
    monthly = monthly[monthly["cnt"] >= 5].reset_index(drop=True)

    if len(monthly) < 12:
        return {
            "status": "insufficient_history",
            "city": city or "All Markets",
            "observed_months": int(len(monthly)),
            "message": f"Only {len(monthly)} qualifying months (>=5 tx/month). At least 12 months required for backtested forecasting.",
            "history": monthly.to_dict(orient="records"),
        }

    series = monthly["median_ppsf"].to_numpy(dtype=float)
    periods = monthly["period"].tolist()

    # Rolling-origin backtest over last 3 months
    test_k = min(3, max(1, len(series) // 4))
    train_s = series[:-test_k]
    test_s = series[-test_k:]

    def _smape(y_t: np.ndarray, y_p: np.ndarray) -> float:
        return float(np.mean(2.0 * np.abs(y_t - y_p) / np.clip(np.abs(y_t) + np.abs(y_p), 1.0, None)) * 100.0)

    def _mae(y_t: np.ndarray, y_p: np.ndarray) -> float:
        return float(np.mean(np.abs(y_t - y_p)))

    backtests: list[dict[str, Any]] = []

    # 1. Naive last-value baseline
    naive_pred = np.full(test_k, train_s[-1])
    backtests.append({"model": "Naive Last Value", "mae_ppsf": round(_mae(test_s, naive_pred), 2), "smape_pct": round(_smape(test_s, naive_pred), 2)})

    # 2. Holt-Winters Damped Trend
    hw_pred = naive_pred
    try:
        hw = ExponentialSmoothing(train_s, trend="add", damped_trend=True, initialization_method="estimated").fit()
        hw_pred = hw.forecast(test_k)
        backtests.append({"model": "Exponential Smoothing (Damped)", "mae_ppsf": round(_mae(test_s, hw_pred), 2), "smape_pct": round(_smape(test_s, hw_pred), 2)})
    except Exception as exc:
        logger.debug("Holt-Winters backtest skipped: %s", exc)

    # 3. ARIMA(1,1,1)
    try:
        ar = SARIMAX(train_s, order=(1, 1, 1), enforce_stationarity=False, enforce_invertibility=False).fit(disp=False)
        ar_pred = ar.forecast(test_k)
        backtests.append({"model": "ARIMA (1,1,1)", "mae_ppsf": round(_mae(test_s, ar_pred), 2), "smape_pct": round(_smape(test_s, ar_pred), 2)})
    except Exception as exc:
        logger.debug("ARIMA backtest skipped: %s", exc)

    best_bt = min(backtests, key=lambda b: b["mae_ppsf"])

    # Fit winning model on full series for forward forecast
    forecast_vals = np.full(horizon_months, series[-1])
    stderr = float(np.std(np.diff(series))) if len(series) > 2 else float(series[-1] * 0.05)
    try:
        if "ARIMA" in best_bt["model"]:
            full_fit = SARIMAX(series, order=(1, 1, 1), enforce_stationarity=False, enforce_invertibility=False).fit(disp=False)
            fc = full_fit.get_forecast(steps=horizon_months)
            forecast_vals = fc.predicted_mean
            ci = fc.conf_int(alpha=0.20)
            lower_vals = ci[:, 0]
            upper_vals = ci[:, 1]
        elif "Smoothing" in best_bt["model"]:
            full_hw = ExponentialSmoothing(series, trend="add", damped_trend=True, initialization_method="estimated").fit()
            forecast_vals = full_hw.forecast(horizon_months)
            lower_vals = forecast_vals - 1.28 * stderr * np.sqrt(np.arange(1, horizon_months + 1))
            upper_vals = forecast_vals + 1.28 * stderr * np.sqrt(np.arange(1, horizon_months + 1))
        else:
            lower_vals = forecast_vals - 1.28 * stderr * np.sqrt(np.arange(1, horizon_months + 1))
            upper_vals = forecast_vals + 1.28 * stderr * np.sqrt(np.arange(1, horizon_months + 1))
    except Exception:
        lower_vals = forecast_vals * 0.9
        upper_vals = forecast_vals * 1.1

    last_dt = pd.to_datetime(periods[-1] + "-01")
    fc_points = []
    for i in range(horizon_months):
        next_p = (last_dt + pd.DateOffset(months=i + 1)).strftime("%Y-%m")
        fc_points.append(
            {
                "period": next_p,
                "forecast_ppsf_usd": round(float(max(10.0, forecast_vals[i])), 2),
                "lower_80_ppsf_usd": round(float(max(10.0, lower_vals[i])), 2),
                "upper_80_ppsf_usd": round(float(max(10.0, upper_vals[i])), 2),
            }
        )

    return {
        "status": "ready",
        "city": city or "All Markets",
        "observed_months": int(len(monthly)),
        "selected_model": best_bt["model"],
        "backtest_comparison": backtests,
        "history": [
            {"period": r["period"], "median_ppsf_usd": round(float(r["median_ppsf"]), 2), "record_count": int(r["cnt"])}
            for r in monthly.to_dict(orient="records")
        ],
        "forecast": fc_points,
        "disclaimer": "Statistical projection from historical verified transactions; macro shocks and interest rate shifts can invalidate historical trends.",
    }


def detect_market_anomalies(df: pd.DataFrame, city: str | None = None, limit: int = 30) -> dict[str, Any]:
    """
    Detect statistical pricing & specification anomalies using segment MAD robust Z-scores + IsolationForest.
    Flags anomalies transparently without alleging fraud.
    """
    sub = df.copy()
    if city:
        sub = sub[sub["city"].str.lower() == city.strip().lower()]
    if len(sub) < 30:
        return {"status": "insufficient_records", "anomalies": []}

    # Segment-level Robust Z-Score (Median Absolute Deviation) on price/sqft
    med = sub.groupby(["city", "property_type"])["price_per_sqft_usd"].transform("median")
    mad = sub.groupby(["city", "property_type"])["price_per_sqft_usd"].transform(
        lambda x: float(np.median(np.abs(x - np.median(x)))) or 1.0
    )
    robust_z = 0.6745 * (sub["price_per_sqft_usd"] - med) / mad
    sub["robust_z"] = robust_z

    # Multivariate IsolationForest on (log_area, log_price, ppsf)
    X_iso = np.column_stack(
        [
            np.log1p(sub["area_sqft"].to_numpy(float)),
            np.log1p(sub["price_usd"].to_numpy(float)),
            sub["price_per_sqft_usd"].to_numpy(float),
        ]
    )
    iso = IsolationForest(contamination=0.02, random_state=42)
    iso_pred = iso.fit_predict(X_iso)
    sub["iso_flag"] = iso_pred == -1

    flagged = sub[(sub["robust_z"].abs() >= 3.5) | sub["iso_flag"]].copy()
    flagged["abs_z"] = flagged["robust_z"].abs()
    flagged = flagged.sort_values("abs_z", ascending=False).head(limit)

    anomalies = []
    for _, r in flagged.iterrows():
        reasons = []
        if r["robust_z"] >= 3.5:
            reasons.append(f"Price/sq ft (${r['price_per_sqft_usd']:,.0f}) is +{r['robust_z']:.1f} MAD above {r['city']} {r['property_type']} median")
        elif r["robust_z"] <= -3.5:
            reasons.append(f"Price/sq ft (${r['price_per_sqft_usd']:,.0f}) is {r['robust_z']:.1f} MAD below {r['city']} {r['property_type']} median")
        if r["iso_flag"]:
            reasons.append("Multivariate area-price outlier detected by IsolationForest")

        anomalies.append(
            {
                "id": str(r["id"]),
                "city": str(r["city"]),
                "locality": str(r["locality"]),
                "property_type": str(r["property_type"]),
                "area_sqft": float(r["area_sqft"]),
                "price_usd": float(r["price_usd"]),
                "price_per_sqft_usd": float(r["price_per_sqft_usd"]),
                "robust_z_score": round(float(r["robust_z"]), 2),
                "source_name": str(r["source_name"]),
                "transaction_date": None if pd.isna(r["transaction_date"]) else str(r["transaction_date"]),
                "reasons": reasons,
            }
        )

    return {
        "status": "ready",
        "scanned_records": int(len(sub)),
        "flagged_count": len(anomalies),
        "note": "Statistical outliers may reflect luxury penthouses, multi-unit building transfers, distress sales, or data-entry errors — not automatically fraud.",
        "anomalies": anomalies,
    }

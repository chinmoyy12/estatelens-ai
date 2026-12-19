# EstateLens AI — Reproducible ML Evaluation Report

- **Selected Production Model:** `XGBoost Regressor` (`v20261218_040154`)
- **Dataset Version:** `open_verified_23189_20261218`
- **Target Category:** `verified_transaction` (Verified transaction prices normalized to USD)
- **Split Sizes (Group-disjoint):** Train `16,288` | Validation/Conformal `3,491` | Untouched Test `3,410`
- **Artifact Checksum (SHA-256):** `1a60e459601ddd8171b14d3256c2a2fe79079d1e64877a86256bd395cbacdf34`

## Untouched Test Set Performance

| Metric | Value |
|---|---|
| MAE (USD) | $200,880.67 |
| RMSE (USD) | $959,396.11 |
| Median Absolute Error (USD) | $51,190.34 |
| R² Score | 0.5349 |
| MAPE (%) | 34.43% |
| sMAPE (%) | 20.85% |
| 90% Conformal Coverage (Empirical) | 89.56% |
| Mean Interval Width (USD) | $716,050.44 |

## Candidate Model Comparison (Validation Split)

| Model | Val MAE (USD) | Val RMSE (USD) | Val R² | Val sMAPE (%) | 3-Fold CV R² | Selected |
|---|---|---|---|---|---|---|
| XGBoost Regressor | $202,570 | $904,272 | 0.7110 | 20.16% | 0.6126 | **YES** |
| Random Forest | $210,940 | $969,205 | 0.6680 | 20.41% | 0.6770 | No |
| Gradient Boosting | $215,263 | $976,941 | 0.6627 | 20.79% | — | No |
| Extra Trees | $212,315 | $1,038,493 | 0.6189 | 20.42% | — | No |
| OOF Ridge Stacker (Top 4) | $212,508 | $1,044,318 | 0.6146 | 20.09% | — | No |
| LightGBM Regressor | $220,009 | $1,048,274 | 0.6117 | 20.60% | 0.6030 | No |
| HistGradientBoosting | $213,721 | $1,090,486 | 0.5798 | 20.44% | 0.5639 | No |
| CatBoost Regressor | $217,792 | $1,124,577 | 0.5531 | 20.53% | 0.5887 | No |
| Quantile GBDT (Median q50) | $215,747 | $1,225,512 | 0.4693 | 19.75% | — | No |
| Ridge Regression | $244,829 | $1,267,654 | 0.4321 | 24.43% | 0.4516 | No |
| Linear Regression | $244,745 | $1,267,691 | 0.4321 | 24.43% | — | No |
| Huber Robust Regressor | $246,173 | $1,282,589 | 0.4187 | 24.07% | — | No |
| Spline GAM (Ridge) | $238,392 | $1,317,746 | 0.3864 | 22.87% | 0.4077 | No |
| Median Baseline | $478,337 | $1,705,393 | -0.0278 | 56.14% | — | No |
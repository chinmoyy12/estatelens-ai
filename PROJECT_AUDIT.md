# EstateLens AI — Phase 1 Audit & Next-Gen Expansion Matrix

## 1. Existing Baseline Audit (Verified Operational)
- **Monorepo:** `pnpm` workspace (`apps/web`, `apps/extension`, `packages/shared-types`, `packages/api-client`, `packages/validation`) + Python `.venv` (`apps/api`, `ml/`, `tests/`).
- **Database:** SQLAlchemy 2.0 + Alembic (`e5fe0c29d683_initial_estatelens_schema.py`) running on SQLite locally (PostgreSQL + PostGIS configured in `docker-compose.yml`).
- **Dataset:** 23,189 validated, deduplicated government transaction records (`NYC DOF Rolling Sales`: 6,870; `Singapore HDB Resale`: 7,478; `France Geo-DVF`: 8,841).
- **ML Core:** 11 evaluated models, `XGBoost Regressor` (`v20261218_033032`), Split Conformal 90% intervals (`89.56%` test coverage), SHAP TreeExplainer, comparable discovery.
- **UI & Extension:** 10-page React 19 PWA (`http://127.0.0.1:5173`) + WXT cross-browser extension (`chrome-mv3`, `edge-mv3`, `firefox-mv2`).

## 2. Expansion Feasibility & Priority Matrix

| Module | Capability | Priority | Implementation Strategy | External Dependencies |
|---|---|---|---|---|
| 1 | Multimodal AI & Computer Vision | P1 | Real signal-based CV quality/condition engine (Pillow/SciPy: blur, exposure, dHash, ELA, foliage/sky/texture) + Multimodal ablation benchmark (Tabular vs +Geo vs +Text) | None (100% local) |
| 2 | Geospatial Digital Twin | P0 | MapLibre GL JS + OSM tiles + live Overpass API POIs (cached) + spatial density/PPSF grid heatmaps + spatial CV evaluation | OpenStreetMap / Overpass API (graceful fallback) |
| 3 | Climate & Environmental Intelligence | P0 | Live Open-Meteo Forecast, Air Quality (AQI/PM2.5) & River Flood API adapters with transparent source/horizon/uncertainty | Open-Meteo Public API (graceful fallback) |
| 4 | Advanced Valuation (GAM/Quantile/Ensemble/Disagreement) | P0 | Add Spline-GAM, Quantile GBDT (`q10/q50/q90`), OOF Ridge Stacker, Multi-Model Disagreement & Temporal Valuation Date backtesting | None (100% local) |
| 5 | Uncertainty, OOD Detection & Human Review | P0 | `IsolationForest` OOD detector + subgroup conformal coverage audit + evidence-based confidence score + `valuation_reviews` DB workflow | None (100% local) |
| 6 | Real Estate Investment Lab | P0 | Full cash-flow, mortgage/EMI, IRR, NPV, DSCR, Cash-on-Cash, 7 scenarios, & Renovation ROI simulator | None (100% local) |
| 7 | Market Forecasting & Anomaly Detection | P1 | `statsmodels` SARIMAX / ExponentialSmoothing with rolling-origin backtesting + MAD/IsolationForest listing anomaly detector | None (100% local) |
| 8 | Estate Copilot (Tool-Using Agent) | P0 | Grounded tool-router invoking actual backend valuation, comps, geo, climate, investment, and governance functions with citations | None (100% local) |
| 9 | India-First Property Intelligence | P1 | India state/district/PIN hierarchy, INR Lakhs/Crores, regional units, DILRMP/ULPIN/NGDRS registry transparency, Circle-Rate comparator, EN/HI/AS i18n | Official portal documentation only (no restricted scraping) |
| 10 & 11 | Document Intelligence & Floor-Plan Analyzer | P1 | `pypdf` / `python-docx` / image metadata extraction with page citations + `scipy.ndimage` connected-component room segmentation SVG | None (100% local) |
| 12 | Portfolio Intelligence | P1 | Multi-property portfolio aggregation, value, yield, geographic/type concentration, and scenario stress-testing | None (DB-backed) |
| 13 | Upgraded Browser Extension | P0 | On-page analysis overlay & side-panel summary with anomaly warnings, environmental context, and multi-listing save/compare sync | Shared FastAPI backend |
| 14 & 19 | AVM Governance (IAAO/NIST) & Research Lab | P0 | Dynamic Model Cards, Data Cards, Fairness/Bias subgroup error audit, DuckDB/Parquet Data Observatory, Architecture Explorer | None (100% local) |

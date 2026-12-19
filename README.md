<div align="center">

# EstateLens AI

### *Understand Property Value. Predict Smarter. Invest Better.*

**Production-Grade AI House Price Prediction, Geospatial Digital Twin, Climate Risk & Real-Time Real Estate Intelligence Ecosystem**

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST%20%2B%20SSE-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19](https://img.shields.io/badge/React-19%20%2B%20Vite-61DAFB?logo=react&logoColor=102A43)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![WXT Extension](https://img.shields.io/badge/WXT-Chrome%20%7C%20Edge%20%7C%20Firefox-0F766E)](https://wxt.dev/)
[![Verified Dataset](https://img.shields.io/badge/Verified%20Transactions-23%2C189-102A43)](#-verified-real-world-dataset)
[![EstateLens CI](https://github.com/chinmoyy12/estatelens-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/chinmoyy12/estatelens-ai/actions/workflows/ci.yml)
[![GitHub Pages](https://github.com/chinmoyy12/estatelens-ai/actions/workflows/pages.yml/badge.svg)](https://chinmoyy12.github.io/estatelens-ai/)
[![License: MIT](https://img.shields.io/badge/License-MIT-success.svg)](LICENSE)

**[Live GitHub Pages Preview](https://chinmoyy12.github.io/estatelens-ai/)** · **[Download Full Source & Extensions](https://github.com/chinmoyy12/estatelens-ai/releases/tag/v1.0.0)** · **[Contribute](CONTRIBUTING.md)**

</div>

---

## Live Hosted Preview & Direct Downloads

- **Live Web App (GitHub Pages):** **[https://chinmoyy12.github.io/estatelens-ai/](https://chinmoyy12.github.io/estatelens-ai/)**
  *(Serves the verified 23,189-record open-data & 14-model benchmark snapshot, live browser ECB FX & Open-Meteo climate feeds, and supports connecting your local or hosted FastAPI server on the **Downloads & Contribute** page.)*

| Package / Artifact | Format | Direct Download |
|---|---|---|
| **Full Source Code (main branch)** | `.zip` | [estatelens-ai-main.zip](https://github.com/chinmoyy12/estatelens-ai/archive/refs/heads/main.zip) |
| **Full Source Code (Unix archive)** | `.tar.gz` | [estatelens-ai-main.tar.gz](https://github.com/chinmoyy12/estatelens-ai/archive/refs/heads/main.tar.gz) |
| **Chrome / Brave / Opera / Vivaldi Extension (MV3)** | `.zip` | [estatelens-extension-chrome-mv3.zip](https://github.com/chinmoyy12/estatelens-ai/releases/download/v1.0.0/estatelens-extension-chrome-mv3.zip) |
| **Microsoft Edge Extension (MV3)** | `.zip` | [estatelens-extension-edge-mv3.zip](https://github.com/chinmoyy12/estatelens-ai/releases/download/v1.0.0/estatelens-extension-edge-mv3.zip) |
| **Mozilla Firefox Extension (MV2)** | `.zip` | [estatelens-extension-firefox-mv2.zip](https://github.com/chinmoyy12/estatelens-ai/releases/download/v1.0.0/estatelens-extension-firefox-mv2.zip) |
| **Verified Dataset (23,189 Records) & Benchmark Reports** | `.zip` | [estatelens-dataset-and-benchmarks.zip](https://github.com/chinmoyy12/estatelens-ai/releases/download/v1.0.0/estatelens-dataset-and-benchmarks.zip) |

Want to improve EstateLens AI? [Fork the repo](https://github.com/chinmoyy12/estatelens-ai/fork), read [CONTRIBUTING.md](CONTRIBUTING.md), or open a [Feature Request / Bug Report](https://github.com/chinmoyy12/estatelens-ai/issues/new/choose).

---

## Overview

**EstateLens AI** is a full-stack real-estate valuation and market intelligence monorepo uniting:

1. **Shared FastAPI AI & Domain Backend (`apps/api`)** — Versioned REST API (`/api/v1`) + real-time **Server-Sent Events** (`GET /api/v1/events/stream`), Argon2id + rotating JWT authentication, SQLAlchemy 2.0 + Alembic migrations (SQLite locally, PostgreSQL + PostGIS in Docker), ReportLab PDF exports, and rate limiting.
2. **Real-World ML, Conformal Uncertainty & Multimodal Engine (`ml/`)** — Trained on **23,189 verified government property transactions** across France, Singapore, and New York City; compares **14 ML models** (`XGBoost`, `LightGBM`, `CatBoost`, `Random Forest`, `Extra Trees`, `HistGradientBoosting`, `Spline GAM`, `Quantile GBDT`, `OOF Ridge Stacker`, linear & robust baselines) with **Split Conformal 90% prediction intervals**, `IsolationForest` OOD detection, SHAP explainability, and controlled multimodal ablation.
3. **18-Module Progressive Web Application (`apps/web`)** — Editorial fintech workspace featuring Framer Motion choreography (`<MotionConfig reducedMotion="user">`), real-time SSE & ECB FX synchronization, MapLibre GL JS Geospatial Digital Twin, live Open-Meteo Climate/AQI/Flood telemetry, `statsmodels` SARIMAX forecasting, IRR/NPV Investment Lab, Floor-Plan Segmentation, India-First Hub (`EN` / `HI` / `AS`), Tool-Grounded Estate Copilot, and IAAO/NIST-aligned AVM Governance cards.
4. **Universal Cross-Browser Extension (`apps/extension`)** — Built with WXT + TypeScript + React for **Chrome (`chrome-mv3`)**, **Edge (`edge-mv3`)**, and **Firefox (`firefox-mv2`)** with Schema.org JSON-LD / semantic HTML listing extraction, manual fallback editing, confidence/OOD warnings, and shared account synchronization.

---

## System Architecture

```mermaid
flowchart LR
  Web["Standalone Web PWA\nReact 19 + TypeScript + Vite\nMapLibre GL + Recharts + Motion"]
  Ext["Cross-Browser Extension\nWXT (Chrome / Edge / Firefox)\nJSON-LD + Semantic Extractor"]
  API["Shared FastAPI Backend\n/api/v1 + SSE /events/stream\nArgon2id + JWT + Rate Limiter"]
  ML["ML & Intelligence Engine\n14 Models + Split Conformal\nSHAP + OOD + CV + SARIMAX"]
  Data["Verified Open Data & Live APIs\n23,189 Tx + DuckDB Parquet\nECB FX + Overpass + Open-Meteo"]
  DB["Persistence\nPostgreSQL + PostGIS (Docker)\nSQLite + Alembic (Local)"]

  Web <-->|"REST + SSE Sync"| API
  Ext <-->|"REST + JWT Sync"| API
  API --> ML
  API --> DB
  ML --> Data
```

---

## Verified Real-World Dataset

Zero synthetic records are fabricated for training or comparables. Provenance is tracked across all ingested records (`ml/datasets/processed/data_quality_report.json`):

| Open-Data Provider | License / Attribution | Price Category | Validated Records |
|---|---|---|---|
| **France Etalab Geo-DVF** (`files.data.gouv.fr`) | Etalab Open License 2.0 | `verified_transaction` | **8,841** |
| **Singapore Data.gov.sg HDB Resale** (`d_8b84c4ee58e3cfc0ece0d773c8ca6abc`) | Singapore Open Data License | `verified_transaction` | **7,478** |
| **NYC DOF Rolling Sales** (`usep-8jbt`) | NYC Open Data Terms | `verified_transaction` | **6,870** |
| **Total Validated (from 24,000 raw / 23,976 unique; 811 rejected)** | — | `verified_transaction` | **23,189** |

- **Transaction Window:** `2024-01-02` to `2026-12-01` across **319 cities** and **571 localities** (also indexed to columnar ZSTD Parquet via DuckDB at `ml/datasets/processed/validated_properties.parquet`).

---

## Machine Learning Benchmarks (Reproducible, Leakage-Safe)

Models are evaluated using leakage-safe group splits (`16,288` train / `3,491` validation / `3,410` untouched test records) recorded in `ml/model_registry/evaluation_report.json` (`v20261218_040154`):

| Metric / Split | Value |
|---|---|
| **Active Production Model** | `XGBoost Regressor` (`v20261218_040154`) |
| **Validation Performance** | MAE **$202,569.98** · RMSE **$904,272.10** · $R^2$ **0.7110** · 5-Fold Group CV $R^2$ **0.6126** |
| **Untouched Test Performance** | MAE **$200,880.67** · RMSE **$959,396.11** · $R^2$ **0.5349** · Median AE **$51,190.34** · sMAPE **20.85%** |
| **90% Split Conformal Interval ($\alpha = 0.10$)** | Empirical Test Coverage **89.56%** (`0.8956`) · Mean Width **$716,050.44** |
| **Unseen Locality Generalization (86 unseen localities, 3,717 rows)** | MAE **$237,840.21** · $R^2$ **0.4832** |
| **Temporal Forward Split (cutoff `2026-10-09`, 3,479 rows)** | MAE **$451,750.95** · $R^2$ **0.1872** |

### Controlled Multimodal Modality Ablation (`ml/model_registry/multimodal_ablation.json`)

| Modality Configuration | Out-of-Sample $R^2$ |
|---|---|
| **A. Tabular Baseline** | `0.5243` |
| **B. Tabular + Geospatial Context** | `0.5654` |
| **C. Tabular + Listing Description Features** | `0.6091` |
| **D. Full Multimodal Fusion** | `0.6404` |

---

## Key Modules & Real-Time Features

| Domain | Capabilities |
|---|---|
| **AI Valuation & Explainability** | 14-model leaderboard, Split Conformal 90% intervals, Quantile `q10`/`q90` bounds, multi-model disagreement spread, `IsolationForest` OOD detection, evidence confidence score, SHAP waterfall attributions, verified comparables, ReportLab PDF export, human review queue |
| **Real-Time Synchronization** | Backend SSE (`GET /api/v1/events/stream`) + cross-tab `BroadcastChannel` + live European Central Bank / Frankfurter FX rates (`GET /api/v1/analytics/fx-rates`) + on-demand upstream open-data probe (`POST /api/v1/data/sync-online`) |
| **Geospatial Digital Twin & Climate** | MapLibre GL JS vector/raster canvas, Geo-DVF WGS-84 spatial PPSF grid, 3-mirror OpenStreetMap Overpass POI density, custom Lat/Lon lookup, live Open-Meteo Forecast, Copernicus CAMS Air Quality & GloFAS River Flood telemetry |
| **Computer Vision & Documents** | Laplacian blur, luminance, dHash duplicate detection, Error Level Analysis (ELA), facade/foliage cues, `scipy.ndimage` connected-component floor-plan segmentation SVG, page-referenced PDF/DOCX/image extraction |
| **Investment & Portfolio Lab** | Gross/Net Rental Yield, Mortgage EMI, DSCR, 10-year Cash-Flow & Equity projections, IRR/NPV bisection solver, 7 stress scenarios, Renovation ROI, and multi-property portfolio concentration warnings |
| **Forecasting & Anomalies** | `statsmodels` SARIMAX & Holt-Winters rolling-origin backtesting + MAD / `IsolationForest` price anomaly detection |
| **Estate Copilot & India Hub** | Tool-grounded assistant with citations (`get_prediction`, `get_comparable_properties`, `run_investment_scenario`, `get_climate_profile`, etc.), India regional area units (`Bigha`, `Katha`, `Lecha`, `Cent`), Circle-Rate comparator, DILRMP/ULPIN/NAKSHA/NGDRS/Dharitree transparency registry, EN/HI/AS localization |
| **AVM Governance** | Dynamic IAAO/NIST-aligned Model Card & Data Card endpoints, subgroup fairness/coverage breakdowns, DuckDB ZSTD Parquet Observatory |

---

## Quick Start

### 1. Public Guest & Demo Login Credentials
Both accounts work **live on [GitHub Pages](https://chinmoyy12.github.io/estatelens-ai/auth)** (via browser session persistence) AND against a **local FastAPI backend** (via 1-click buttons on `/auth` and the Extension **Account** tab):

| Access Tier | Email | Password | Pre-Seeded Content |
|---|---|---|---|
| **Public Guest** | `guest@estatelens.ai` | `GuestAccess#2026!` | Sample Saved Benchmarks, Public Guest Watchlist Portfolio, Preferences |
| **Demo Analyst** | `demo@estatelens.ai` | `EstateLens#2026!` | Global Residential Benchmark Watchlist, Saved Properties, Preferences |

### 2. Backend & ML Setup (Python 3.12)
```bash
python -m venv .venv
# Windows: .\.venv\Scripts\pip.exe install -r requirements.txt
# Linux/macOS: source .venv/bin/activate && pip install -r requirements.txt

# Fetch & validate real-world open data (23,189+ verified records)
python -m ml.ingestion.run_ingestion

# Train 14 models, calibrate conformal/quantile intervals, run multimodal ablation & Parquet export
python -m ml.training.train

# Start FastAPI server (http://127.0.0.1:8000)
uvicorn apps.api.app.main:app --host 127.0.0.1 --port 8000
```

### 3. Web App & Browser Extensions (`pnpm` Workspace)
```bash
pnpm install
pnpm dev:web              # Vite dev server at http://localhost:5173
pnpm build                # Builds packages, Web PWA, and Chrome MV3 extension
pnpm build:ext:edge       # Builds Edge MV3 extension
pnpm build:ext:firefox    # Builds Firefox MV2 extension
```

### 4. Full Verification & Quality Suite
```bash
ruff check apps/api ml tests
mypy apps/api ml
bandit -r apps/api/app ml -ll -q
pytest -v
pnpm typecheck
pnpm --filter @estatelens/web lint
pnpm test
node tests/e2e/run_e2e.mjs
```

---

## Repository Structure

```text
estate-lens-ai/
├── apps/
│   ├── api/                 # FastAPI app, routers, SSE events, SQLAlchemy models, Alembic
│   ├── web/                 # React 19 + Vite PWA (18 views, Framer Motion, MapLibre GL, Recharts)
│   └── extension/           # WXT TypeScript extension (chrome-mv3, edge-mv3, firefox-mv2)
├── ml/                      # Ingestion, cleaning, featurization, 14-model trainer, CV, climate, finance, SARIMAX, DuckDB
├── packages/                # shared-types, api-client, validation
├── tests/                   # Pytest integration & ML suites + Playwright E2E + Axe a11y + Vitest
├── docs/                    # Architecture, ML Evaluation, Defect Log, Extension & Deployment guides
├── docker-compose.yml       # PostgreSQL + PostGIS, Redis, API, and Web production topology
└── .github/workflows/ci.yml # Automated Python + TypeScript CI pipeline
```

---

## Documentation & Governance

- [Final Implementation & Verification Report](FINAL_IMPLEMENTATION_REPORT.md)
- [Local Services & Startup Guide](LOCAL_SERVICES.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [ML Evaluation Report](docs/ML_EVALUATION_REPORT.md)
- [Tool & Integration Registry](docs/TOOL_REGISTRY.md)
- [Extension Installation & Safari Guide](docs/EXTENSION_GUIDE.md)
- [Production Deployment & Backup Guide](docs/DEPLOYMENT.md)
- [Bug Tracker](BUG_TRACKER.md) & [Defect Log](docs/DEFECT_LOG.md)
- [Contributing](CONTRIBUTING.md) & [Security Policy](SECURITY.md)

---

> *Disclaimer: AI-generated valuations, climate telemetry, and investment metrics are analytical estimates derived from available data and user assumptions. They do not constitute a certified appraisal, legal title clearance, structural inspection, or regulated financial advice.*

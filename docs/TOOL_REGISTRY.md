# EstateLens AI — Tool & Integration Registry

This registry documents all discovered, evaluated, configured, and verified tools, runtime dependencies, and external open-data APIs used in EstateLens AI.

## 1. Environment & Discovered Capabilities

| Tool / Service | Category | Purpose | Status | Auth Required | Notes |
|---|---|---|---|---|---|
| Python 3.12 + `.venv` | Runtime | Backend API & ML Pipeline | Installed & Operational | None | Virtual environment managed via `.venv` + `requirements.txt` |
| Node.js v26 + `pnpm` 9.15.9 | Runtime / Workspace | Monorepo, React Web App, WXT Extension | Installed & Operational | None | `pnpm` workspace across `apps/*` and `packages/*` |
| Git 2.56.0 | VCS | Version control | Installed & Operational | Optional | Clean commit hygiene; secrets excluded via `.gitignore` |
| Google Chrome & Microsoft Edge | Browsers | Browser E2E & Extension Testing | Installed & Operational | None | Chrome & Edge binaries detected on Windows host |
| Mozilla Firefox | Browser | Extension target build | Not installed locally | None | Firefox MV2/MV3 build generated via WXT; runtime test blocked without Firefox binary |
| Apple Safari / Xcode | Browser | Safari Web Extension packaging | Unavailable on Windows | Apple Developer | Documented Safari conversion/signing steps; not tested on Windows |
| Docker / PostgreSQL | Infrastructure | Production containerization & DB | Not installed locally | None | Production Dockerfiles, Compose, and PostgreSQL+PostGIS migrations provided; SQLite used for local dev |
| Playwright | QA / Browser Automation | E2E web & Chrome extension testing | Being configured | None | Persistent browser contexts for Chromium extension verification |

## 2. Legitimate Real-World Open Data Integrations

| Data Provider | Endpoint | License | Price Category | Auth | Status |
|---|---|---|---|---|---|
| NYC Open Data (DOF Rolling Calendar Sales `usep-8jbt`) | `https://data.cityofnewyork.us/resource/usep-8jbt.json` | NYC Open Data Public Domain | Verified Sale Transaction (USD) | Optional App Token | Verified Live |
| Singapore Data.gov.sg (HDB Resale `d_8b84c4ee58e3cfc0ece0d773c8ca6abc`) | `https://data.gov.sg/api/action/datastore_search` | Singapore Open Data Licence | Verified Sale Transaction (SGD) | None | Verified Live |
| France Etalab Geo-DVF (`files.data.gouv.fr/geo-dvf`) | `https://files.data.gouv.fr/geo-dvf/latest/csv/...` | Licence Ouverte 2.0 | Verified Sale Transaction (EUR) | None | Verified Live |
| CSV User Import Adapter | `/api/v1/data/import` | User-supplied | Configurable (`asking_price` / `verified_transaction`) | User JWT | Planned / Implemented |

## 3. Code Quality, Security & ML Stack

- **Backend**: FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, Argon2id (`argon2-cffi`), JWT (`PyJWT`), ReportLab (PDF exports).
- **ML**: Scikit-learn, XGBoost, LightGBM, CatBoost, SHAP (TreeExplainer / LinearExplainer), Conformal Prediction intervals (split conformal quantiles).
- **Quality & Security**: Ruff, MyPy, Pytest, Bandit, pip-audit, Vitest, ESLint, TypeScript `tsc --noEmit`, Playwright, Axe-core.

## 4. Separation of Dev-Time vs Runtime Dependencies

- Build/test tools (`pytest`, `ruff`, `mypy`, `bandit`, `pip-audit`, `vitest`, `playwright`, `@axe-core/playwright`) are strictly separated from runtime production containers and browser extension bundles.
- No API keys or secrets are embedded in `apps/web` or `apps/extension`.

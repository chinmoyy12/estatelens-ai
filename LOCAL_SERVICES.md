# EstateLens AI — Local Services & Startup Guide

## 1. Local Endpoints

| Service | URL / Location | Role |
|---|---|---|
| Standalone Web App (Vite Preview) | `http://127.0.0.1:5173` | Production React + Vite PWA bundle serving all 18 navigation views |
| Shared FastAPI Backend | `http://127.0.0.1:8000` | Auth, ML inference, Next-Gen intelligence, portfolio, copilot, governance APIs |
| OpenAPI / Swagger Docs | `http://127.0.0.1:8000/docs` | Interactive REST API schema and endpoint explorer |
| Backend Health Check | `http://127.0.0.1:8000/health` | Service readiness, active model artifact version, DB connectivity check |
| SQLite Local Database | `estatelens.db` (workspace root) | Local Alembic-migrated persistence (`78dd88ad5155_nextgen_intelligence_tables`) |
| Chrome MV3 Extension Bundle | `apps/extension/.output/chrome-mv3` | Load unpacked in Chrome (`chrome://extensions`) with Developer Mode enabled |
| Edge MV3 Extension Bundle | `apps/extension/.output/edge-mv3` | Load unpacked in Edge (`edge://extensions`) |
| Firefox MV2 Extension Bundle | `apps/extension/.output/firefox-mv2` | Load temporary add-on in Firefox (`about:debugging`) |

## 2. Ready-to-Use Checking / Demo Sign-In Credentials

- **Email:** `demo@estatelens.ai`
- **Password:** `EstateLens#2026!`
- **Notes:** Seeded idempotently on API startup with saved benchmarks and a multi-market portfolio (`Global Residential Benchmark Watchlist`), plus 1-click sign-in buttons on both `/auth` and the Browser Extension `Account` tab.

## 3. Starting Services Manually (Windows PowerShell)

### Backend API
```powershell
.\.venv\Scripts\python.exe -m uvicorn apps.api.app.main:app --host 127.0.0.1 --port 8000
```

### Frontend Preview (Production Build)
```powershell
pnpm build
node apps/web/node_modules/vite/bin/vite.js preview apps/web --port 5173 --host 127.0.0.1 --strictPort
```

### Frontend Dev Server (Hot Reload)
```powershell
pnpm dev:web
```

## 3. External Network Dependencies (Best-Effort Public APIs)

When online, the Next-Gen Geospatial & Climate modules query live public endpoints (with graceful local fallback responses if offline or rate-limited):
- **Open-Meteo Forecast, CAMS Air Quality, and GloFAS River Flood APIs** (`api.open-meteo.com`, `air-quality-api.open-meteo.com`, `flood-api.open-meteo.com`)
- **OpenStreetMap Overpass API** (`overpass-api.de`) and **OpenStreetMap Raster Tiles** (`tile.openstreetmap.org`) for MapLibre GL JS base layers

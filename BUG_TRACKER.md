# EstateLens AI — Bug Tracker & Platform Constraints

## 1. Resolved Defects (Verified by Automated Regression Checks)

For root-cause details and linked regression tests, see [docs/DEFECT_LOG.md](docs/DEFECT_LOG.md).

| ID | Summary | Status | Area |
|---|---|---|---|
| DEF-01 | `SimpleImputer` dropped 100%-NaN feature columns (`keep_empty_features=True` fix) | Fixed & Verified | `ml/feature_engineering/featurizer.py` |
| DEF-02 | `pandas DtypeWarning` on mixed `has_lift` values (`low_memory=False` fix) | Fixed & Verified | `ml/training/train.py`, `ml/inference/predictor.py`, `apps/api/app/services/seed_db.py` |
| DEF-03 | WXT `unimport` collision with `packages/api-client` (`imports: false`) | Fixed & Verified | `apps/extension/wxt.config.ts` |
| DEF-04 | `apps/web` Vitest missing `vite` devDependency & `vite-env.d.ts` | Fixed & Verified | `apps/web/package.json` |
| DEF-05 | Node 26 jsdom `localStorage` polyfill for `AuthPage` Vitest | Fixed & Verified | `apps/web/src/test/setup.ts` |
| DEF-06 | `mypy` duplicate module mapping (`explicit_package_bases = true`) | Fixed & Verified | `pyproject.toml`, `__init__.py` |
| DEF-07 | Branded Chrome blocking `--load-extension` (switched E2E to Playwright Chromium) | Fixed & Verified | `tests/e2e/run_e2e.mjs` |
| DEF-08 | Axe WCAG `label-content-name-mismatch` on sidebar brand `<NavLink>` | Fixed & Verified | `apps/web/src/components/AppLayout.tsx` |
| DEF-09 | `TypeError` on explicit `None` tax/maintenance fields in `run_investment_analysis` | Fixed & Verified | `ml/finance/calculator.py` |
| DEF-10 | Floor-plan segmentation returning 0 rooms on bright plans (`np.percentile` -> midpoint threshold) | Fixed & Verified | `ml/multimodal/vision.py` |
| DEF-11 | `maplibre-gl` v6 ESM named exports (`Map as MaplibreMap`) | Fixed & Verified | `apps/web/src/pages/LocationRiskPage.tsx` |
| DEF-12 | Bandit `B608` SQL string warning in DuckDB Parquet export (switched to relation API) | Fixed & Verified | `ml/data_ops/observatory.py` |
| DEF-13 | Undefined `react-hooks/exhaustive-deps` ESLint disable comment | Fixed & Verified | `apps/web/src/pages/InvestmentLabPage.tsx` |
| DEF-14 | Playwright strict-mode link matchers & `Property Comparison` nav label | Fixed & Verified | `tests/e2e/run_e2e.mjs` |
| DEF-15 | MapLibre GL v6 Vite worker bundling (`setWorkerUrl(maplibreWorkerUrl)` with `?url`) | Fixed & Verified | `apps/web/src/pages/LocationRiskPage.tsx`, `apps/web/tsconfig.json` |
| DEF-16 | Investment Lab grid input overflow (`min-w-0`/`w-full`) & immediate chart SVG rendering (`isAnimationActive={false}`) | Fixed & Verified | `apps/web/src/pages/InvestmentLabPage.tsx` |
| DEF-17 | `SettingsPage` pre-hydration `'USD'` flash across hard reload (`useState` + `loading` guard) | Fixed & Verified | `apps/web/src/pages/SettingsPage.tsx` |
| DEF-18 | `<AnimatePresence mode="wait">` route remount race resetting `<select>` state mid-navigation | Fixed & Verified | `apps/web/src/components/AppLayout.tsx` |

## 2. Environment & Platform Limitations (Honest Scope)

| ID | Item | Status | Impact / Mitigation |
|---|---|---|---|
| ENV-01 | Safari WebExtension packaging & Apple code signing | Blocked on Windows | macOS + Xcode (`xcrun safari-web-extension-converter`) is required to package and sign Safari builds; Chrome/Edge MV3 and Firefox MV2 builds are generated and verified on Windows. |
| ENV-02 | Local PostgreSQL + PostGIS & Redis daemons | Environment Substitution | PostgreSQL/PostGIS/Redis services are defined in [docker-compose.yml](docker-compose.yml), while local host execution uses SQLite (`estatelens.db`) + Alembic migrations (`78dd88ad5155`). |
| ENV-03 | Automated live browser execution of Edge & Firefox builds | Build-Only on Host | `chrome-mv3` is runtime-tested in Chromium via Playwright; `edge-mv3` and `firefox-mv2` are build-verified via WXT. |

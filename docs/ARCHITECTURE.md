# EstateLens AI — System Architecture

## Overview
EstateLens AI is a monorepo platform built around one shared Python ML & FastAPI core serving both a Progressive Web App (`apps/web`) and a cross-browser WXT extension (`apps/extension`).

```
┌───────────────────────────┐     ┌──────────────────────────────────┐
│  Standalone Web App (PWA) │     │  Cross-Browser Extension (WXT)   │
│  React + TS + Vite + TW   │     │  Chrome/Edge/Brave/Opera/Firefox │
└─────────────┬─────────────┘     └────────────────┬─────────────────┘
              │         @estatelens/api-client     │
              │         @estatelens/validation     │
              └─────────────────┬──────────────────┘
                                ▼
              ┌────────────────────────────────────┐
              │       FastAPI REST API (/v1)       │
              │  Argon2id + JWT · Rate Limiter     │
              │  SQLAlchemy 2.0 + Alembic + PDF    │
              └─────────────────┬──────────────────┘
                                │
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
┌──────────────────────────────┐        ┌──────────────────────────────┐
│  Relational Store            │        │  ML Inference & Explainability│
│  SQLite (dev) /              │        │  XGBoost + Conformal Interval│
│  PostgreSQL 16 + PostGIS     │        │  SHAP TreeExplainer + Comps  │
└──────────────────────────────┘        └──────────────────────────────┘
```

## Shared Monorepo Packages
- `@estatelens/shared-types`: Canonical TypeScript contracts for predictions, SHAP factors, comparables, market analytics, and auth.
- `@estatelens/validation`: Zod schemas and unit conversion helpers (`sqft`, `sqm`, `sqyd`, `acres`).
- `@estatelens/api-client`: Token-refreshing fetch client shared identically by the web application and the browser extension.

## Security Architecture
- Passwords hashed with Argon2id (`argon2-cffi`).
- Short-lived JWT access tokens + rotating refresh tokens tracked by `jti` in `refresh_tokens`.
- Ownership enforcement on all `/properties/saved`, `/predictions/{id}`, and `/auth/export` routes.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) and sliding-window rate limiting.
- Extension uses least-privilege permissions (`activeTab`, `storage`, `contextMenus`) and never stores passwords.

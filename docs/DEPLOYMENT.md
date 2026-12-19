# EstateLens AI — Production Deployment, Backup & Recovery Guide

## 1. Environment Configuration
1. Copy `.env.example` to `.env`.
2. Generate a strong secret key:
   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```
3. Set `JWT_SECRET_KEY`, `DATABASE_URL` (PostgreSQL + PostGIS in production), and `CORS_ORIGINS`.

## 2. Database Migrations (Alembic)
```bash
alembic -c apps/api/alembic.ini upgrade head
```

## 3. Data Acquisition & ML Training
```bash
python -m ml.ingestion.run_ingestion
python -m ml.training.train
```

## 4. Docker Compose Production Stack
```bash
docker compose up -d --build
```
Services started:
- `postgres` (`postgis/postgis:16-3.4`)
- `redis` (`redis:7-alpine`)
- `api` (FastAPI + Uvicorn on port `8000`, healthcheck `/health`)
- `web` (Nginx serving production React PWA build on port `5173`)

## 5. PostgreSQL Backup & Restore
### Backup
```bash
docker compose exec postgres pg_dump -U estatelens -Fc estatelens > backup_$(date +%Y%m%d).dump
```
### Restore
```bash
docker compose exec -T postgres pg_restore -U estatelens -d estatelens --clean --if-exists < backup_YYYYMMDD.dump
```

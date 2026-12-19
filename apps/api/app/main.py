from __future__ import annotations

import asyncio
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from apps.api.app.core.config import get_settings
from apps.api.app.core.database import Base, SessionLocal, engine
from apps.api.app.core.security import rate_limiter
from apps.api.app.routers import (
    analytics,
    auth,
    copilot,
    data,
    events,
    governance,
    intelligence,
    models,
    portfolio,
    predictions,
    properties,
)
from apps.api.app.services.events import event_bus
from apps.api.app.services.seed_db import sync_dataset_and_models_to_db
from ml.inference.predictor import EstateLensInferenceEngine

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("estatelens.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    event_bus.bind_loop(asyncio.get_running_loop())
    settings = get_settings()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        sync_dataset_and_models_to_db(
            db,
            dataset_dir=Path(settings.DATASET_DIR),
            registry_dir=Path(settings.MODEL_REGISTRY_DIR),
        )
    finally:
        db.close()

    inf_engine = EstateLensInferenceEngine(
        registry_dir=Path(settings.MODEL_REGISTRY_DIR),
        dataset_path=Path(settings.DATASET_DIR) / "processed" / "validated_properties.csv",
    )
    app.state.inference_engine = inf_engine
    logger.info("EstateLens API initialized. Model ready=%s", inf_engine.is_ready)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        description="Production AI House Price Prediction & Real Estate Intelligence API",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=r"^(chrome-extension|moz-extension|safari-web-extension)://.*$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_and_rate_limit_middleware(request: Request, call_next):
        start = time.perf_counter()
        if request.url.path.startswith("/api/"):
            ip = request.client.host if request.client else "unknown"
            allowed, retry_after = rate_limiter.is_allowed(
                f"global:{ip}", settings.RATE_LIMIT_REQUESTS_PER_MINUTE, 60
            )
            if not allowed:
                return JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": f"Rate limit exceeded. Retry in {retry_after}s."},
                    headers={"Retry-After": str(retry_after)},
                )

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Process-Time-Ms"] = f"{(time.perf_counter() - start) * 1000:.1f}"
        return response

    @app.get("/health")
    def health(request: Request) -> dict[str, object]:
        inf: EstateLensInferenceEngine | None = getattr(request.app.state, "inference_engine", None)
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "model_loaded": bool(inf and inf.is_ready),
            "model_version": (inf.bundle or {}).get("model_version") if inf and inf.bundle else None,
        }

    api_prefix = "/api/v1"
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(predictions.router, prefix=api_prefix)
    app.include_router(properties.router, prefix=api_prefix)
    app.include_router(analytics.router, prefix=api_prefix)
    app.include_router(models.router, prefix=api_prefix)
    app.include_router(data.router, prefix=api_prefix)
    app.include_router(intelligence.router, prefix=api_prefix)
    app.include_router(governance.router, prefix=api_prefix)
    app.include_router(portfolio.router, prefix=api_prefix)
    app.include_router(copilot.router, prefix=api_prefix)
    app.include_router(events.router, prefix=api_prefix)

    return app


app = create_app()

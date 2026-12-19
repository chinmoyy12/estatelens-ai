from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user_optional, get_inference_engine
from apps.api.app.models import Prediction, PropertyRecord, SavedProperty, User
from apps.api.app.services.events import event_bus
from ml.currency.live_fx import get_live_fx_rates
from ml.inference.predictor import EstateLensInferenceEngine

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview")
def analytics_overview(
    db: Session = Depends(get_db),
    engine: EstateLensInferenceEngine = Depends(get_inference_engine),
    current_user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    total_props = db.scalar(select(func.count()).select_from(PropertyRecord)) or 0
    total_cities = db.scalar(select(func.count(func.distinct(PropertyRecord.city)))) or 0
    total_localities = db.scalar(select(func.count(func.distinct(PropertyRecord.locality)))) or 0
    total_preds = db.scalar(select(func.count()).select_from(Prediction)) or 0
    saved_cnt = (
        db.scalar(select(func.count()).select_from(SavedProperty).where(SavedProperty.user_id == current_user.id)) or 0
        if current_user
        else 0
    )

    prices = db.scalars(select(PropertyRecord.price_usd)).all()
    ppsfs = db.scalars(select(PropertyRecord.price_per_sqft_usd)).all()
    median_price = round(float(statistics.median(prices)), 2) if prices else 0.0
    median_ppsf = round(float(statistics.median(ppsfs)), 2) if ppsfs else 0.0

    latest_tx = db.scalar(select(func.max(PropertyRecord.transaction_date)))
    latest_col = db.scalar(select(func.max(PropertyRecord.collected_at)))

    cat_rows = db.execute(
        select(PropertyRecord.price_category, func.count()).group_by(PropertyRecord.price_category)
    ).all()

    recent_stmt = select(Prediction).order_by(desc(Prediction.created_at)).limit(6)
    if current_user:
        recent_stmt = select(Prediction).where(Prediction.user_id == current_user.id).order_by(desc(Prediction.created_at)).limit(6)
    recent_preds = db.scalars(recent_stmt).all()

    active_name = (engine.bundle or {}).get("model_name", "Not Loaded")
    active_ver = (engine.bundle or {}).get("model_version", "N/A")
    fx = get_live_fx_rates()

    return {
        "total_properties": int(total_props),
        "total_cities": int(total_cities),
        "total_localities": int(total_localities),
        "total_predictions_run": int(total_preds),
        "saved_properties_count": int(saved_cnt),
        "median_price_usd": median_price,
        "median_price_per_sqft_usd": median_ppsf,
        "latest_transaction_date": latest_tx,
        "latest_collection_date": latest_col,
        "active_model_name": active_name,
        "active_model_version": active_ver,
        "fx_rates": fx,
        "server_timestamp": datetime.now(UTC).isoformat(),
        "price_category_breakdown": [{"category": str(c), "count": int(n)} for c, n in cat_rows],
        "recent_predictions": [
            {
                "id": p.id,
                "created_at": p.created_at.isoformat(),
                "country": p.country,
                "city": p.city,
                "locality": p.locality,
                "property_type": p.property_type,
                "area_sqft": p.area_sqft,
                "bedrooms": p.bedrooms,
                "expected_price_usd": p.expected_price_usd,
                "lower_price_usd": p.lower_price_usd,
                "upper_price_usd": p.upper_price_usd,
                "currency": p.currency,
                "expected_price": p.expected_price,
                "model_version": p.model_version,
                "model_name": p.model_name,
                "source_platform": p.source_platform,
            }
            for p in recent_preds
        ],
    }


@router.get("/cities")
def analytics_cities(db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.execute(
        select(
            PropertyRecord.country,
            PropertyRecord.city,
            PropertyRecord.price_usd,
            PropertyRecord.price_per_sqft_usd,
            PropertyRecord.price_category,
            PropertyRecord.transaction_date,
        )
    ).all()

    grouped: dict[tuple[str, str], list[tuple[float, float, str, str | None]]] = defaultdict(list)
    for country, city, price, ppsf, cat, tx_date in rows:
        grouped[(country, city)].append((price, ppsf, cat, tx_date))

    cities: list[dict[str, Any]] = []
    for (country, city), items in grouped.items():
        if len(items) < 3:
            continue
        prices = [i[0] for i in items]
        ppsfs = [i[1] for i in items]
        dates = [i[3] for i in items if i[3]]
        cities.append(
            {
                "country": country,
                "city": city,
                "record_count": len(items),
                "median_price_usd": round(float(statistics.median(prices)), 2),
                "mean_price_usd": round(float(statistics.mean(prices)), 2),
                "median_price_per_sqft_usd": round(float(statistics.median(ppsfs)), 2),
                "price_category": items[0][2],
                "latest_transaction_date": max(dates) if dates else None,
            }
        )
    cities.sort(key=lambda x: x["record_count"], reverse=True)
    return {"items": cities}


@router.get("/localities")
def analytics_localities(city: str | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
    stmt = select(
        PropertyRecord.country,
        PropertyRecord.city,
        PropertyRecord.locality,
        PropertyRecord.price_usd,
        PropertyRecord.price_per_sqft_usd,
        PropertyRecord.latitude,
        PropertyRecord.longitude,
    )
    if city:
        stmt = stmt.where(func.lower(PropertyRecord.city) == city.strip().lower())
    rows = db.execute(stmt).all()

    grouped: dict[tuple[str, str, str], list[Any]] = defaultdict(list)
    for r in rows:
        grouped[(r[0], r[1], r[2])].append(r)

    items: list[dict[str, Any]] = []
    for (country, cty, loc), grp in grouped.items():
        if len(grp) < 5:
            continue
        prices = [g[3] for g in grp]
        ppsfs = [g[4] for g in grp]
        lats = [g[5] for g in grp if g[5] is not None]
        lons = [g[6] for g in grp if g[6] is not None]
        items.append(
            {
                "country": country,
                "city": cty,
                "locality": loc,
                "record_count": len(grp),
                "median_price_usd": round(float(statistics.median(prices)), 2),
                "median_price_per_sqft_usd": round(float(statistics.median(ppsfs)), 2),
                "min_price_usd": round(float(min(prices)), 2),
                "max_price_usd": round(float(max(prices)), 2),
                "latitude": round(float(statistics.mean(lats)), 5) if lats else None,
                "longitude": round(float(statistics.mean(lons)), 5) if lons else None,
            }
        )
    items.sort(key=lambda x: x["record_count"], reverse=True)
    return {"items": items[:120]}


@router.get("/trends")
def analytics_trends(
    city: str | None = None,
    locality: str | None = None,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    stmt = select(
        PropertyRecord.transaction_date,
        PropertyRecord.price_usd,
        PropertyRecord.price_per_sqft_usd,
        PropertyRecord.price_category,
    ).where(PropertyRecord.transaction_date.is_not(None))
    if city:
        stmt = stmt.where(func.lower(PropertyRecord.city) == city.strip().lower())
    if locality:
        stmt = stmt.where(func.lower(PropertyRecord.locality) == locality.strip().lower())

    rows = db.execute(stmt).all()
    buckets: dict[str, list[tuple[float, float, str]]] = defaultdict(list)
    for tx_date, price, ppsf, cat in rows:
        period = str(tx_date)[:7]
        if len(period) == 7:
            buckets[period].append((price, ppsf, cat))

    items: list[dict[str, Any]] = []
    for period in sorted(buckets.keys()):
        grp = buckets[period]
        if len(grp) < 5:
            continue
        prices = [g[0] for g in grp]
        ppsfs = [g[1] for g in grp]
        items.append(
            {
                "period": period,
                "record_count": len(grp),
                "median_price_usd": round(float(statistics.median(prices)), 2),
                "mean_price_usd": round(float(statistics.mean(prices)), 2),
                "median_price_per_sqft_usd": round(float(statistics.median(ppsfs)), 2),
                "price_category": grp[0][2],
            }
        )
    return {"items": items}


@router.get("/markets")
def analytics_markets(db: Session = Depends(get_db)) -> dict[str, Any]:
    cities_payload = analytics_cities(db)
    rows = db.execute(
        select(
            PropertyRecord.city,
            PropertyRecord.property_type,
            PropertyRecord.bedrooms,
            PropertyRecord.area_sqft,
            PropertyRecord.price_usd,
        )
    ).all()

    by_type: dict[str, list[float]] = defaultdict(list)
    by_beds: dict[int, list[float]] = defaultdict(list)
    hist_counts = {
        "< $250K": 0,
        "$250K–$500K": 0,
        "$500K–$750K": 0,
        "$750K–$1M": 0,
        "$1M–$2M": 0,
        "> $2M": 0,
    }
    scatter_sample: list[dict[str, Any]] = []

    for idx, (city, ptype, beds, area, price) in enumerate(rows):
        by_type[ptype].append(price)
        if beds is not None and 0 <= beds <= 6:
            by_beds[beds].append(price)
        if price < 250_000:
            hist_counts["< $250K"] += 1
        elif price < 500_000:
            hist_counts["$250K–$500K"] += 1
        elif price < 750_000:
            hist_counts["$500K–$750K"] += 1
        elif price < 1_000_000:
            hist_counts["$750K–$1M"] += 1
        elif price < 2_000_000:
            hist_counts["$1M–$2M"] += 1
        else:
            hist_counts["> $2M"] += 1

        if idx % max(1, len(rows) // 180) == 0 and len(scatter_sample) < 180:
            scatter_sample.append(
                {
                    "area_sqft": round(float(area), 0),
                    "price_usd": round(float(price), 0),
                    "city": city,
                    "property_type": ptype,
                }
            )

    return {
        "cities": cities_payload["items"],
        "property_type_distribution": [
            {
                "property_type": k,
                "count": len(v),
                "median_price_usd": round(float(statistics.median(v)), 2),
            }
            for k, v in by_type.items()
        ],
        "price_histogram": [{"bucket": k, "count": v} for k, v in hist_counts.items()],
        "bedroom_stats": [
            {
                "bedrooms": b,
                "count": len(v),
                "median_price_usd": round(float(statistics.median(v)), 2),
            }
            for b, v in sorted(by_beds.items())
        ],
        "price_vs_area_sample": scatter_sample,
    }


@router.get("/fx-rates")
def live_fx_rates(refresh: bool = Query(default=False)) -> dict[str, Any]:
    """Return real-time ECB / Frankfurter FX rates against USD with cache metadata."""
    fx = get_live_fx_rates(force_refresh=refresh)
    if refresh:
        event_bus.publish("fx.refreshed", {"status": fx.get("status"), "as_of_date": fx.get("as_of_date")})
    return fx

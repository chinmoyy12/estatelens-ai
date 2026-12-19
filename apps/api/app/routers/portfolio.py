from __future__ import annotations

from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user
from apps.api.app.models import Portfolio, PortfolioItem, User
from apps.api.app.schemas import PortfolioCreateRequest, PortfolioItemCreateRequest
from apps.api.app.services.events import event_bus

router = APIRouter(prefix="/portfolios", tags=["Portfolio Intelligence"])


def _summarize_portfolio(p: Portfolio) -> dict[str, Any]:
    items = p.items
    total_est = sum(i.estimated_value_usd for i in items)
    total_cost = sum(i.purchase_price_usd for i in items)
    annual_rent = sum(i.monthly_rent_usd * 12.0 for i in items)
    annual_exp = sum(i.annual_expenses_usd for i in items)
    net_noi = annual_rent - annual_exp

    by_city: dict[str, float] = defaultdict(float)
    by_type: dict[str, float] = defaultdict(float)
    for i in items:
        by_city[i.city] += i.estimated_value_usd
        by_type[i.property_type] += i.estimated_value_usd

    top_city_pct = (max(by_city.values()) / total_est * 100.0) if total_est > 0 and by_city else 0.0
    warnings = []
    if top_city_pct >= 65.0 and len(items) >= 2:
        top_c = max(by_city, key=by_city.get)  # type: ignore[arg-type]
        warnings.append(f"Geographic concentration alert: {top_city_pct:.1f}% of portfolio value is concentrated in {top_c}.")

    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "created_at": p.created_at.isoformat(),
        "summary": {
            "property_count": len(items),
            "combined_estimated_value_usd": round(total_est, 2),
            "combined_purchase_cost_usd": round(total_cost, 2),
            "annual_gross_rent_usd": round(annual_rent, 2),
            "annual_expenses_usd": round(annual_exp, 2),
            "annual_noi_usd": round(net_noi, 2),
            "portfolio_net_yield_pct": round((net_noi / total_cost * 100.0), 2) if total_cost > 0 else 0.0,
            "city_concentration": [
                {"city": k, "value_usd": round(v, 2), "share_pct": round(v / total_est * 100.0, 1) if total_est > 0 else 0.0}
                for k, v in by_city.items()
            ],
            "type_distribution": [
                {"property_type": k, "value_usd": round(v, 2)} for k, v in by_type.items()
            ],
            "concentration_warnings": warnings,
        },
        "items": [
            {
                "id": i.id,
                "title": i.title,
                "country": i.country,
                "city": i.city,
                "locality": i.locality,
                "property_type": i.property_type,
                "area_sqft": i.area_sqft,
                "estimated_value_usd": i.estimated_value_usd,
                "purchase_price_usd": i.purchase_price_usd,
                "monthly_rent_usd": i.monthly_rent_usd,
                "annual_expenses_usd": i.annual_expenses_usd,
            }
            for i in items
        ],
    }


@router.get("")
def list_portfolios(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.scalars(
        select(Portfolio).where(Portfolio.user_id == current_user.id).order_by(desc(Portfolio.created_at))
    ).all()
    return {"items": [_summarize_portfolio(p) for p in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_portfolio(
    body: PortfolioCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    p = Portfolio(user_id=current_user.id, name=body.name.strip(), description=body.description)
    db.add(p)
    db.commit()
    db.refresh(p)
    event_bus.publish("portfolio.updated", {"portfolio_id": p.id})
    return _summarize_portfolio(p)


@router.post("/{portfolio_id}/items", status_code=status.HTTP_201_CREATED)
def add_portfolio_item(
    portfolio_id: str,
    body: PortfolioItemCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    p = db.get(Portfolio, portfolio_id)
    if not p or p.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Portfolio not found.")
    item = PortfolioItem(
        portfolio_id=p.id,
        saved_property_id=body.saved_property_id,
        title=body.title.strip(),
        country=body.country,
        city=body.city,
        locality=body.locality,
        property_type=body.property_type,
        area_sqft=body.area_sqft,
        estimated_value_usd=body.estimated_value_usd,
        purchase_price_usd=body.purchase_price_usd,
        monthly_rent_usd=body.monthly_rent_usd,
        annual_expenses_usd=body.annual_expenses_usd,
    )
    db.add(item)
    db.commit()
    db.refresh(p)
    event_bus.publish("portfolio.updated", {"portfolio_id": p.id})
    return _summarize_portfolio(p)


@router.delete("/{portfolio_id}/items/{item_id}")
def delete_portfolio_item(
    portfolio_id: str,
    item_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    p = db.get(Portfolio, portfolio_id)
    if not p or p.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Portfolio not found.")
    item = db.get(PortfolioItem, item_id)
    if not item or item.portfolio_id != p.id:
        raise HTTPException(status_code=404, detail="Portfolio item not found.")
    db.delete(item)
    db.commit()
    db.refresh(p)
    event_bus.publish("portfolio.updated", {"portfolio_id": p.id})
    return _summarize_portfolio(p)

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from apps.api.app.core.database import get_db
from apps.api.app.deps import get_current_user
from apps.api.app.models import PropertyRecord, SavedProperty, User
from apps.api.app.schemas import SavePropertyRequest, UpdateNotesRequest
from apps.api.app.services.events import event_bus

router = APIRouter(prefix="/properties", tags=["Properties"])


def _serialize_property(r: PropertyRecord) -> dict[str, Any]:
    return {
        "id": r.id,
        "source_name": r.source_name,
        "source_record_id": r.source_record_id,
        "source_url": r.source_url,
        "country": r.country,
        "state": r.state,
        "city": r.city,
        "locality": r.locality,
        "postal_code": r.postal_code,
        "address": r.address,
        "latitude": r.latitude,
        "longitude": r.longitude,
        "property_type": r.property_type,
        "bedrooms": r.bedrooms,
        "bathrooms": r.bathrooms,
        "area_sqft": r.area_sqft,
        "original_area": r.original_area,
        "original_area_unit": r.original_area_unit,
        "property_age_years": r.property_age_years,
        "floor_number": r.floor_number,
        "total_floors": r.total_floors,
        "price_usd": r.price_usd,
        "original_price": r.original_price,
        "original_currency": r.original_currency,
        "price_per_sqft_usd": r.price_per_sqft_usd,
        "price_category": r.price_category,
        "transaction_date": r.transaction_date,
        "collected_at": r.collected_at,
        "quality_status": r.quality_status,
    }


def _serialize_saved(s: SavedProperty) -> dict[str, Any]:
    return {
        "id": s.id,
        "property_id": s.property_id,
        "prediction_id": s.prediction_id,
        "title": s.title,
        "notes": s.notes,
        "is_favorite": s.is_favorite,
        "country": s.country,
        "city": s.city,
        "locality": s.locality,
        "property_type": s.property_type,
        "bedrooms": s.bedrooms,
        "bathrooms": s.bathrooms,
        "area_sqft": s.area_sqft,
        "estimated_price_usd": s.estimated_price_usd,
        "listed_or_tx_price_usd": s.listed_or_tx_price_usd,
        "price_per_sqft_usd": s.price_per_sqft_usd,
        "source_url": s.source_url,
        "created_at": s.created_at.isoformat(),
        "updated_at": s.updated_at.isoformat(),
    }


@router.get("")
def list_properties(
    city: str | None = None,
    locality: str | None = None,
    country: str | None = None,
    property_type: str | None = None,
    min_price_usd: float | None = None,
    max_price_usd: float | None = None,
    min_bedrooms: int | None = None,
    search: str | None = None,
    limit: int = 24,
    offset: int = 0,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    limit = max(1, min(limit, 100))
    offset = max(0, offset)

    stmt = select(PropertyRecord)
    cnt_stmt = select(func.count()).select_from(PropertyRecord)

    filters = []
    if country:
        filters.append(func.lower(PropertyRecord.country) == country.strip().lower())
    if city:
        filters.append(func.lower(PropertyRecord.city) == city.strip().lower())
    if locality:
        filters.append(func.lower(PropertyRecord.locality).contains(locality.strip().lower()))
    if property_type:
        filters.append(PropertyRecord.property_type == property_type.strip().lower())
    if min_price_usd is not None:
        filters.append(PropertyRecord.price_usd >= min_price_usd)
    if max_price_usd is not None:
        filters.append(PropertyRecord.price_usd <= max_price_usd)
    if min_bedrooms is not None:
        filters.append(PropertyRecord.bedrooms >= min_bedrooms)
    if search:
        q = search.strip().lower()
        filters.append(
            or_(
                func.lower(PropertyRecord.locality).contains(q),
                func.lower(PropertyRecord.city).contains(q),
                func.lower(func.coalesce(PropertyRecord.address, "")).contains(q),
                func.lower(func.coalesce(PropertyRecord.postal_code, "")).contains(q),
            )
        )

    for flt in filters:
        stmt = stmt.where(flt)
        cnt_stmt = cnt_stmt.where(flt)

    total = db.scalar(cnt_stmt) or 0
    rows = db.scalars(stmt.order_by(desc(PropertyRecord.transaction_date)).offset(offset).limit(limit)).all()
    return {"items": [_serialize_property(r) for r in rows], "total": int(total)}


@router.get("/saved/list")
def list_saved_properties(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.scalars(
        select(SavedProperty)
        .where(SavedProperty.user_id == current_user.id)
        .order_by(desc(SavedProperty.updated_at))
    ).all()
    return {"items": [_serialize_saved(s) for s in rows], "total": len(rows)}


@router.post("", status_code=status.HTTP_201_CREATED)
def save_property(
    body: SavePropertyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    saved = SavedProperty(
        user_id=current_user.id,
        property_id=body.property_id,
        prediction_id=body.prediction_id,
        title=body.title.strip(),
        notes=body.notes,
        is_favorite=body.is_favorite,
        country=body.country,
        city=body.city,
        locality=body.locality,
        property_type=body.property_type,
        bedrooms=body.bedrooms,
        bathrooms=body.bathrooms,
        area_sqft=body.area_sqft,
        estimated_price_usd=body.estimated_price_usd,
        listed_or_tx_price_usd=body.listed_or_tx_price_usd,
        price_per_sqft_usd=body.price_per_sqft_usd,
        source_url=body.source_url,
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    event_bus.publish("property.saved", {"saved_id": saved.id, "city": saved.city})
    return _serialize_saved(saved)


@router.post("/{saved_id}/favorite")
def toggle_favorite(
    saved_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    saved = db.get(SavedProperty, saved_id)
    if not saved or saved.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved property not found.")
    saved.is_favorite = not saved.is_favorite
    db.commit()
    db.refresh(saved)
    event_bus.publish("property.saved", {"saved_id": saved.id, "is_favorite": saved.is_favorite})
    return _serialize_saved(saved)


@router.patch("/{saved_id}/notes")
def update_notes(
    saved_id: str,
    body: UpdateNotesRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    saved = db.get(SavedProperty, saved_id)
    if not saved or saved.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved property not found.")
    saved.notes = body.notes
    db.commit()
    db.refresh(saved)
    return _serialize_saved(saved)


@router.delete("/{saved_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_property(
    saved_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    saved = db.get(SavedProperty, saved_id)
    if not saved or saved.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved property not found.")
    db.delete(saved)
    db.commit()
    event_bus.publish("property.deleted", {"saved_id": saved_id})


@router.get("/{property_id}")
def get_property(property_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(PropertyRecord, property_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property record not found.")
    return _serialize_property(row)

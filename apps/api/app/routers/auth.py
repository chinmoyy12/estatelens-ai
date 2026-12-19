from __future__ import annotations

import json
from datetime import UTC, datetime

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.database import get_db
from apps.api.app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    rate_limiter,
    verify_password,
)
from apps.api.app.deps import get_current_user
from apps.api.app.models import (
    AuditEvent,
    Prediction,
    RefreshToken,
    SavedProperty,
    User,
    UserPreference,
)
from apps.api.app.schemas import (
    AuthResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UserPreferencesSchema,
    UserPreferencesUpdate,
    UserResponse,
)
from apps.api.app.services.events import event_bus

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _serialize_user(user: User) -> UserResponse:
    pref = user.preferences
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        created_at=user.created_at.isoformat(),
        preferences=UserPreferencesSchema(
            preferred_currency=pref.preferred_currency if pref else "USD",
            preferred_area_unit=(pref.preferred_area_unit if pref else "sqft"),  # type: ignore[arg-type]
            theme=(pref.theme if pref else "light"),  # type: ignore[arg-type]
            default_country=pref.default_country if pref else None,
            default_city=pref.default_city if pref else None,
            extension_auto_detect=pref.extension_auto_detect if pref else True,
            consent_analytics=pref.consent_analytics if pref else True,
        ),
    )


def _issue_tokens(db: Session, user: User) -> AuthResponse:
    access_token, expires_in = create_access_token(user.id, user.email)
    refresh_token, jti, expires_at = create_refresh_token(user.id)
    db.add(RefreshToken(user_id=user.id, jti=jti, expires_at=expires_at))
    db.commit()
    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=_serialize_user(user),
    )


def _check_auth_rate_limit(request: Request) -> None:
    settings = get_settings()
    ip = request.client.host if request.client else "unknown"
    allowed, retry_after = rate_limiter.is_allowed(f"auth:{ip}", settings.AUTH_RATE_LIMIT_PER_MINUTE, 60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many authentication attempts. Try again in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    _check_auth_rate_limit(request)
    email = body.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = User(
        email=email,
        full_name=body.full_name.strip(),
        password_hash=hash_password(body.password),
    )
    user.preferences = UserPreference()
    db.add(user)
    db.flush()
    db.add(
        AuditEvent(
            user_id=user.id,
            event_type="user_registered",
            ip_address=request.client.host if request.client else None,
        )
    )
    db.commit()
    db.refresh(user)
    return _issue_tokens(db, user)


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    _check_auth_rate_limit(request)
    email = body.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    db.add(
        AuditEvent(
            user_id=user.id,
            event_type="user_login",
            ip_address=request.client.host if request.client else None,
        )
    )
    return _issue_tokens(db, user)


@router.post("/refresh", response_model=AuthResponse)
def refresh_tokens(body: RefreshRequest, db: Session = Depends(get_db)) -> AuthResponse:
    try:
        payload = decode_token(body.refresh_token, expected_type="refresh")
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token.") from exc

    jti = payload.get("jti")
    user_id = payload.get("sub")
    token_row = db.scalar(select(RefreshToken).where(RefreshToken.jti == jti))
    if not token_row or token_row.revoked:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token has been revoked.")

    exp = token_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=UTC)
    if exp < datetime.now(UTC):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")

    token_row.revoked = True
    return _issue_tokens(db, user)


@router.post("/logout")
def logout(body: RefreshRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        payload = decode_token(body.refresh_token, expected_type="refresh")
        jti = payload.get("jti")
        token_row = db.scalar(select(RefreshToken).where(RefreshToken.jti == jti))
        if token_row:
            token_row.revoked = True
            db.commit()
    except jwt.PyJWTError:
        pass
    return {"status": "logged_out"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return _serialize_user(current_user)


@router.put("/preferences", response_model=UserResponse)
def update_preferences(
    body: UserPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    pref = current_user.preferences
    if pref is None:
        pref = UserPreference(user_id=current_user.id)
        db.add(pref)

    for field, val in body.model_dump(exclude_none=True).items():
        if field == "preferred_currency":
            val = val.upper()
        setattr(pref, field, val)
    db.commit()
    db.refresh(current_user)
    event_bus.publish("preferences.updated", {"user_id": current_user.id})
    return _serialize_user(current_user)


@router.get("/export")
def export_my_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    saved = db.scalars(select(SavedProperty).where(SavedProperty.user_id == current_user.id)).all()
    preds = db.scalars(select(Prediction).where(Prediction.user_id == current_user.id)).all()
    return {
        "exported_at": datetime.now(UTC).isoformat(),
        "user": _serialize_user(current_user).model_dump(),
        "saved_properties": [
            {
                "id": s.id,
                "title": s.title,
                "city": s.city,
                "locality": s.locality,
                "area_sqft": s.area_sqft,
                "notes": s.notes,
                "created_at": s.created_at.isoformat(),
            }
            for s in saved
        ],
        "prediction_history": [json.loads(p.response_json) for p in preds],
    }


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    db.add(AuditEvent(user_id=current_user.id, event_type="account_deleted"))
    db.delete(current_user)
    db.commit()

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

PropertyType = Literal["apartment", "independent_house", "villa", "residential_plot", "other"]
AreaUnit = Literal["sqft", "sqm", "sqyd", "acres"]
FurnishingStatus = Literal["unfurnished", "semi_furnished", "fully_furnished", "unknown"]
PriceCategory = Literal["verified_transaction", "asking_price", "rental_price"]


class UserPreferencesSchema(BaseModel):
    preferred_currency: str = Field(default="USD", min_length=3, max_length=3)
    preferred_area_unit: AreaUnit = "sqft"
    theme: Literal["light", "dark", "system"] = "light"
    default_country: str | None = Field(default=None, max_length=80)
    default_city: str | None = Field(default=None, max_length=100)
    extension_auto_detect: bool = True
    consent_analytics: bool = True


class UserPreferencesUpdate(BaseModel):
    preferred_currency: str | None = Field(default=None, min_length=3, max_length=3)
    preferred_area_unit: AreaUnit | None = None
    theme: Literal["light", "dark", "system"] | None = None
    default_country: str | None = Field(default=None, max_length=80)
    default_city: str | None = Field(default=None, max_length=100)
    extension_auto_detect: bool | None = None
    consent_analytics: bool | None = None


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: EmailStr
    full_name: str
    is_active: bool
    created_at: str
    preferences: UserPreferencesSchema


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int
    user: UserResponse


class PredictionRequestSchema(BaseModel):
    country: str = Field(min_length=2, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    city: str = Field(min_length=2, max_length=100)
    locality: str = Field(min_length=1, max_length=160)
    postal_code: str | None = Field(default=None, max_length=24)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    property_type: PropertyType
    bedrooms: int | None = Field(default=None, ge=0, le=30)
    bathrooms: float | None = Field(default=None, ge=0.0, le=30.0)
    built_up_area: float | None = Field(default=None, gt=0.0, le=500000.0)
    carpet_area: float | None = Field(default=None, gt=0.0, le=500000.0)
    super_built_up_area: float | None = Field(default=None, gt=0.0, le=500000.0)
    area_unit: AreaUnit = "sqft"
    property_age_years: float | None = Field(default=None, ge=0.0, le=250.0)
    floor_number: int | None = Field(default=None, ge=-5, le=150)
    total_floors: int | None = Field(default=None, ge=1, le=180)
    furnishing_status: FurnishingStatus = "unknown"
    has_parking: bool | None = None
    has_balcony: bool | None = None
    has_lift: bool | None = None
    has_security: bool | None = None
    is_gated_community: bool | None = None
    amenities: list[str] = Field(default_factory=list, max_length=25)
    target_currency: str = Field(default="USD", min_length=3, max_length=3)
    valuation_date: str | None = Field(default=None, max_length=10)
    source_url: str | None = Field(default=None, max_length=500)
    source_platform: str | None = Field(default=None, max_length=60)

    @model_validator(mode="after")
    def _validate_area_and_floors(self) -> PredictionRequestSchema:
        if not any(v and v > 0 for v in (self.built_up_area, self.carpet_area, self.super_built_up_area)):
            raise ValueError("Provide at least one positive area measurement (built_up_area, carpet_area, or super_built_up_area)")
        if self.floor_number is not None and self.total_floors is not None and self.floor_number > self.total_floors:
            raise ValueError("floor_number cannot exceed total_floors")
        return self


class ComparePredictionsRequest(BaseModel):
    properties: list[PredictionRequestSchema] = Field(min_length=2, max_length=4)


class FeedbackRequest(BaseModel):
    reported_price: float = Field(gt=0.0, le=200_000_000.0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    price_category: PriceCategory = "asking_price"
    notes: str | None = Field(default=None, max_length=1000)


class SavePropertyRequest(BaseModel):
    property_id: str | None = Field(default=None, max_length=36)
    prediction_id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=2, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    is_favorite: bool = False
    country: str = Field(min_length=2, max_length=80)
    city: str = Field(min_length=2, max_length=100)
    locality: str = Field(min_length=1, max_length=160)
    property_type: PropertyType
    bedrooms: int | None = Field(default=None, ge=0, le=30)
    bathrooms: float | None = Field(default=None, ge=0.0, le=30.0)
    area_sqft: float = Field(gt=0.0, le=500000.0)
    estimated_price_usd: float | None = Field(default=None, gt=0.0)
    listed_or_tx_price_usd: float | None = Field(default=None, gt=0.0)
    price_per_sqft_usd: float | None = Field(default=None, gt=0.0)
    source_url: str | None = Field(default=None, max_length=500)


class UpdateNotesRequest(BaseModel):
    notes: str = Field(max_length=2000)


class InvestmentRequestSchema(BaseModel):
    purchase_price: float = Field(gt=0.0, le=500_000_000.0)
    down_payment_pct: float = Field(default=20.0, ge=0.0, le=100.0)
    annual_interest_rate_pct: float = Field(default=6.5, ge=0.0, le=30.0)
    loan_term_years: int = Field(default=25, ge=1, le=40)
    monthly_rent: float = Field(ge=0.0, le=5_000_000.0)
    vacancy_rate_pct: float = Field(default=5.0, ge=0.0, le=100.0)
    annual_property_tax: float | None = Field(default=None, ge=0.0)
    annual_maintenance: float | None = Field(default=None, ge=0.0)
    annual_insurance: float | None = Field(default=None, ge=0.0)
    management_fee_pct: float = Field(default=6.0, ge=0.0, le=50.0)
    renovation_cost: float = Field(default=0.0, ge=0.0)
    assumed_renovation_uplift: float = Field(default=0.0, ge=0.0)
    annual_appreciation_pct: float = Field(default=3.0, ge=-20.0, le=30.0)
    holding_years: int = Field(default=10, ge=1, le=30)
    selling_cost_pct: float = Field(default=5.0, ge=0.0, le=20.0)
    discount_rate_pct: float = Field(default=7.0, ge=0.0, le=30.0)


class CopilotChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    prediction_id: str | None = Field(default=None, max_length=36)
    city: str | None = Field(default=None, max_length=100)
    locality: str | None = Field(default=None, max_length=160)


class PortfolioCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)


class PortfolioItemCreateRequest(BaseModel):
    saved_property_id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=2, max_length=160)
    country: str = Field(min_length=2, max_length=80)
    city: str = Field(min_length=2, max_length=100)
    locality: str = Field(min_length=1, max_length=160)
    property_type: PropertyType = "apartment"
    area_sqft: float = Field(gt=0.0, le=500000.0)
    estimated_value_usd: float = Field(gt=0.0)
    purchase_price_usd: float = Field(gt=0.0)
    monthly_rent_usd: float = Field(default=0.0, ge=0.0)
    annual_expenses_usd: float = Field(default=0.0, ge=0.0)


class ReviewCreateRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=255)
    reviewer_notes: str | None = Field(default=None, max_length=2000)
    revised_price_usd: float | None = Field(default=None, gt=0.0)
    status: Literal["pending_review", "approved", "adjusted", "flagged_ood"] = "pending_review"


class CircleRateCompareRequest(BaseModel):
    city: str = Field(min_length=2, max_length=100)
    area_value: float = Field(gt=0.0)
    area_unit: str = Field(default="sqft", max_length=24)
    official_circle_rate_inr_per_sqft: float = Field(gt=0.0)
    asking_or_market_price_inr: float = Field(gt=0.0)
    urban_rural: str = Field(default="Urban Municipal", max_length=60)

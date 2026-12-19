from __future__ import annotations

from typing import Final

# Reference FX rates to USD (documented static reference snapshot for cross-market normalization)
FX_TO_USD: Final[dict[str, float]] = {
    "USD": 1.0,
    "SGD": 0.745,
    "EUR": 1.085,
    "GBP": 1.27,
    "INR": 0.0119,
    "CAD": 0.73,
    "AUD": 0.65,
}

USD_TO_CURRENCY: Final[dict[str, float]] = {
    code: round(1.0 / rate, 6) for code, rate in FX_TO_USD.items()
}

AREA_TO_SQFT: Final[dict[str, float]] = {
    "sqft": 1.0,
    "sq ft": 1.0,
    "square feet": 1.0,
    "sqm": 10.7639104,
    "sq m": 10.7639104,
    "m2": 10.7639104,
    "square metres": 10.7639104,
    "square meters": 10.7639104,
    "sqyd": 9.0,
    "sq yd": 9.0,
    "square yards": 9.0,
    "acres": 43560.0,
    "acre": 43560.0,
}

CANONICAL_AREA_UNIT: Final[dict[str, str]] = {
    "sqft": "sqft",
    "sq ft": "sqft",
    "square feet": "sqft",
    "sqm": "sqm",
    "sq m": "sqm",
    "m2": "sqm",
    "square metres": "sqm",
    "square meters": "sqm",
    "sqyd": "sqyd",
    "sq yd": "sqyd",
    "square yards": "sqyd",
    "acres": "acres",
    "acre": "acres",
}


def normalize_area_to_sqft(value: float | None, unit: str | None) -> tuple[float | None, str | None]:
    """Convert an area value to square feet. Never assumes an unknown unit is sqft."""
    if value is None or value <= 0:
        return None, None
    if not unit or not isinstance(unit, str):
        return None, None
    key = unit.strip().lower()
    if key not in AREA_TO_SQFT:
        return None, None
    return float(value) * AREA_TO_SQFT[key], CANONICAL_AREA_UNIT[key]


def normalize_price_to_usd(amount: float | None, currency: str | None) -> tuple[float | None, str | None]:
    """Normalize a monetary price to USD using documented reference rates."""
    if amount is None or amount <= 0 or not currency:
        return None, None
    code = currency.strip().upper()
    if code not in FX_TO_USD:
        return None, None
    return float(amount) * FX_TO_USD[code], code


def convert_usd_to_currency(amount_usd: float, target_currency: str) -> tuple[float, float, str]:
    """Convert USD back to a target currency. Returns (converted_amount, fx_rate, currency_code)."""
    code = (target_currency or "USD").strip().upper()
    if code not in USD_TO_CURRENCY:
        code = "USD"
    rate = USD_TO_CURRENCY[code]
    return float(amount_usd) * rate, rate, code


def normalize_property_type(raw_type: str | None) -> str | None:
    """Normalize raw source property classifications into canonical EstateLens categories."""
    if not raw_type:
        return None
    val = raw_type.strip().lower()
    if val in {"apartment", "flat", "condo", "coop", "co-op", "hdb", "appartement"}:
        return "apartment"
    if val in {"independent_house", "house", "maison", "single_family", "townhouse", "duplex"}:
        return "independent_house"
    if val in {"villa", "mansion", "bungalow"}:
        return "villa"
    if val in {"residential_plot", "land", "plot", "vacant_residential_land"}:
        return "residential_plot"

    # NYC DOF building class categories
    if any(k in val for k in ("condo", "coop", "walkup apartments", "elevator apartments")):
        return "apartment"
    if any(k in val for k in ("one family", "two family", "three family", "family dwellings")):
        return "independent_house"
    if "residential" in val and "land" in val:
        return "residential_plot"

    # Reject obvious commercial/industrial/garage categories
    if any(k in val for k in ("office", "warehouse", "store", "factory", "garage", "hotel", "hospital", "theatre", "dependance", "local industriel")):
        return None

    return None

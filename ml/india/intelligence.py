from __future__ import annotations

from typing import Any

# Public documentation of official Indian digital land-record & registration ecosystems.
# EstateLens strictly avoids unauthorized scraping of state portals that require CAPTCHAs or citizen login.
INDIA_LAND_PORTAL_REGISTRY: list[dict[str, Any]] = [
    {
        "portal": "DILRMP / ULPIN (Bhu-Aadhaar)",
        "scope": "National (Dept. of Land Resources, Govt. of India)",
        "purpose": "14-digit Unique Land Parcel Identification Number & digitized cadastral mapping",
        "access_status": "Reference Metadata Only (No open unauthenticated bulk valuation API)",
        "url": "https://dolr.gov.in/",
    },
    {
        "portal": "NAKSHA (National Geospatial Knowledge-based Land Survey of Urban Habitations)",
        "scope": "Urban Local Bodies (Pilot cities across India)",
        "purpose": "High-resolution aerial/drone urban property parcel mapping",
        "access_status": "Public Pilot Announcements Only",
        "url": "https://dolr.gov.in/",
    },
    {
        "portal": "NGDRS (National Generic Document Registration System)",
        "scope": "Participating States & UTs (incl. Assam, Maharashtra, Punjab, Himachal Pradesh)",
        "purpose": "Online deed registration & state guidance-value/circle-rate schedules",
        "access_status": "Citizen Portal (Auth/CAPTCHA protected; users may import authorized CSV schedules)",
        "url": "https://ngdrs.gov.in/",
    },
    {
        "portal": "Assam Dharitree & NOC Portal",
        "scope": "Assam State (Revenue & Disaster Management Dept.)",
        "purpose": "Record of Rights (Jamabandi/Chitha) & Zonal Valuation lookup",
        "access_status": "Citizen Portal (Manual user lookup / authorized CSV upload supported)",
        "url": "https://revenueassam.nic.in/",
    },
]

# Documented indicative urban reference bands (strictly labeled as user-configurable/indicative reference schedules, NOT official real-time deeds)
INDICATIVE_CIRCLE_RATE_SCHEDULES: list[dict[str, Any]] = [
    {
        "state": "Assam",
        "district": "Kamrup Metropolitan",
        "city": "Guwahati",
        "locality": "GS Road / Zoo Road (Urban Commercial-Residential)",
        "urban_rural": "Urban Municipal",
        "effective_note": "Indicative Reference Band (Verify latest Kamrup Metro Zonal Valuation on revenueassam.nic.in)",
        "circle_rate_inr_per_sqft": 4200,
    },
    {
        "state": "Assam",
        "district": "Kamrup Metropolitan",
        "city": "Guwahati",
        "locality": "Beltola / Six Mile (Urban Residential)",
        "urban_rural": "Urban Municipal",
        "effective_note": "Indicative Reference Band (Verify latest Kamrup Metro Zonal Valuation)",
        "circle_rate_inr_per_sqft": 3400,
    },
    {
        "state": "Maharashtra",
        "district": "Mumbai Suburban",
        "city": "Mumbai",
        "locality": "Bandra West (Ready Reckoner Zone)",
        "urban_rural": "Urban Municipal",
        "effective_note": "Indicative Reference Band (Verify latest IGR Maharashtra Ready Reckoner)",
        "circle_rate_inr_per_sqft": 32500,
    },
    {
        "state": "Karnataka",
        "district": "Bengaluru Urban",
        "city": "Bengaluru",
        "locality": "Indiranagar (Guidance Value Zone)",
        "urban_rural": "Urban Municipal",
        "effective_note": "Indicative Reference Band (Verify latest Kaveri Online Guidance Value)",
        "circle_rate_inr_per_sqft": 12500,
    },
    {
        "state": "Delhi",
        "district": "South Delhi",
        "city": "New Delhi",
        "locality": "Category A Colony (Circle Rate)",
        "urban_rural": "Urban Municipal",
        "effective_note": "Indicative Reference Band (Verify Delhi Revenue Dept. Circle Rate)",
        "circle_rate_inr_per_sqft": 24000,
    },
]

# Regional Indian area units to sq ft (Assam & standard regional conventions documented transparently)
INDIA_REGIONAL_UNITS_TO_SQFT: dict[str, dict[str, Any]] = {
    "sqft": {"factor": 1.0, "note": "Standard Square Foot"},
    "sqm": {"factor": 10.7639104, "note": "Metric Square Metre"},
    "sqyd": {"factor": 9.0, "note": "Square Yard (Gaj)"},
    "acres": {"factor": 43560.0, "note": "Standard Acre"},
    "bigha_assam": {"factor": 14400.0, "note": "Assam / Bengal Standard Bigha (14,400 sq ft = 5 Katha)"},
    "katha_assam": {"factor": 2880.0, "note": "Assam Standard Katha (2,880 sq ft = 20 Lecha)"},
    "lecha_assam": {"factor": 144.0, "note": "Assam Lecha (144 sq ft)"},
    "cent": {"factor": 435.6, "note": "South India Cent (1/100th Acre)"},
}


def format_inr_indian(amount_inr: float) -> str:
    if amount_inr >= 1e7:
        return f"₹{amount_inr / 1e7:.2f} Cr"
    if amount_inr >= 1e5:
        return f"₹{amount_inr / 1e5:.2f} L"
    return f"₹{amount_inr:,.0f}"


def compare_circle_rate(
    city: str,
    area_value: float,
    area_unit: str,
    official_circle_rate_inr_per_sqft: float,
    asking_or_market_price_inr: float,
    urban_rural: str = "Urban Municipal",
) -> dict[str, Any]:
    unit_info = INDIA_REGIONAL_UNITS_TO_SQFT.get(area_unit.lower())
    if not unit_info:
        raise ValueError(f"Unsupported unit '{area_unit}'.")
    area_sqft = float(area_value) * float(unit_info["factor"])
    circle_total_inr = area_sqft * float(official_circle_rate_inr_per_sqft)
    market_ppsf_inr = float(asking_or_market_price_inr) / max(1.0, area_sqft)
    premium_pct = ((market_ppsf_inr - official_circle_rate_inr_per_sqft) / max(1.0, official_circle_rate_inr_per_sqft)) * 100.0

    return {
        "city": city,
        "urban_rural": urban_rural,
        "area_sqft": round(area_sqft, 2),
        "area_conversion_note": unit_info["note"],
        "circle_rate_inr_per_sqft": round(official_circle_rate_inr_per_sqft, 2),
        "circle_baseline_total_inr": round(circle_total_inr, 2),
        "circle_baseline_formatted": format_inr_indian(circle_total_inr),
        "asking_or_market_price_inr": round(asking_or_market_price_inr, 2),
        "asking_or_market_formatted": format_inr_indian(asking_or_market_price_inr),
        "market_ppsf_inr": round(market_ppsf_inr, 2),
        "deviation_vs_circle_pct": round(premium_pct, 2),
        "ml_model_coverage_note": (
            f"Note: EstateLens's trained global transaction model covers NYC, Singapore, and France; "
            f"Indian regional transaction models require an authorized local dataset (via CSV import) before ML activation for {city}."
        ),
        "disclaimer": "Circle rates / guidance values are statutory stamp-duty minimums, NOT guaranteed market transaction prices.",
    }

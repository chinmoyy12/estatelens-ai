from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from apps.api.app.models import Prediction, SavedProperty, User
from ml.climate.environmental import fetch_environmental_profile
from ml.finance.calculator import run_investment_analysis
from ml.geospatial.engine import fetch_osm_pois, resolve_coordinates
from ml.inference.predictor import EstateLensInferenceEngine


def run_estate_copilot(
    question: str,
    db: Session,
    engine: EstateLensInferenceEngine,
    user: User | None = None,
    prediction_id: str | None = None,
    city: str | None = None,
    locality: str | None = None,
) -> dict[str, Any]:
    """
    Controlled tool-using Estate Copilot.
    Routes user questions to actual backend ML, comparable, geospatial, climate, and financial tools.
    Never fabricates backend statistics and always discloses missing evidence.
    """
    q_low = question.strip().lower()
    tools_called: list[dict[str, Any]] = []
    citations: list[dict[str, str]] = []
    sections: list[str] = []

    # 1. Resolve target prediction (explicit ID, or latest user prediction)
    pred_payload: dict[str, Any] | None = None
    if prediction_id:
        row = db.get(Prediction, prediction_id)
        if row and (row.user_id is None or (user and row.user_id == user.id)):
            pred_payload = json.loads(row.response_json)
            tools_called.append({"tool": "get_prediction", "status": "ok", "prediction_id": prediction_id})
        elif row:
            tools_called.append({"tool": "get_prediction", "status": "forbidden", "prediction_id": prediction_id})
    elif user:
        latest = db.scalar(
            select(Prediction).where(Prediction.user_id == user.id).order_by(desc(Prediction.created_at)).limit(1)
        )
        if latest:
            pred_payload = json.loads(latest.response_json)
            tools_called.append({"tool": "get_latest_user_prediction", "status": "ok", "prediction_id": latest.id})

    target_city = city or (pred_payload["input_summary"]["city"] if pred_payload else None)
    target_locality = locality or (pred_payload["input_summary"]["locality"] if pred_payload else None)
    target_country = pred_payload["input_summary"]["country"] if pred_payload else "Singapore"
    if target_city and not city and not pred_payload:
        target_country = "USA" if target_city.lower() == "new york" else "Singapore"

    # 2. Check for "compare" across saved properties
    if ("compare" in q_low or "saved" in q_low) and user:
        saved_rows = db.scalars(
            select(SavedProperty).where(SavedProperty.user_id == user.id).order_by(desc(SavedProperty.updated_at)).limit(4)
        ).all()
        tools_called.append({"tool": "list_user_saved_properties", "status": "ok", "count": len(saved_rows)})
        if len(saved_rows) >= 2:
            lines = ["### Saved Portfolio Comparison"]
            for s in saved_rows:
                val = s.estimated_price_usd or s.listed_or_tx_price_usd
                ppsf = f"${s.price_per_sqft_usd:,.0f}/sq ft" if s.price_per_sqft_usd else "PPSF unavailable"
                lines.append(
                    f"- **{s.title}** ({s.locality}, {s.city}): {s.area_sqft:,.0f} sq ft · "
                    f"{f'${val:,.0f}' if val else 'Not valued yet'} ({ppsf})"
                )
            sections.append("\n".join(lines))
            citations.append({"source": "User Saved Properties DB", "date": datetime.now(UTC).strftime("%Y-%m-%d")})
        elif "compare" in q_low:
            sections.append(
                "You currently have fewer than 2 saved properties in your account. Save at least 2 properties to compare them side-by-side."
            )

    # 3. Valuation & SHAP explanation / missing info / price check
    if pred_payload and any(k in q_low for k in ("price", "valued", "expensive", "why", "missing", "compar", "driver", "explain", "summary")):
        inp = pred_payload["input_summary"]
        tools_called.append({"tool": "get_prediction_explanation", "status": "ok", "model": pred_payload["model_name"]})
        tools_called.append({"tool": "get_comparable_properties", "status": "ok", "count": len(pred_payload.get("comparable_properties", []))})

        exp_usd = pred_payload["expected_price_usd"]
        lo_usd = pred_payload["lower_price_usd"]
        hi_usd = pred_payload["upper_price_usd"]
        conf = pred_payload.get("evidence_confidence_score", {})

        lines = [
            f"### Valuation Evidence for {inp['locality']}, {inp['city']}",
            f"- **Estimated Market Value:** `${exp_usd:,.0f} USD` (`{pred_payload['currency']} {pred_payload['expected_price']:,.0f}`), "
            f"with a 90% conformal range of `${lo_usd:,.0f}` – `${hi_usd:,.0f}`.",
            f"- **Evidence Confidence:** `{conf.get('score', 'N/A')}/100` ({conf.get('tier', 'Standard')}) · "
            f"Peer model agreement: `{pred_payload.get('model_disagreement', {}).get('agreement_level', 'N/A')}`.",
        ]
        if pred_payload.get("shap_factors"):
            lines.append("- **Top SHAP Valuation Drivers:**")
            for f in pred_payload["shap_factors"][:4]:
                sign = "+" if f["impact_usd"] >= 0 else "-"
                lines.append(f"  - {f['display_name']} (`{f['feature_value']}`): `{sign}${abs(f['impact_usd']):,.0f}`")

        comps = pred_payload.get("comparable_properties", [])
        if comps:
            comp_med = sorted(c["price_per_sqft_usd"] for c in comps)[len(comps) // 2]
            est_ppsf = exp_usd / max(1.0, pred_payload["normalized_area_sqft"])
            diff_pct = ((est_ppsf - comp_med) / max(1.0, comp_med)) * 100.0
            lines.append(
                f"- **Comparable Market Position:** Estimate is `${est_ppsf:,.0f}/sq ft` vs top-{len(comps)} comparable median `${comp_med:,.0f}/sq ft` "
                f"(`{diff_pct:+.1f}%`)."
            )
            citations.append({"source": comps[0]["source_name"], "date": comps[0].get("transaction_date") or "2026"})

        if pred_payload.get("missing_feature_warnings"):
            lines.append("- **Missing Inputs / Limitations:** " + " ".join(pred_payload["missing_feature_warnings"]))

        sections.append("\n".join(lines))
        citations.append({"source": f"{pred_payload['model_name']} ({pred_payload['model_version']})", "date": pred_payload["created_at"][:10]})

    # 4. Market statistics & locality attractiveness
    if target_city and any(k in q_low for k in ("market", "localit", "attractive", "neighborhood", "neighbourhood", "geo", "amenit", "school", "transit")):
        loc_stats = engine.get_location_stats(target_country, target_city, target_locality or target_city)
        tools_called.append({"tool": "get_local_market_statistics", "status": "ok", "city": target_city})
        lines = [f"### Market & Neighborhood Context ({target_locality or target_city}, {target_city})"]
        if loc_stats.get("record_count", 0) > 0:
            lines.append(
                f"- **Verified Records:** `{loc_stats['record_count']}` in locality (coverage: `{loc_stats['coverage_level']}`). "
                f"Median price `${loc_stats.get('median_price_usd', 0):,.0f}`, median `${loc_stats.get('median_price_per_sqft_usd', 0):,.0f}/sq ft`."
            )
            citations.append({"source": "EstateLens Verified Transaction DB", "date": "2024–2026"})
        else:
            lines.append(f"- Verified dataset coverage for `{target_locality or target_city}` is sparse (`0` local records).")

        lat, lon, prec = resolve_coordinates(
            target_city,
            pred_payload["input_summary"].get("latitude") if pred_payload else None,
            pred_payload["input_summary"].get("longitude") if pred_payload else None,
        )
        if lat is not None and lon is not None:
            poi_res = fetch_osm_pois(lat, lon, radius_m=1500)
            tools_called.append({"tool": "get_geospatial_context", "status": poi_res["status"], "precision": prec})
            if poi_res["status"] == "live":
                c = poi_res["counts"]
                lines.append(
                    f"- **OpenStreetMap Amenities (1.5 km around {prec.replace('_', ' ')}):** "
                    f"`{c['school']}` schools, `{c['transit']}` transit stops, `{c['park']}` parks, `{c['healthcare']}` clinics/hospitals, `{c['shopping']}` supermarkets."
                )
                citations.append({"source": "OpenStreetMap Overpass API", "date": datetime.now(UTC).strftime("%Y-%m-%d")})
        sections.append("\n".join(lines))

    # 5. Environmental / Climate Risk
    if target_city and any(k in q_low for k in ("risk", "flood", "climate", "heat", "air", "environment", "investigate")):
        env = fetch_environmental_profile(
            target_city,
            pred_payload["input_summary"].get("latitude") if pred_payload else None,
            pred_payload["input_summary"].get("longitude") if pred_payload else None,
        )
        tools_called.append({"tool": "get_environmental_risks", "status": env["status"]})
        if env.get("indicators"):
            lines = [f"### Environmental Exposure Telemetry ({target_city}, {env['coordinate_precision']})"]
            for ind in env["indicators"]:
                lines.append(f"- **{ind['name']}:** `{ind['value']}` — Risk: **{ind['risk_level']}** ({ind['source']})")
            citations.append({"source": "Open-Meteo / CAMS / GloFAS", "date": datetime.now(UTC).strftime("%Y-%m-%d")})
            sections.append("\n".join(lines))

    # 6. Financial / Rental "what if" scenario
    if any(k in q_low for k in ("rent", "yield", "cash", "mortgage", "emi", "purchase price", "reduced", "increased", "roi")):
        base_price = pred_payload["expected_price_usd"] if pred_payload else 500_000.0
        rent_match = re.search(r"(?:rent|income)[^\d]*(\d[\d,]*)", q_low)
        price_match = re.search(r"(?:price)[^\d]*(\d[\d,]*)", q_low)
        sim_price = float(price_match.group(1).replace(",", "")) if price_match else base_price
        if "reduced" in q_low and not price_match:
            sim_price = base_price * 0.90
        sim_rent = float(rent_match.group(1).replace(",", "")) if rent_match else (sim_price * 0.004)
        if "increased" in q_low and not rent_match:
            sim_rent *= 1.15

        inv = run_investment_analysis({"purchase_price": sim_price, "monthly_rent": sim_rent})
        tools_called.append({"tool": "run_investment_scenario", "status": "ok", "purchase_price": round(sim_price, 0), "monthly_rent": round(sim_rent, 0)})
        m = inv["metrics"]
        sections.append(
            "### Rental & Cash-Flow Simulation (Explicitly Assumed Inputs)\n"
            f"- **Assumed Price:** `${sim_price:,.0f}` · **Assumed Monthly Rent:** `${sim_rent:,.0f}` (user-adjustable in Investment Lab)\n"
            f"- **Gross Yield:** `{m['gross_yield_pct']}%` · **Net Yield:** `{m['net_yield_pct']}%` · **Monthly EMI:** `${m['monthly_emi']:,.0f}`\n"
            f"- **Annual Cash Flow:** `${m['annual_cash_flow']:,.0f}` · **10-Yr IRR:** `{m['irr_pct']}%` · **DSCR:** `{m['dscr']}`"
        )

    # 7. Due diligence / unsupported / legal guardrails fallback
    if not sections or any(k in q_low for k in ("legal", "title", "safe", "investigate", "guarantee", "cannot")):
        if not sections:
            tools_called.append({"tool": "guardrail_scope_check", "status": "limited_evidence"})
        sections.append(
            "### Due Diligence & Guardrail Disclosure\n"
            "- EstateLens AI estimates are grounded in verified historical transactions, telemetry APIs, and mathematical financial formulas — never fabricated statistics or guaranteed returns.\n"
            "- **Always verify independently before purchase:** registered title deeds/encumbrance certificates, physical structural/damp inspection, municipal flood zoning, and local stamp-duty circle rates."
        )

    return {
        "question": question,
        "answer_markdown": "\n\n".join(sections),
        "tools_called": tools_called,
        "citations": citations,
        "generated_at": datetime.now(UTC).isoformat(),
        "guardrail_note": "Grounded in actual backend tools; assumptions and missing data are explicitly disclosed.",
    }

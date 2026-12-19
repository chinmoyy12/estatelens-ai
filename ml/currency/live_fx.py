from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

import httpx

logger = logging.getLogger("estatelens.fx")

_FX_CACHE: dict[str, Any] = {"ts": 0.0, "payload": None}
_FX_TTL_SEC = 900.0

_REFERENCE_RATES_USD: dict[str, float] = {
    "USD": 1.0,
    "EUR": 0.92,
    "SGD": 1.34,
    "INR": 84.5,
    "GBP": 0.79,
    "AED": 3.6725,
}


def get_live_fx_rates(force_refresh: bool = False) -> dict[str, Any]:
    """Fetch real-time daily FX rates from ECB / Frankfurter open API with TTL cache & transparent status."""
    now = time.monotonic()
    cached_payload = _FX_CACHE.get("payload")
    if not force_refresh and cached_payload and (now - float(_FX_CACHE.get("ts", 0.0))) < _FX_TTL_SEC:
        return {**cached_payload, "status": "cached"}

    endpoints = [
        "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,SGD,INR,GBP",
        "https://api.frankfurter.app/latest?from=USD&to=EUR,SGD,INR,GBP",
    ]
    for url in endpoints:
        try:
            with httpx.Client(timeout=6.0, headers={"User-Agent": "EstateLensAI/1.0"}) as client:
                resp = client.get(url)
                resp.raise_for_status()
                body = resp.json()
            raw_rates = body.get("rates", {})
            rates: dict[str, float] = {
                "USD": 1.0,
                "EUR": round(float(raw_rates.get("EUR", _REFERENCE_RATES_USD["EUR"])), 4),
                "SGD": round(float(raw_rates.get("SGD", _REFERENCE_RATES_USD["SGD"])), 4),
                "INR": round(float(raw_rates.get("INR", _REFERENCE_RATES_USD["INR"])), 4),
                "GBP": round(float(raw_rates.get("GBP", _REFERENCE_RATES_USD["GBP"])), 4),
                "AED": 3.6725,  # CBUAE fixed USD/AED peg
            }
            payload = {
                "base": "USD",
                "status": "live",
                "source": f"European Central Bank via {url.split('/')[2]} (+ CBUAE AED peg)",
                "as_of_date": str(body.get("date") or datetime.now(UTC).strftime("%Y-%m-%d")),
                "fetched_at": datetime.now(UTC).isoformat(),
                "rates": rates,
            }
            _FX_CACHE["ts"] = now
            _FX_CACHE["payload"] = payload
            return payload
        except Exception as exc:
            logger.debug("Live FX fetch failed for %s: %s", url, exc)
            continue

    if cached_payload:
        return {**cached_payload, "status": "stale_cache"}

    return {
        "base": "USD",
        "status": "offline_reference",
        "source": "Static reference fallback (live ECB Frankfurter API unreachable)",
        "as_of_date": datetime.now(UTC).strftime("%Y-%m-%d"),
        "fetched_at": datetime.now(UTC).isoformat(),
        "rates": dict(_REFERENCE_RATES_USD),
    }

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test_estatelens_api.db"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-estatelens-integration-suite-64chars-min"  # noqa: S105

from apps.api.app.core.database import Base, engine
from apps.api.app.core.security import rate_limiter
from apps.api.app.main import app


@pytest.fixture(scope="module")
def client() -> Generator[TestClient, None, None]:
    db_file = Path("test_estatelens_api.db")
    if db_file.exists():
        db_file.unlink()
    Base.metadata.create_all(bind=engine)
    rate_limiter.reset()
    with TestClient(app) as tc:
        yield tc
    engine.dispose()
    for suffix in ("", "-wal", "-shm"):
        p = Path(f"test_estatelens_api.db{suffix}")
        if p.exists():
            p.unlink()


def test_health_and_models_ready(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is True

    perf = client.get("/api/v1/models/performance")
    assert perf.status_code == 200
    pdata = perf.json()
    assert pdata["test_metrics"]["mae_usd"] > 0
    assert len(pdata["candidate_comparison"]) >= 10


def test_auth_refresh_rotation_and_authorization_isolation(client: TestClient) -> None:
    # Register User A
    r1 = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Alice Investor", "email": "alice@test.dev", "password": "StrongPassword123!"},
    )
    assert r1.status_code == 201
    auth_a = r1.json()
    headers_a = {"Authorization": f"Bearer {auth_a['access_token']}"}

    # Refresh token rotation: old refresh token cannot be reused
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": auth_a["refresh_token"]})
    assert ref_res.status_code == 200
    reused = client.post("/api/v1/auth/refresh", json={"refresh_token": auth_a["refresh_token"]})
    assert reused.status_code == 401

    # Preferences update & persistence
    pref_res = client.put(
        "/api/v1/auth/preferences",
        headers=headers_a,
        json={"preferred_currency": "EUR", "preferred_area_unit": "sqm"},
    )
    assert pref_res.status_code == 200
    assert pref_res.json()["preferences"]["preferred_currency"] == "EUR"

    # Prediction as User A
    pred_res = client.post(
        "/api/v1/predictions",
        headers=headers_a,
        json={
            "country": "France",
            "city": "Paris",
            "locality": "Paris 15E Arrondissement",
            "property_type": "apartment",
            "built_up_area": 72,
            "area_unit": "sqm",
            "bedrooms": 2,
            "target_currency": "EUR",
        },
    )
    assert pred_res.status_code == 201
    pred = pred_res.json()
    pred_id = pred["id"]
    assert pred["currency"] == "EUR"
    assert pred["lower_price"] <= pred["expected_price"] <= pred["upper_price"]
    assert len(pred["shap_factors"]) > 0

    # PDF Export
    pdf_res = client.get(f"/api/v1/predictions/{pred_id}/export/pdf", headers=headers_a)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")

    # Save property as User A
    save_res = client.post(
        "/api/v1/properties",
        headers=headers_a,
        json={
            "prediction_id": pred_id,
            "title": "Paris 15e Flat",
            "country": "France",
            "city": "Paris",
            "locality": "Paris 15E Arrondissement",
            "property_type": "apartment",
            "area_sqft": pred["normalized_area_sqft"],
            "estimated_price_usd": pred["expected_price_usd"],
        },
    )
    assert save_res.status_code == 201
    saved_id = save_res.json()["id"]

    # Register User B and verify strict ownership isolation
    r2 = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Bob Other", "email": "bob@test.dev", "password": "StrongPassword123!"},
    )
    assert r2.status_code == 201
    headers_b = {"Authorization": f"Bearer {r2.json()['access_token']}"}

    assert client.get(f"/api/v1/predictions/{pred_id}", headers=headers_b).status_code == 403
    assert client.delete(f"/api/v1/properties/{saved_id}", headers=headers_b).status_code == 404

    # Export User A data & clean delete
    exp = client.get("/api/v1/auth/export", headers=headers_a)
    assert exp.status_code == 200
    assert len(exp.json()["saved_properties"]) == 1


def test_validation_analytics_and_csv_import(client: TestClient) -> None:
    # Invalid floor > total_floors
    bad = client.post(
        "/api/v1/predictions",
        json={
            "country": "USA",
            "city": "New York",
            "locality": "Brooklyn",
            "property_type": "apartment",
            "built_up_area": 1000,
            "area_unit": "sqft",
            "floor_number": 10,
            "total_floors": 5,
        },
    )
    assert bad.status_code == 422

    # Analytics endpoints
    ov = client.get("/api/v1/analytics/overview")
    assert ov.status_code == 200
    assert ov.json()["total_properties"] >= 5000

    mk = client.get("/api/v1/analytics/markets")
    assert mk.status_code == 200
    assert len(mk.json()["cities"]) >= 3

    dq = client.get("/api/v1/data/quality")
    assert dq.status_code == 200
    assert dq.json()["meets_5000_threshold"] is True


def test_nextgen_intelligence_governance_portfolio_and_copilot(client: TestClient) -> None:
    # 1. Register user for authenticated portfolio & governance tests
    reg = client.post(
        "/api/v1/auth/register",
        json={"full_name": "NextGen Evaluator", "email": "nextgen@test.dev", "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 2. Investment simulation
    inv = client.post(
        "/api/v1/finance/simulate",
        json={"purchase_price": 450000, "monthly_rent": 2600, "holding_years": 10},
    )
    assert inv.status_code == 200
    assert len(inv.json()["scenarios"]) == 7

    # 3. Document extraction
    doc = client.post(
        "/api/v1/documents/analyze",
        files={"file": ("lease.txt", b"Apartment 1100 sq ft priced at USD 500,000 dated 2026-05-01.", "text/plain")},
    )
    assert doc.status_code == 201
    assert doc.json()["page_count"] == 1

    # 4. Governance cards & DuckDB observatory
    mc = client.get("/api/v1/governance/model-card")
    assert mc.status_code == 200
    assert mc.json()["fairness_and_protected_attributes"]["protected_attributes_excluded"] is True
    assert client.get("/api/v1/governance/data-card").status_code == 200
    assert client.get("/api/v1/observatory/parquet").json()["status"] == "operational"

    # 5. Live multi-model lab & OOD prediction + human review escalation
    lab = client.post(
        "/api/v1/lab/compare-models",
        json={
            "country": "Singapore",
            "city": "Singapore",
            "locality": "Tampines",
            "property_type": "apartment",
            "built_up_area": 1000,
            "area_unit": "sqft",
        },
    )
    assert lab.status_code == 200
    assert len(lab.json()["models"]) >= 3

    ood_pred = client.post(
        "/api/v1/predictions",
        headers=headers,
        json={
            "country": "India",
            "city": "Guwahati",
            "locality": "Beltola",
            "property_type": "apartment",
            "built_up_area": 1200,
            "area_unit": "sqft",
        },
    )
    assert ood_pred.status_code == 201
    op = ood_pred.json()
    assert op["ood_assessment"]["is_ood"] is True
    assert op["review_required"] is True

    rev = client.post(
        f"/api/v1/governance/reviews/{op['id']}",
        headers=headers,
        json={"reason": "Out-of-distribution market check", "status": "flagged_ood"},
    )
    assert rev.status_code == 201

    # 6. Portfolio & India Circle Rate & Forecasting
    pf = client.post("/api/v1/portfolios", headers=headers, json={"name": "Core APAC"})
    assert pf.status_code == 201
    pid = pf.json()["id"]
    added = client.post(
        f"/api/v1/portfolios/{pid}/items",
        headers=headers,
        json={
            "title": "Tampines Flat",
            "country": "Singapore",
            "city": "Singapore",
            "locality": "Tampines",
            "property_type": "apartment",
            "area_sqft": 1000,
            "estimated_value_usd": 550000,
            "purchase_price_usd": 520000,
            "monthly_rent_usd": 2400,
            "annual_expenses_usd": 4500,
        },
    )
    assert added.status_code == 201
    assert added.json()["summary"]["property_count"] == 1

    cr = client.post(
        "/api/v1/india/circle-rate",
        json={
            "city": "Guwahati",
            "area_value": 1200,
            "area_unit": "sqft",
            "official_circle_rate_inr_per_sqft": 3400,
            "asking_or_market_price_inr": 5400000,
        },
    )
    assert cr.status_code == 200

    fc = client.get("/api/v1/forecasting/market?city=Singapore")
    assert fc.status_code == 200

    # 7. Grounded Estate Copilot
    cop = client.post(
        "/api/v1/copilot/chat",
        headers=headers,
        json={"question": "Why is my latest property priced this way and what is missing?", "prediction_id": op["id"]},
    )
    assert cop.status_code == 200
    assert len(cop.json()["tools_called"]) >= 2


def test_demo_checking_credentials_realtime_fx_and_online_sync(client: TestClient) -> None:
    # Seeded Checking / Demo Credentials must sign in out-of-the-box with pre-populated saved & portfolio items
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@estatelens.ai", "password": "EstateLens#2026!"},
    )
    assert login_res.status_code == 200
    auth_demo = login_res.json()
    demo_headers = {"Authorization": f"Bearer {auth_demo['access_token']}"}
    assert auth_demo["user"]["email"] == "demo@estatelens.ai"

    saved = client.get("/api/v1/properties/saved/list", headers=demo_headers)
    assert saved.status_code == 200
    assert saved.json()["total"] >= 2

    portfolios = client.get("/api/v1/portfolios", headers=demo_headers)
    assert portfolios.status_code == 200
    assert len(portfolios.json()["items"]) >= 1

    # Live FX endpoint
    fx = client.get("/api/v1/analytics/fx-rates")
    assert fx.status_code == 200
    fx_data = fx.json()
    assert fx_data["base"] == "USD"
    assert {"USD", "EUR", "SGD", "INR", "GBP", "AED"}.issubset(set(fx_data["rates"].keys()))

    # Public Guest Credentials must also sign in out-of-the-box
    guest_res = client.post(
        "/api/v1/auth/login",
        json={"email": "guest@estatelens.ai", "password": "GuestAccess#2026!"},
    )
    assert guest_res.status_code == 200
    assert guest_res.json()["user"]["email"] == "guest@estatelens.ai"

    # Online feed health probe & sync endpoint
    sync_res = client.post("/api/v1/data/sync-online", headers=demo_headers)
    assert sync_res.status_code == 200
    sdata = sync_res.json()
    assert sdata["total_usable_records"] >= 5000
    assert len(sdata["source_checks"]) == 3

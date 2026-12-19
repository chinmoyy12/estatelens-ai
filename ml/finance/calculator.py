from __future__ import annotations

from typing import Any


def _compute_irr(cash_flows: list[float]) -> float | None:
    """Compute Internal Rate of Return using bisection search over [-0.90, 2.0]."""
    def npv(rate: float) -> float:
        return sum(cf / ((1.0 + rate) ** t) for t, cf in enumerate(cash_flows))

    lo, hi = -0.85, 2.0
    f_lo, f_hi = npv(lo), npv(hi)
    if f_lo * f_hi > 0:
        return None
    for _ in range(80):
        mid = (lo + hi) / 2.0
        f_mid = npv(mid)
        if abs(f_mid) < 1e-6:
            return round(mid * 100.0, 2)
        if f_lo * f_mid < 0:
            hi, f_hi = mid, f_mid
        else:
            lo, f_lo = mid, f_mid
    return round(((lo + hi) / 2.0) * 100.0, 2)


def run_investment_analysis(params: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic, transparent real-estate investment & cash-flow simulator.
    All rental, tax, maintenance, and appreciation values are explicitly user-supplied assumptions.
    """
    purchase_price = float(params["purchase_price"])
    down_payment_pct = float(params.get("down_payment_pct", 20.0))
    interest_rate_pct = float(params.get("annual_interest_rate_pct", 6.5))
    loan_term_years = int(params.get("loan_term_years", 25))
    monthly_rent = float(params["monthly_rent"])
    vacancy_pct = float(params.get("vacancy_rate_pct", 5.0))
    annual_tax = float(params["annual_property_tax"]) if params.get("annual_property_tax") is not None else purchase_price * 0.01
    annual_maintenance = (
        float(params["annual_maintenance"]) if params.get("annual_maintenance") is not None else purchase_price * 0.008
    )
    annual_insurance = (
        float(params["annual_insurance"]) if params.get("annual_insurance") is not None else purchase_price * 0.003
    )
    mgmt_fee_pct = float(params.get("management_fee_pct", 6.0))
    renovation_cost = float(params.get("renovation_cost", 0.0))
    assumed_renovation_uplift = float(params.get("assumed_renovation_uplift", 0.0))
    annual_appreciation_pct = float(params.get("annual_appreciation_pct", 3.0))
    holding_years = int(params.get("holding_years", 10))
    selling_cost_pct = float(params.get("selling_cost_pct", 5.0))
    discount_rate_pct = float(params.get("discount_rate_pct", 7.0))

    down_payment = purchase_price * (down_payment_pct / 100.0)
    loan_amount = max(0.0, purchase_price - down_payment)
    monthly_rate = (interest_rate_pct / 100.0) / 12.0
    n_months = max(1, loan_term_years * 12)

    if loan_amount == 0:
        monthly_emi = 0.0
    elif monthly_rate == 0:
        monthly_emi = loan_amount / n_months
    else:
        monthly_emi = loan_amount * (monthly_rate * (1 + monthly_rate) ** n_months) / ((1 + monthly_rate) ** n_months - 1)

    annual_debt_service = monthly_emi * 12.0
    gross_annual_rent = monthly_rent * 12.0
    effective_annual_rent = gross_annual_rent * (1.0 - vacancy_pct / 100.0)
    mgmt_cost = effective_annual_rent * (mgmt_fee_pct / 100.0)
    operating_expenses = annual_tax + annual_maintenance + annual_insurance + mgmt_cost
    noi = effective_annual_rent - operating_expenses
    annual_cash_flow = noi - annual_debt_service

    initial_cash_invested = down_payment + renovation_cost
    gross_yield_pct = (gross_annual_rent / purchase_price) * 100.0
    net_yield_pct = (noi / purchase_price) * 100.0
    cash_on_cash_pct = (annual_cash_flow / max(1.0, initial_cash_invested)) * 100.0
    dscr = (noi / annual_debt_service) if annual_debt_service > 0 else None
    payback_years = (initial_cash_invested / annual_cash_flow) if annual_cash_flow > 0 else None
    break_even_occupancy_pct = ((operating_expenses + annual_debt_service) / max(1.0, gross_annual_rent)) * 100.0

    # Multi-year projection & IRR/NPV
    yearly_schedule = []
    cash_flows_for_irr = [-initial_cash_invested]
    remaining_balance = loan_amount
    base_val = purchase_price + assumed_renovation_uplift

    for yr in range(1, holding_years + 1):
        rent_y = effective_annual_rent * ((1.0 + 0.02) ** (yr - 1))
        exp_y = operating_expenses * ((1.0 + 0.025) ** (yr - 1))
        noi_y = rent_y - exp_y
        cf_y = noi_y - annual_debt_service

        # Amortize 12 months
        for _ in range(12):
            if remaining_balance > 0 and yr <= loan_term_years:
                interest_m = remaining_balance * monthly_rate
                principal_m = max(0.0, monthly_emi - interest_m)
                remaining_balance = max(0.0, remaining_balance - principal_m)

        prop_val_y = base_val * ((1.0 + annual_appreciation_pct / 100.0) ** yr)
        net_equity_y = prop_val_y - remaining_balance

        if yr == holding_years:
            net_sale_proceeds = prop_val_y * (1.0 - selling_cost_pct / 100.0) - remaining_balance
            cash_flows_for_irr.append(cf_y + net_sale_proceeds)
        else:
            cash_flows_for_irr.append(cf_y)

        yearly_schedule.append(
            {
                "year": yr,
                "effective_rent": round(rent_y, 2),
                "operating_expenses": round(exp_y, 2),
                "noi": round(noi_y, 2),
                "debt_service": round(annual_debt_service, 2),
                "net_cash_flow": round(cf_y, 2),
                "projected_property_value": round(prop_val_y, 2),
                "remaining_loan": round(remaining_balance, 2),
                "net_equity": round(net_equity_y, 2),
            }
        )

    disc = discount_rate_pct / 100.0
    npv = sum(cf / ((1.0 + disc) ** t) for t, cf in enumerate(cash_flows_for_irr))
    irr_pct = _compute_irr(cash_flows_for_irr)

    # 7 Scenario Stress Tests
    scenario_specs = [
        ("Base Case", {}),
        ("Optimistic (+10% Rent, +1% Growth)", {"monthly_rent": monthly_rent * 1.10, "annual_appreciation_pct": annual_appreciation_pct + 1.0}),
        ("Conservative (-10% Rent, +3% Vacancy)", {"monthly_rent": monthly_rent * 0.90, "vacancy_rate_pct": min(35.0, vacancy_pct + 3.0)}),
        ("High Interest (+2.0% Rate)", {"annual_interest_rate_pct": interest_rate_pct + 2.0}),
        ("Lower Rent (-20% Rent)", {"monthly_rent": monthly_rent * 0.80}),
        ("High Maintenance (+50% Maint)", {"annual_maintenance": annual_maintenance * 1.50}),
        ("Market Slowdown (0% Appreciation)", {"annual_appreciation_pct": 0.0}),
    ]
    scenarios = []
    if not params.get("_skip_scenarios"):
        for name, overrides in scenario_specs:
            sub_p = {**params, **overrides, "_skip_scenarios": True}
            res_s = run_investment_analysis(sub_p)
            scenarios.append(
                {
                    "scenario": name,
                    "monthly_emi": res_s["metrics"]["monthly_emi"],
                    "annual_cash_flow": res_s["metrics"]["annual_cash_flow"],
                    "net_yield_pct": res_s["metrics"]["net_yield_pct"],
                    "cash_on_cash_pct": res_s["metrics"]["cash_on_cash_pct"],
                    "irr_pct": res_s["metrics"]["irr_pct"],
                }
            )

    return {
        "metrics": {
            "purchase_price": round(purchase_price, 2),
            "down_payment": round(down_payment, 2),
            "loan_amount": round(loan_amount, 2),
            "monthly_emi": round(monthly_emi, 2),
            "gross_annual_rent": round(gross_annual_rent, 2),
            "effective_annual_rent": round(effective_annual_rent, 2),
            "operating_expenses": round(operating_expenses, 2),
            "noi": round(noi, 2),
            "annual_debt_service": round(annual_debt_service, 2),
            "annual_cash_flow": round(annual_cash_flow, 2),
            "gross_yield_pct": round(gross_yield_pct, 2),
            "net_yield_pct": round(net_yield_pct, 2),
            "cash_on_cash_pct": round(cash_on_cash_pct, 2),
            "dscr": round(dscr, 2) if dscr is not None else None,
            "payback_years": round(payback_years, 1) if payback_years is not None else None,
            "break_even_occupancy_pct": round(break_even_occupancy_pct, 1),
            "npv": round(npv, 2),
            "irr_pct": irr_pct,
        },
        "renovation_analysis": {
            "renovation_cost": round(renovation_cost, 2),
            "assumed_market_uplift": round(assumed_renovation_uplift, 2),
            "post_renovation_value": round(purchase_price + assumed_renovation_uplift, 2),
            "estimated_net_gain": round(assumed_renovation_uplift - renovation_cost, 2),
            "note": "Post-renovation uplift reflects user-supplied assumptions, not guaranteed resale recovery.",
        },
        "yearly_schedule": yearly_schedule,
        "scenarios": scenarios,
        "disclaimer": "Financial projections are deterministic calculations from user-supplied assumptions and do not constitute regulated investment advice.",
    }

import { useEffect, useState } from 'react';
import { Calculator, TrendingUp } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiClient } from '../lib/client';

const DEFAULT_FORM = {
  purchase_price: 550000,
  down_payment_pct: 20,
  annual_interest_rate_pct: 6.25,
  loan_term_years: 25,
  monthly_rent: 2800,
  vacancy_rate_pct: 5,
  annual_property_tax: 5500,
  annual_maintenance: 4000,
  annual_insurance: 1500,
  management_fee_pct: 6,
  renovation_cost: 25000,
  assumed_renovation_uplift: 40000,
  annual_appreciation_pct: 3.5,
  holding_years: 10,
  selling_cost_pct: 5,
  discount_rate_pct: 7,
};

export function InvestmentLabPage() {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [result, setResult] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);

  const runSim = async (payload = form) => {
    setLoading(true);
    try {
      const res = await apiClient.simulateInvestment(payload);
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void apiClient.simulateInvestment(DEFAULT_FORM).then(setResult).catch(() => undefined);
  }, []);

  const m = result?.metrics;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Real Estate Investment & Cash-Flow Lab</h1>
        <p className="text-sm text-slate-500">
          Reproducible yield, mortgage EMI, 10-year equity & cash-flow projection, IRR/NPV, 7 stress scenarios, and renovation ROI.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-4">
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Calculator className="h-4 w-4 text-teal-600" /> User-Defined Financial Assumptions
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              ['purchase_price', 'Purchase Price ($)'],
              ['down_payment_pct', 'Down Payment (%)'],
              ['annual_interest_rate_pct', 'Interest Rate (%)'],
              ['loan_term_years', 'Loan Term (Yrs)'],
              ['monthly_rent', 'Monthly Rent ($)'],
              ['vacancy_rate_pct', 'Vacancy (%)'],
              ['annual_property_tax', 'Annual Tax ($)'],
              ['annual_maintenance', 'Annual Maint. ($)'],
              ['renovation_cost', 'Renovation Cost ($)'],
              ['assumed_renovation_uplift', 'Assumed Uplift ($)'],
              ['annual_appreciation_pct', 'Appreciation (%/yr)'],
              ['holding_years', 'Holding Years'],
            ].map(([key, label]) => (
              <label key={key} className="grid min-w-0 gap-1">
                <span className="truncate font-medium text-slate-600 dark:text-slate-300">{label}</span>
                <input
                  type="number"
                  step="any"
                  aria-label={label}
                  value={form[key as keyof typeof form]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))}
                  className="w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void runSim()}
            disabled={loading}
            className="w-full rounded-lg bg-[#102A43] py-2.5 font-semibold text-white hover:bg-[#1E3A5F]"
          >
            {loading ? 'Calculating...' : 'Simulate Cash Flows & Scenarios'}
          </button>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-8">
          {m && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500">Gross / Net Yield</p>
                  <p className="mt-1 text-lg font-bold">
                    {m.gross_yield_pct}% / <span className="text-teal-700 dark:text-teal-400">{m.net_yield_pct}%</span>
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500">Monthly EMI / DSCR</p>
                  <p className="mt-1 text-lg font-bold">
                    ${m.monthly_emi.toLocaleString()} · {m.dscr ?? 'N/A'}x
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500">Annual Cash Flow</p>
                  <p className={`mt-1 text-lg font-bold ${m.annual_cash_flow >= 0 ? 'text-teal-700' : 'text-rose-600'}`}>
                    ${m.annual_cash_flow.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-400">CoC: {m.cash_on_cash_pct}%</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs text-slate-500">{form.holding_years}-Yr IRR / NPV</p>
                  <p className="mt-1 text-lg font-bold text-teal-700 dark:text-teal-400">
                    {m.irr_pct != null ? `${m.irr_pct}%` : 'N/A'}
                  </p>
                  <p className="text-[11px] text-slate-400">NPV: ${m.npv.toLocaleString()}</p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-teal-600" />
                    <h2 className="font-display text-base font-bold">Equity & Property Value Projection</h2>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#102A43]" /> Property Value
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]" /> Net Equity
                    </span>
                  </div>
                </div>
                <div className="mt-3 h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={224}>
                    <LineChart data={result.yearly_schedule} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
                      <XAxis dataKey="year" tickFormatter={(v) => `Yr ${v}`} tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => `$${v.toLocaleString()}`} />
                      <Line
                        type="monotone"
                        dataKey="projected_property_value"
                        name="Property Value"
                        stroke="#102A43"
                        strokeWidth={2}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="net_equity"
                        name="Net Equity"
                        stroke="#0F766E"
                        strokeWidth={2.5}
                        dot={{ r: 2.5 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-base font-bold">7-Scenario Stress Analysis & Renovation ROI</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Renovation Net Gain: <strong>${result.renovation_analysis.estimated_net_gain.toLocaleString()}</strong>{' '}
                  (Cost ${result.renovation_analysis.renovation_cost.toLocaleString()} vs Assumed Uplift ${result.renovation_analysis.assumed_market_uplift.toLocaleString()}).
                </p>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <th className="py-2 pr-3">Scenario</th>
                        <th className="py-2 pr-3">Monthly EMI</th>
                        <th className="py-2 pr-3">Annual Cash Flow</th>
                        <th className="py-2 pr-3">Net Yield</th>
                        <th className="py-2 pr-3">Cash-on-Cash</th>
                        <th className="py-2">IRR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.scenarios.map((s: Record<string, any>) => (
                        <tr key={s.scenario}>
                          <td className="py-2 pr-3 font-medium">{s.scenario}</td>
                          <td className="py-2 pr-3">${s.monthly_emi.toLocaleString()}</td>
                          <td className="py-2 pr-3">${s.annual_cash_flow.toLocaleString()}</td>
                          <td className="py-2 pr-3">{s.net_yield_pct}%</td>
                          <td className="py-2 pr-3">{s.cash_on_cash_pct}%</td>
                          <td className="py-2 font-semibold">{s.irr_pct != null ? `${s.irr_pct}%` : 'N/A'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">{result.disclaimer}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

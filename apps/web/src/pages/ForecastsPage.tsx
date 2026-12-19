import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, TrendingUp } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient } from '../lib/client';

export function ForecastsPage() {
  const [city, setCity] = useState('Singapore');

  const forecast = useQuery({
    queryKey: ['market-forecast', city],
    queryFn: () => apiClient.getMarketForecast({ city: city || undefined, horizon_months: 6 }),
  });

  const anomalies = useQuery({
    queryKey: ['market-anomalies', city],
    queryFn: () => apiClient.getMarketAnomalies({ city: city || undefined, limit: 20 }),
  });

  const f = forecast.data;
  const chartData = [
    ...(f?.history || []).map((h: Record<string, any>) => ({
      period: h.period,
      actual_ppsf: h.median_ppsf_usd,
    })),
    ...(f?.forecast || []).map((p: Record<string, any>) => ({
      period: p.period,
      forecast_ppsf: p.forecast_ppsf_usd,
      band: [p.lower_80_ppsf_usd, p.upper_80_ppsf_usd],
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Market Forecasting & Anomaly Detection</h1>
          <p className="text-sm text-slate-500">
            Rolling-origin backtested time-series models (ARIMA & Exponential Smoothing vs Naive) and MAD/IsolationForest outlier detection.
          </p>
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          aria-label="Forecast Market"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="Singapore">Singapore (HDB Resale)</option>
          <option value="New York">New York (DOF Rolling Sales)</option>
          <option value="Paris">Paris (Geo-DVF)</option>
          <option value="">All Combined Markets</option>
        </select>
      </div>

      {/* Forecast Chart + Backtest Comparison */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-teal-600" />
              <h2 className="font-display text-base font-bold">
                Verified Median $/SqFt History & 6-Month Projection ({city || 'Global'})
              </h2>
            </div>
            {f?.selected_model && (
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                Selected: {f.selected_model}
              </span>
            )}
          </div>

          {f?.status !== 'ready' ? (
            <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {f?.message || 'Loading forecasting series...'}
            </div>
          ) : (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                  <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="band" name="80% Forecast Band" fill="#14B8A6" fillOpacity={0.18} stroke="none" />
                  <Line type="monotone" dataKey="actual_ppsf" name="Actual Median $/sqft" stroke="#102A43" strokeWidth={2.5} dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="forecast_ppsf" name="Forecast $/sqft" stroke="#0F766E" strokeDasharray="5 5" strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
          {f?.disclaimer && <p className="mt-3 text-[11px] text-slate-500">{f.disclaimer}</p>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold">Rolling-Origin Backtest</h2>
          <p className="text-xs text-slate-500">Holdout error on latest observed months</p>
          <div className="mt-4 space-y-2.5 text-xs">
            {(f?.backtest_comparison || []).map((b: Record<string, any>) => (
              <div
                key={b.model}
                className={`rounded-lg border p-3 ${
                  b.model === f?.selected_model
                    ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/20'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <p className="font-semibold">{b.model}</p>
                <p className="text-slate-500">
                  MAE: <strong>${b.mae_ppsf}/sq ft</strong> · sMAPE: <strong>{b.smape_pct}%</strong>
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Anomaly Detection */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <h2 className="font-display text-base font-bold">Statistical Price & Specification Anomalies</h2>
          </div>
          <span className="text-xs text-slate-500">
            Scanned {anomalies.data?.scanned_records?.toLocaleString() ?? 0} records
          </span>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">{anomalies.data?.note}</p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3">Locality / City</th>
                <th className="py-2 pr-3">Area</th>
                <th className="py-2 pr-3">Price (USD)</th>
                <th className="py-2 pr-3">$/sq ft</th>
                <th className="py-2 pr-3">MAD Z-Score</th>
                <th className="py-2">Flag Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(anomalies.data?.anomalies || []).slice(0, 12).map((a: Record<string, any>) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-3 font-medium">
                    {a.locality}, {a.city}
                  </td>
                  <td className="py-2.5 pr-3">{Number(a.area_sqft).toLocaleString()} sq ft</td>
                  <td className="py-2.5 pr-3 font-semibold">${Number(a.price_usd).toLocaleString()}</td>
                  <td className="py-2.5 pr-3">${Number(a.price_per_sqft_usd).toLocaleString()}</td>
                  <td className="py-2.5 pr-3 font-mono">{a.robust_z_score}</td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">{a.reasons.join('; ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

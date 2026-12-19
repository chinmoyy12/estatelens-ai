import { useQuery } from '@tanstack/react-query';
import { formatCurrency } from '@estatelens/validation';
import { Activity, CheckCircle2, ShieldAlert } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiClient } from '../lib/client';

export function ModelIntelligencePage() {
  const perf = useQuery({
    queryKey: ['model-performance'],
    queryFn: () => apiClient.getModelPerformance(),
  });

  if (perf.isLoading) {
    return <div className="text-sm text-slate-500">Loading ML evaluation metrics...</div>;
  }

  const m = perf.data;
  if (!m) {
    return <div className="text-sm text-rose-600">Model performance report unavailable.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Model Intelligence & Governance</h1>
          <p className="text-sm text-slate-500">
            Reproducible group-disjoint evaluation across 11 candidate models, conformal uncertainty, and drift checks.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            m.drift_status.status === 'healthy'
              ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
              : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
          }`}
        >
          {m.drift_status.status === 'healthy' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
          Drift Monitor: {m.drift_status.status.toUpperCase()}
        </span>
      </div>

      {/* Untouched Test KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Selected Production Model</p>
          <p className="mt-1 font-display text-lg font-bold">{m.active_model_name}</p>
          <p className="text-[11px] text-slate-400">{m.active_model_version}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Untouched Test MAE</p>
          <p className="mt-1 font-display text-lg font-bold">{formatCurrency(m.test_metrics.mae_usd, 'USD')}</p>
          <p className="text-[11px] text-slate-400">Median AE: {formatCurrency(m.test_metrics.median_ae_usd, 'USD')}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Untouched Test RMSE</p>
          <p className="mt-1 font-display text-lg font-bold">{formatCurrency(m.test_metrics.rmse_usd, 'USD')}</p>
          <p className="text-[11px] text-slate-400">sMAPE: {m.test_metrics.smape_pct}%</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Test R² Score</p>
          <p className="mt-1 font-display text-lg font-bold">{m.test_metrics.r2.toFixed(4)}</p>
          <p className="text-[11px] text-slate-400">
            Splits: {m.train_size.toLocaleString()} / {m.validation_size.toLocaleString()} / {m.test_size.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">90% Conformal Coverage</p>
          <p className="mt-1 font-display text-lg font-bold text-teal-700 dark:text-teal-400">
            {(m.empirical_interval_coverage * 100).toFixed(1)}%
          </p>
          <p className="text-[11px] text-slate-400">Mean width: {formatCurrency(m.mean_interval_width_usd, 'USD')}</p>
        </div>
      </div>

      {/* Global SHAP + Candidate RMSE Chart */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Global SHAP Feature Importance</h2>
          <p className="text-xs text-slate-500">Normalized mean |SHAP| contribution across held-out validation properties</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m.global_feature_importance.slice(0, 10)} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} tick={{ fontSize: 11 }} />
                <YAxis dataKey="display_name" type="category" width={160} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => `${(v * 100).toFixed(1)}%`} />
                <Bar dataKey="importance" fill="#0F766E" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Candidate Model Comparison (Validation MAE)</h2>
          <p className="text-xs text-slate-500">Evaluated on identical group-disjoint validation split</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m.candidate_comparison.slice(0, 10)} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <YAxis dataKey="model_name" type="category" width={150} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => formatCurrency(v, 'USD')} />
                <Bar dataKey="mae_usd" name="Validation MAE" fill="#102A43" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Candidate Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold">Full Model Leaderboard</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Model</th>
                <th className="py-2 pr-4">Val MAE</th>
                <th className="py-2 pr-4">Val RMSE</th>
                <th className="py-2 pr-4">Val R²</th>
                <th className="py-2 pr-4">Median AE</th>
                <th className="py-2 pr-4">sMAPE</th>
                <th className="py-2 pr-4">3-Fold CV R²</th>
                <th className="py-2 pr-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.candidate_comparison.map((c) => (
                <tr key={c.model_name} className={c.is_selected ? 'bg-teal-50/50 dark:bg-teal-950/20' : ''}>
                  <td className="py-2.5 pr-4 font-semibold">{c.model_name}</td>
                  <td className="py-2.5 pr-4">{formatCurrency(c.mae_usd, 'USD')}</td>
                  <td className="py-2.5 pr-4">{formatCurrency(c.rmse_usd, 'USD')}</td>
                  <td className="py-2.5 pr-4">{c.r2.toFixed(4)}</td>
                  <td className="py-2.5 pr-4">{formatCurrency(c.median_ae_usd, 'USD')}</td>
                  <td className="py-2.5 pr-4">{c.smape_pct}%</td>
                  <td className="py-2.5 pr-4">{c.cv_r2 != null ? c.cv_r2.toFixed(4) : '—'}</td>
                  <td className="py-2.5 pr-4">
                    {c.is_selected ? (
                      <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                        ACTIVE
                      </span>
                    ) : (
                      <span className="text-slate-400">Evaluated</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Segment Performance */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-teal-600" />
          <h2 className="font-display text-base font-semibold">Untouched Test Error by Market Segment</h2>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Segment</th>
                <th className="py-2 pr-4">Value</th>
                <th className="py-2 pr-4">Test Count</th>
                <th className="py-2 pr-4">Test MAE</th>
                <th className="py-2 pr-4">Test RMSE</th>
                <th className="py-2 pr-4">Test R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.segment_performance.slice(0, 18).map((s, idx) => (
                <tr key={idx}>
                  <td className="py-2 pr-4 capitalize text-slate-500">{s.segment_type.replace('_', ' ')}</td>
                  <td className="py-2 pr-4 font-semibold">{s.segment_value}</td>
                  <td className="py-2 pr-4">{s.count.toLocaleString()}</td>
                  <td className="py-2 pr-4">{formatCurrency(s.mae_usd, 'USD')}</td>
                  <td className="py-2 pr-4">{formatCurrency(s.rmse_usd, 'USD')}</td>
                  <td className="py-2 pr-4 font-medium">{s.r2.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">{m.drift_status.notes}</p>
      </div>
    </div>
  );
}

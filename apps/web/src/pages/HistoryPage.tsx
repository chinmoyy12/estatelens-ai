import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@estatelens/validation';
import { ExternalLink, History, Lock } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function HistoryPage() {
  const { user } = useAuth();
  const history = useQuery({
    queryKey: ['prediction-history'],
    queryFn: () => apiClient.getPredictionHistory({ limit: 50 }),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 font-display text-xl font-bold">Sign in to view Prediction History</h1>
        <p className="mt-1 text-xs text-slate-500">
          All predictions made from the web app or browser extension are archived securely under your account.
        </p>
        <Link
          to="/auth"
          className="mt-4 inline-block rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white"
        >
          Sign In / Register
        </Link>
      </div>
    );
  }

  const items = history.data?.items || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Prediction History</h1>
        <p className="text-sm text-slate-500">Audit log of your valuations, model versions, and uncertainty bounds.</p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {history.isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <History className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">No predictions recorded under your account yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Property</th>
                  <th className="px-4 py-3 font-semibold">Area</th>
                  <th className="px-4 py-3 font-semibold">Estimate</th>
                  <th className="px-4 py-3 font-semibold">90% Interval (USD)</th>
                  <th className="px-4 py-3 font-semibold">Model & Channel</th>
                  <th className="px-4 py-3 text-right font-semibold">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 text-slate-500">{p.created_at.slice(0, 16).replace('T', ' ')}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{p.locality}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.city}, {p.country} · {p.property_type.replace('_', ' ')}
                      </p>
                    </td>
                    <td className="px-4 py-3">{p.area_sqft.toLocaleString()} sq ft</td>
                    <td className="px-4 py-3 font-bold text-teal-700 dark:text-teal-400">
                      {formatCurrency(p.expected_price, p.currency)}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatCurrency(p.lower_price_usd, 'USD')} – {formatCurrency(p.upper_price_usd, 'USD')}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      <div>{p.model_name}</div>
                      <div className="text-[10px]">
                        {p.model_version} · {p.source_platform || 'web_app'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/predict?id=${p.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

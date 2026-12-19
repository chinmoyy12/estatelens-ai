import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency } from '@estatelens/validation';
import type { PredictionRequest, PredictionResponse } from '@estatelens/shared-types';
import { Download, GitCompare, Loader2, Plus, Trash2 } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

const DEFAULT_SLOT: PredictionRequest = {
  country: 'USA',
  state: 'NY',
  city: 'New York',
  locality: 'Brooklyn - Williamsburg',
  property_type: 'apartment',
  bedrooms: 2,
  bathrooms: 2,
  built_up_area: 1100,
  area_unit: 'sqft',
  property_age_years: 15,
  target_currency: 'USD',
};

export function ComparePage() {
  const { user } = useAuth();
  const [slots, setSlots] = useState<PredictionRequest[]>([
    { ...DEFAULT_SLOT },
    {
      ...DEFAULT_SLOT,
      country: 'Singapore',
      state: 'Singapore',
      city: 'Singapore',
      locality: 'Tampines',
      bedrooms: 3,
      built_up_area: 1000,
    },
  ]);
  const [results, setResults] = useState<PredictionResponse[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savedQuery = useQuery({
    queryKey: ['saved-properties'],
    queryFn: () => apiClient.listSavedProperties(),
    enabled: Boolean(user),
  });

  const handleCompare = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.compareProperties(slots);
      setResults(res.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Comparison failed');
    } finally {
      setLoading(false);
    }
  };

  const addFromSaved = (idx: number, savedId: string) => {
    const item = savedQuery.data?.items.find((s) => s.id === savedId);
    if (!item) return;
    setSlots((prev) =>
      prev.map((slot, i) =>
        i === idx
          ? {
              ...slot,
              country: item.country,
              city: item.city,
              locality: item.locality,
              property_type: item.property_type,
              bedrooms: item.bedrooms ?? 2,
              bathrooms: item.bathrooms ?? 1,
              built_up_area: item.area_sqft,
              area_unit: 'sqft',
            }
          : slot,
      ),
    );
  };

  const exportCsv = () => {
    if (!results) return;
    const header = ['Property', 'City', 'Country', 'Area_sqft', 'Bedrooms', 'Expected_USD', 'Lower_USD', 'Upper_USD', 'PPSF_USD'];
    const rows = results.map((r) => [
      `"${r.input_summary.locality}"`,
      `"${r.input_summary.city}"`,
      `"${r.input_summary.country}"`,
      r.normalized_area_sqft,
      r.input_summary.bedrooms ?? '',
      r.expected_price_usd,
      r.lower_price_usd,
      r.upper_price_usd,
      Math.round(r.expected_price_usd / r.normalized_area_sqft),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'estatelens-comparison.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Compare Up to 4 Properties
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Side-by-side AI valuation, price per sq ft, conformal intervals, and market positioning.
          </p>
        </div>
        <div className="flex gap-2">
          {slots.length < 4 && (
            <button
              type="button"
              onClick={() => setSlots((s) => [...s, { ...DEFAULT_SLOT }])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Plus className="h-4 w-4" /> Add Property
            </button>
          )}
          <button
            type="button"
            onClick={handleCompare}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompare className="h-4 w-4" />}
            Run Side-by-Side Comparison
          </button>
        </div>
      </div>

      {/* Input Slots */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {slots.map((slot, idx) => (
          <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-teal-700 dark:text-teal-400">
                Property {idx + 1}
              </span>
              {slots.length > 2 && (
                <button
                  type="button"
                  onClick={() => setSlots((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            {savedQuery.data && savedQuery.data.items.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => addFromSaved(idx, e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Load from saved properties...</option>
                {savedQuery.data.items.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}

            <div className="space-y-2 text-xs">
              <input
                value={slot.country}
                onChange={(e) =>
                  setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, country: e.target.value } : s)))
                }
                placeholder="Country"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                value={slot.city}
                onChange={(e) =>
                  setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, city: e.target.value } : s)))
                }
                placeholder="City"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                value={slot.locality}
                onChange={(e) =>
                  setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, locality: e.target.value } : s)))
                }
                placeholder="Locality"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={slot.built_up_area ?? ''}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, built_up_area: Number(e.target.value) } : s)),
                    )
                  }
                  placeholder="Area (sq ft)"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="number"
                  value={slot.bedrooms ?? ''}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, bedrooms: Number(e.target.value) } : s)),
                    )
                  }
                  placeholder="Beds"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {results && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Comparison Matrix</h2>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
            >
              <Download className="h-3.5 w-3.5" /> Export Comparison CSV
            </button>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={results.map((r, i) => ({
                  name: `P${i + 1}: ${r.input_summary.locality.slice(0, 16)}`,
                  expected: Math.round(r.expected_price_usd),
                  lower: Math.round(r.lower_price_usd),
                  upper: Math.round(r.upper_price_usd),
                }))}
              >
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => formatCurrency(v, 'USD')} />
                <Bar dataKey="expected" name="Expected Estimate (USD)" fill="#102A43" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-4">Metric</th>
                  {results.map((r, i) => (
                    <th key={r.id} className="py-2 pr-4 font-semibold text-slate-900 dark:text-white">
                      Property {i + 1} ({r.input_summary.city})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">Locality</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4">{r.input_summary.locality}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">Expected Estimate (USD)</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4 font-bold text-teal-700 dark:text-teal-400">
                      {formatCurrency(r.expected_price_usd, 'USD')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">90% Conformal Range</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4">
                      {formatCurrency(r.lower_price_usd, 'USD')} – {formatCurrency(r.upper_price_usd, 'USD')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">Price / sq ft (USD)</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4">
                      {formatCurrency(r.expected_price_usd / r.normalized_area_sqft, 'USD')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">Area / Bedrooms</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4">
                      {r.normalized_area_sqft.toLocaleString()} sq ft · {r.input_summary.bedrooms ?? 'N/A'} beds
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-medium text-slate-500">Locality Benchmark Median</td>
                  {results.map((r) => (
                    <td key={r.id} className="py-2.5 pr-4">
                      {r.location_stats.median_price_usd
                        ? formatCurrency(r.location_stats.median_price_usd, 'USD')
                        : 'N/A'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

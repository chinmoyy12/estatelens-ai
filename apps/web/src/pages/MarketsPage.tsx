import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency } from '@estatelens/validation';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient } from '../lib/client';

export function MarketsPage() {
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [selectedLocality, setSelectedLocality] = useState<string>('');

  const markets = useQuery({
    queryKey: ['analytics-markets'],
    queryFn: () => apiClient.getMarkets(),
  });

  const localities = useQuery({
    queryKey: ['analytics-localities', selectedCity],
    queryFn: () => apiClient.getLocalities(selectedCity || undefined),
  });

  const trends = useQuery({
    queryKey: ['analytics-trends', selectedCity, selectedLocality],
    queryFn: () =>
      apiClient.getTrends({
        city: selectedCity || undefined,
        locality: selectedLocality || undefined,
      }),
  });

  const m = markets.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Market Intelligence & Location Analytics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verified transaction price distributions, city/locality benchmarks, and monthly historical series.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={selectedCity}
            onChange={(e) => {
              setSelectedCity(e.target.value);
              setSelectedLocality('');
            }}
            aria-label="Filter by city"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="">All Markets</option>
            {(m?.cities || []).map((c) => (
              <option key={`${c.country}-${c.city}`} value={c.city}>
                {c.city} ({c.country})
              </option>
            ))}
          </select>

          <select
            value={selectedLocality}
            onChange={(e) => setSelectedLocality(e.target.value)}
            aria-label="Filter by locality"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="">All Localities</option>
            {(localities.data?.items || []).map((l) => (
              <option key={`${l.city}-${l.locality}`} value={l.locality}>
                {l.locality} ({l.record_count})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Historical Trends + City Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Verified Transaction Price Trend (Monthly)</h2>
              <p className="text-xs text-slate-500">
                {selectedLocality || selectedCity || 'Global Aggregate'} · Minimum 5 transactions per period
              </p>
            </div>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
              Verified Transactions
            </span>
          </div>
          <div className="mt-4 h-64">
            {(trends.data?.items || []).length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Insufficient monthly transaction timestamps for this locality filter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.data?.items || []}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => formatCurrency(v, 'USD')} />
                  <Line type="monotone" dataKey="median_price_usd" name="Median Price (USD)" stroke="#0F766E" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">City Median Price Comparison (USD)</h2>
          <p className="text-xs text-slate-500">Top markets ranked by verified record volume</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(m?.cities || []).slice(0, 8)}>
                <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => formatCurrency(v, 'USD')} />
                <Bar dataKey="median_price_usd" name="Median Price" fill="#102A43" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Price Distribution, Bedroom Impact, Price vs Area */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Price Distribution</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m?.price_histogram || []}>
                <XAxis dataKey="bucket" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Transactions" fill="#0F766E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Bedrooms vs Median Price</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m?.bedroom_stats || []}>
                <XAxis dataKey="bedrooms" tickFormatter={(v) => `${v} BR`} tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => formatCurrency(v, 'USD')} />
                <Bar dataKey="median_price_usd" name="Median Price" fill="#1E3A5F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Price vs Usable Area (Sample)</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <XAxis type="number" dataKey="area_sqft" name="Area" unit=" sqft" tick={{ fontSize: 10 }} />
                <YAxis type="number" dataKey="price_usd" name="Price" tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => v.toLocaleString()} />
                <Scatter data={(m?.price_vs_area_sample || []).filter((p) => p.area_sqft < 6000 && p.price_usd < 4000000)} fill="#0F766E" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Locality Leaderboard */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold">
          Locality Benchmarks {selectedCity ? `in ${selectedCity}` : '(Top Localities)'}
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Locality</th>
                <th className="py-2 pr-4">City / Country</th>
                <th className="py-2 pr-4">Records</th>
                <th className="py-2 pr-4">Median Price</th>
                <th className="py-2 pr-4">Median $/sq ft</th>
                <th className="py-2 pr-4">Range (Min – Max)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(localities.data?.items || []).slice(0, 20).map((l) => (
                <tr key={`${l.city}-${l.locality}`}>
                  <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-white">{l.locality}</td>
                  <td className="py-2.5 pr-4 text-slate-500">{l.city}, {l.country}</td>
                  <td className="py-2.5 pr-4">{l.record_count.toLocaleString()}</td>
                  <td className="py-2.5 pr-4 font-semibold">{formatCurrency(l.median_price_usd, 'USD')}</td>
                  <td className="py-2.5 pr-4 text-teal-700 dark:text-teal-400">
                    {formatCurrency(l.median_price_per_sqft_usd, 'USD')}
                  </td>
                  <td className="py-2.5 pr-4 text-slate-500">
                    {formatCurrency(l.min_price_usd, 'USD')} – {formatCurrency(l.max_price_usd, 'USD')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

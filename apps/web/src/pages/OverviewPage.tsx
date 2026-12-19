import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { formatCurrency } from '@estatelens/validation';
import {
  Activity,
  ArrowRight,
  Bookmark,
  Building2,
  Calculator,
  Clock,
  Database,
  TrendingUp,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';
import { useRealtimeSync } from '../lib/sync-context';
import { AnimatedCounter } from '../components/AnimatedCounter';

export function OverviewPage() {
  const { user } = useAuth();
  const { fxRates } = useRealtimeSync();
  const overview = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => apiClient.getAnalyticsOverview(),
  });
  const cities = useQuery({
    queryKey: ['analytics-cities'],
    queryFn: () => apiClient.getCities(),
  });
  const trends = useQuery({
    queryKey: ['analytics-trends-global'],
    queryFn: () => apiClient.getTrends(),
  });

  if (overview.isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-28 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (overview.isError || !overview.data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-white p-6 dark:border-rose-900 dark:bg-slate-900">
        <h2 className="font-display text-lg font-semibold text-rose-700">Unable to reach EstateLens API</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Ensure the FastAPI backend is running on {import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1'}.
        </p>
      </div>
    );
  }

  const d = overview.data;
  const displayCurr = user?.preferences?.preferred_currency || 'USD';
  const fxMul = (displayCurr !== 'USD' && fxRates?.rates?.[displayCurr]) || (displayCurr !== 'USD' && d.fx_rates?.rates?.[displayCurr]) || 1;
  const medianDisplayed = d.median_price_usd * fxMul;
  const medianPpsfDisplayed = d.median_price_per_sqft_usd * fxMul;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24 }}
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            Understand Property Value · Predict Smarter · Invest Better
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
            {user ? `Welcome back, ${user.full_name.split(' ')[0]}` : 'EstateLens AI Intelligence Workspace'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Backed by {d.total_properties.toLocaleString('en-US')} verified government property transactions across{' '}
            {d.total_cities} global markets · Active Model: {d.active_model_name} ({d.active_model_version})
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/predict"
            className="inline-flex items-center gap-2 rounded-lg bg-[#102A43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E3A5F]"
          >
            <Calculator className="h-4 w-4" />
            New AI Valuation
          </Link>
          <Link
            to="/explore"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Explore Records
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </motion.section>

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="rounded-xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Verified Records</span>
            <Database className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold">
            <AnimatedCounter value={d.total_properties} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {d.total_localities.toLocaleString()} localities · Latest tx {d.latest_transaction_date || 'N/A'}
          </p>
        </motion.div>

        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="rounded-xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Median Market Price ({displayCurr})</span>
            <TrendingUp className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold">
            <AnimatedCounter value={medianDisplayed} formatter={(v) => formatCurrency(v, displayCurr)} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Median {formatCurrency(medianPpsfDisplayed, displayCurr)} / sq ft
          </p>
        </motion.div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Predictions Generated</span>
            <Activity className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold">
            <AnimatedCounter value={d.total_predictions_run} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Shared web + extension engine</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Saved Properties</span>
            <Bookmark className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold">
            <AnimatedCounter value={d.saved_properties_count} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {user ? (
              <Link to="/saved" className="text-teal-700 hover:underline dark:text-teal-400">
                Manage saved portfolio →
              </Link>
            ) : (
              <Link to="/auth" className="text-teal-700 hover:underline dark:text-teal-400">
                Sign in to sync saved properties →
              </Link>
            )}
          </p>
        </div>
      </section>

      {/* Market Overview Charts */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Top Markets by Verified Median Price/SqFt</h2>
              <p className="text-xs text-slate-500">Source: NYC DOF, Singapore HDB, France Geo-DVF (USD normalized)</p>
            </div>
            <Link to="/markets" className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400">
              Full Analytics
            </Link>
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(cities.data?.items || []).slice(0, 7)}>
                <XAxis dataKey="city" interval={0} tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => [`$${v.toFixed(0)} / sq ft`, 'Median $/sq ft']} />
                <Bar dataKey="median_price_per_sqft_usd" fill="#102A43" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Recent Valuations</h2>
              <p className="text-xs text-slate-500">Latest real-time estimates generated across your workspace</p>
            </div>
            <Link to="/history" className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400">
              View All
            </Link>
          </div>

          {d.recent_predictions.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center text-center">
              <Building2 className="h-10 w-10 text-slate-300 dark:text-slate-700" />
              <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-400">
                No predictions recorded yet
              </p>
              <Link
                to="/predict"
                className="mt-3 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Run Your First Valuation
              </Link>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {d.recent_predictions.map((p) => (
                <Link
                  key={p.id}
                  to={`/predict?id=${p.id}`}
                  className="flex items-center justify-between py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {p.locality}, {p.city}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock className="h-3 w-3" />
                      <span>
                        {p.property_type.replace('_', ' ')} · {p.area_sqft.toLocaleString()} sq ft
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-teal-700 dark:text-teal-400">
                      {formatCurrency(p.expected_price, p.currency)}
                    </p>
                    <p className="text-[11px] text-slate-400">{p.created_at.slice(0, 10)}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Data Freshness Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <span>
          <strong>Data Freshness:</strong> Verified transaction records collected through{' '}
          {d.latest_collection_date ? d.latest_collection_date.slice(0, 10) : 'N/A'} ·{' '}
          {(trends.data?.items || []).length} monthly historical periods indexed.
        </span>
        <Link to="/data" className="font-semibold text-teal-700 hover:underline dark:text-teal-400">
          Inspect Data Quality & Provenance →
        </Link>
      </section>
    </div>
  );
}

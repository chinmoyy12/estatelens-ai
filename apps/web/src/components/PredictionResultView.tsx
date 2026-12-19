import { useState } from 'react';
import { motion } from 'framer-motion';
import type { PredictionResponse } from '@estatelens/shared-types';
import { formatCurrency } from '@estatelens/validation';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Download,
  Info,
  MapPin,
  MessageSquarePlus,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';
import { AnimatedCounter } from './AnimatedCounter';

export function PredictionResultView({ prediction }: { prediction: PredictionResponse }) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbPrice, setFbPrice] = useState('');
  const [fbNotes, setFbNotes] = useState('');
  const [fbStatus, setFbStatus] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);

  const handleEscalateReview = async () => {
    if (!user) {
      setReviewStatus('Sign in to flag a valuation for human review.');
      return;
    }
    try {
      await apiClient.submitReview(prediction.id, {
        reason: prediction.ood_assessment?.reasons?.[0] || 'Manual valuation review requested by user',
        status: prediction.ood_assessment?.is_ood ? 'flagged_ood' : 'pending_review',
      });
      setReviewStatus('Flagged in Governance Review Queue.');
    } catch (err) {
      setReviewStatus(err instanceof Error ? err.message : 'Failed to escalate');
    }
  };

  const cur = prediction.currency;
  const span = Math.max(1, prediction.upper_price - prediction.lower_price);
  const markerPct = Math.min(92, Math.max(8, ((prediction.expected_price - prediction.lower_price) / span) * 100));

  const handleSave = async () => {
    if (!user) {
      setSaveErr('Sign in first to save properties to your account.');
      return;
    }
    setSaving(true);
    setSaveErr(null);
    try {
      const inp = prediction.input_summary;
      await apiClient.saveProperty({
        prediction_id: prediction.id,
        title: `${inp.property_type.replace('_', ' ')} in ${inp.locality}, ${inp.city}`,
        country: inp.country,
        city: inp.city,
        locality: inp.locality,
        property_type: inp.property_type,
        bedrooms: inp.bedrooms ?? null,
        bathrooms: inp.bathrooms ?? null,
        area_sqft: prediction.normalized_area_sqft,
        estimated_price_usd: prediction.expected_price_usd,
        price_per_sqft_usd: prediction.expected_price_usd / prediction.normalized_area_sqft,
        source_url: inp.source_url ?? null,
      });
      setSavedOk(true);
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : 'Failed to save property');
    } finally {
      setSaving(false);
    }
  };

  const handlePdfExport = async () => {
    const blob = await apiClient.downloadPredictionPdf(prediction.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estatelens-valuation-${prediction.id.slice(0, 8)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(fbPrice);
    if (!Number.isFinite(num) || num <= 0) return;
    try {
      await apiClient.submitFeedback(prediction.id, {
        reported_price: num,
        currency: cur,
        price_category: 'asking_price',
        notes: fbNotes,
      });
      setFbStatus('Thank you — feedback queued for verification review (kept separate from training data).');
      setFbPrice('');
      setFbNotes('');
    } catch (err) {
      setFbStatus(err instanceof Error ? err.message : 'Failed to submit feedback');
    }
  };

  const shapChartData = prediction.shap_factors.map((f) => ({
    name: f.display_name.length > 26 ? `${f.display_name.slice(0, 24)}…` : f.display_name,
    impact: Math.round(f.impact_usd),
    full: f.display_name,
    val: f.feature_value,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="space-y-6"
    >
      {/* Top Hero Valuation Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {prediction.model_name} · {prediction.model_version}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {prediction.input_summary.locality}, {prediction.input_summary.city}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {prediction.input_summary.country} ·{' '}
              {prediction.input_summary.property_type.replace('_', ' ').toUpperCase()} ·{' '}
              {prediction.normalized_area_sqft.toLocaleString('en-US')} sq ft
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || savedOk}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {savedOk ? <CheckCircle2 className="h-4 w-4 text-teal-600" /> : <Bookmark className="h-4 w-4" />}
              {savedOk ? 'Saved' : saving ? 'Saving...' : 'Save Property'}
            </button>
            <button
              type="button"
              onClick={handlePdfExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
            >
              <Download className="h-4 w-4" />
              Export PDF
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setShowFeedback((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Report Price
              </button>
            )}
          </div>
        </div>

        {saveErr && <p className="mt-2 text-xs text-rose-600">{saveErr}</p>}

        {/* Main Estimate & Conformal Range */}
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Expected Market Estimate ({cur})
            </p>
            <div className="mt-1 font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              <AnimatedCounter value={prediction.expected_price} formatter={(v) => formatCurrency(v, cur)} />
            </div>

            {/* Visual Conformal Interval Bar */}
            <div className="mt-5">
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>Lower ({formatCurrency(prediction.lower_price, cur)})</span>
                <span className="text-teal-700 dark:text-teal-400">
                  {Math.round(prediction.confidence_level * 100)}% Conformal Interval
                </span>
                <span>Upper ({formatCurrency(prediction.upper_price, cur)})</span>
              </div>
              <div className="relative mt-2 h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                <div className="absolute inset-y-0 left-[6%] right-[6%] rounded-full bg-gradient-to-r from-teal-500/30 via-teal-600/70 to-teal-500/30" />
                <motion.div
                  initial={{ left: '50%', scale: 0.5 }}
                  animate={{ left: `${markerPct}%`, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#102A43] shadow-sm dark:bg-teal-400"
                />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{prediction.interval_interpretation}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 md:grid-cols-1">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Price / sq ft</p>
              <p className="text-lg font-bold text-slate-900 dark:text-white">
                {formatCurrency(prediction.price_per_sqft, cur)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Price / sq m</p>
              <p className="text-lg font-bold text-slate-900 dark:text-white">
                {formatCurrency(prediction.price_per_sqm, cur)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Data Freshness</p>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {prediction.data_freshness.latest_transaction_date || 'N/A'} ({prediction.data_freshness.price_category_label})
              </p>
            </div>
          </div>
        </div>

        {/* Coverage, OOD & Missing Feature Warnings */}
        {(prediction.data_coverage_warning ||
          prediction.ood_assessment?.is_ood ||
          prediction.missing_feature_warnings.length > 0) && (
          <div className="mt-5 space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            {prediction.data_coverage_warning && (
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{prediction.data_coverage_warning}</span>
              </div>
            )}
            {prediction.ood_assessment?.reasons.map((r) => (
              <div key={r} className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>OOD / Reliability Signal: {r}</span>
              </div>
            ))}
            {prediction.missing_feature_warnings.map((w) => (
              <div key={w} className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Trust, Evidence Confidence & Peer Model Disagreement */}
        {(prediction.evidence_confidence_score || prediction.model_disagreement) && (
          <div className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 text-xs dark:border-slate-800 dark:bg-slate-800/40 sm:grid-cols-3">
            {prediction.evidence_confidence_score && (
              <div>
                <p className="text-slate-500">Evidence Confidence Score</p>
                <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                  {prediction.evidence_confidence_score.score}/100{' '}
                  <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                    ({prediction.evidence_confidence_score.tier})
                  </span>
                </p>
              </div>
            )}
            {prediction.model_disagreement && (
              <div>
                <p className="text-slate-500">Multi-Model Agreement</p>
                <p className="mt-0.5 text-base font-bold capitalize text-slate-900 dark:text-white">
                  {prediction.model_disagreement.agreement_level}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (±{prediction.model_disagreement.spread_pct}% spread)
                  </span>
                </p>
              </div>
            )}
            <div className="flex items-center justify-between sm:justify-end">
              <button
                type="button"
                onClick={handleEscalateReview}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {prediction.review_required ? 'Escalation Recommended — Flag Review' : 'Request Human Review'}
              </button>
            </div>
            {reviewStatus && <p className="sm:col-span-3 text-teal-700 dark:text-teal-400">{reviewStatus}</p>}
          </div>
        )}

        {/* Feedback Form */}
        {showFeedback && (
          <form onSubmit={handleFeedback} className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Submit Observed Asking / Transaction Price Feedback
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="number"
                required
                value={fbPrice}
                onChange={(e) => setFbPrice(e.target.value)}
                placeholder={`Observed price (${cur})`}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900"
              />
              <input
                type="text"
                value={fbNotes}
                onChange={(e) => setFbNotes(e.target.value)}
                placeholder="Optional verification notes / URL"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Submit
              </button>
            </div>
            {fbStatus && <p className="mt-2 text-xs text-teal-700 dark:text-teal-400">{fbStatus}</p>}
          </form>
        )}

        {/* Disclaimer */}
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {prediction.disclaimer}
        </p>
      </div>

      {/* SHAP Explainability + Location Insights */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Explainable AI Drivers (Local SHAP Impact)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Actual feature attributions computed by {prediction.model_name} in USD equivalent.
          </p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shapChartData} layout="vertical" margin={{ left: 8, right: 20 }}>
                <XAxis
                  type="number"
                  tickFormatter={(v) =>
                    v < 0 ? `-$${Math.abs(Math.round(v / 1000))}k` : `$${Math.round(v / 1000)}k`
                  }
                  tick={{ fontSize: 11 }}
                />
                <YAxis dataKey="name" type="category" width={175} tick={{ fontSize: 10 }} />
                <Tooltip
                  formatter={(value: number) => [`$${value.toLocaleString('en-US')}`, 'USD Impact']}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.full || ''}
                />
                <Bar dataKey="impact" radius={[0, 4, 4, 0]}>
                  {shapChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.impact >= 0 ? '#0F766E' : '#DC2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            {prediction.shap_factors.slice(0, 4).map((f) => (
              <li key={f.feature} className="flex items-start justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                <span>{f.explanation}</span>
                <span className={`shrink-0 font-semibold ${f.impact_usd >= 0 ? 'text-teal-700 dark:text-teal-400' : 'text-rose-600'}`}>
                  {f.impact_usd >= 0 ? '+' : '-'}${Math.abs(Math.round(f.impact_usd)).toLocaleString('en-US')}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Locality Market Benchmark
              </h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Coverage: {prediction.location_stats.coverage_level}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500">Matched Records</p>
                <p className="text-xl font-bold">{prediction.location_stats.record_count.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Median Market Price (USD)</p>
                <p className="text-xl font-bold">
                  {prediction.location_stats.median_price_usd
                    ? formatCurrency(prediction.location_stats.median_price_usd, 'USD')
                    : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Locality Median / sq ft</p>
                <p className="text-lg font-semibold">
                  {prediction.location_stats.median_price_per_sqft_usd
                    ? formatCurrency(prediction.location_stats.median_price_per_sqft_usd, 'USD')
                    : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">City Median / sq ft</p>
                <p className="text-lg font-semibold">
                  {prediction.location_stats.city_median_price_per_sqft_usd
                    ? formatCurrency(prediction.location_stats.city_median_price_per_sqft_usd, 'USD')
                    : 'N/A'}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Property Strengths & Model Notes
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {prediction.property_strengths.map((s) => (
                <li key={s} className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {prediction.model_limitations.map((l) => (
                <p key={l}>• {l}</p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Comparable Verified Properties */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Comparable Verified Transactions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Genuine records matched by location, property type, usable area, and bedrooms.
            </p>
          </div>
        </div>
        {prediction.comparable_properties.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Insufficient verified comparables available in our dataset for this exact market.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="pb-2 font-medium">Locality</th>
                  <th className="pb-2 font-medium">Type</th>
                  <th className="pb-2 font-medium">Area</th>
                  <th className="pb-2 font-medium">Beds</th>
                  <th className="pb-2 font-medium">Verified Price</th>
                  <th className="pb-2 font-medium">$/sq ft</th>
                  <th className="pb-2 font-medium">Date & Source</th>
                  <th className="pb-2 text-right font-medium">Similarity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {prediction.comparable_properties.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                        <span>{c.locality}</span>
                      </div>
                      {c.distance_km != null && (
                        <span className="text-[11px] text-slate-400">{c.distance_km} km away</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 capitalize">{c.property_type.replace('_', ' ')}</td>
                    <td className="py-2.5 pr-3">{c.area_sqft.toLocaleString()} sq ft</td>
                    <td className="py-2.5 pr-3">{c.bedrooms ?? '—'}</td>
                    <td className="py-2.5 pr-3 font-semibold">{formatCurrency(c.price_usd, 'USD')}</td>
                    <td className="py-2.5 pr-3">{formatCurrency(c.price_per_sqft_usd, 'USD')}</td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      <div>{c.transaction_date || c.collected_at.slice(0, 10)}</div>
                      <div className="text-[10px]">{c.source_name}</div>
                    </td>
                    <td className="py-2.5 text-right">
                      <span className="inline-flex rounded-full bg-teal-50 px-2 py-0.5 font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                        {c.similarity_score}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
}

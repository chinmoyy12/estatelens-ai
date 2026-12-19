import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Cpu, Database, FileCheck2, ShieldCheck } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function ResearchLabPage() {
  const { user } = useAuth();
  const [labCity, setLabCity] = useState('Singapore');
  const [labLocality, setLabLocality] = useState('Tampines');
  const [labArea, setLabArea] = useState('1000');
  const [liveCompare, setLiveCompare] = useState<Record<string, any> | null>(null);

  const modelCard = useQuery({
    queryKey: ['gov-model-card'],
    queryFn: () => apiClient.getModelCard(),
  });
  const dataCard = useQuery({
    queryKey: ['gov-data-card'],
    queryFn: () => apiClient.getDataCard(),
  });
  const parquetObs = useQuery({
    queryKey: ['obs-parquet'],
    queryFn: () => apiClient.getObservatoryParquet(),
  });
  const reviews = useQuery({
    queryKey: ['gov-reviews'],
    queryFn: () => apiClient.listReviews(),
    enabled: Boolean(user),
  });

  const runLiveLab = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.compareModelsLive({
      country: labCity === 'Singapore' ? 'Singapore' : labCity === 'New York' ? 'USA' : 'France',
      city: labCity,
      locality: labLocality,
      property_type: 'apartment',
      built_up_area: Number(labArea),
      area_unit: 'sqft',
    });
    setLiveCompare(res);
  };

  const mc = modelCard.data;
  const dc = dataCard.data;
  const pq = parquetObs.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">AVM Governance, DuckDB Observatory & Developer Research Lab</h1>
        <p className="text-sm text-slate-500">
          IAAO/NIST-aligned Model & Data Cards, live multi-model runtime laboratory, DuckDB ZSTD Parquet analytics, and human review queue.
        </p>
      </div>

      {/* System Architecture Explorer */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-teal-600" />
          <h2 className="font-display text-base font-bold">Deployed System Architecture Explorer</h2>
        </div>
        <div className="mt-4 grid gap-3 text-center text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
            <p className="font-bold">Clients</p>
            <p className="mt-1 text-slate-500">React 19 PWA + WXT Browser Extension (Chrome/Edge/Firefox)</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
            <p className="font-bold">API Gateway</p>
            <p className="mt-1 text-slate-500">FastAPI /v1 · Argon2id + Rotating JWT · Rate Limiter</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
            <p className="font-bold">Intelligence Engines</p>
            <p className="mt-1 text-slate-500">XGBoost+Conformal+SHAP · CV/Floorplan · OSM+Open-Meteo · ARIMA · Copilot</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
            <p className="font-bold">Data Infrastructure</p>
            <p className="mt-1 text-slate-500">SQLAlchemy + Alembic · DuckDB + ZSTD Parquet · Joblib Registry</p>
          </div>
        </div>
      </section>

      {/* Live Multi-Model Comparison Lab */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-bold">Live Multi-Model Comparison Laboratory</h2>
        <p className="text-xs text-slate-500">Run identical inputs through bundled XGBoost, LightGBM, CatBoost, and Random Forest models simultaneously.</p>
        <form onSubmit={runLiveLab} className="mt-3 flex flex-wrap gap-2 text-xs">
          <select value={labCity} onChange={(e) => setLabCity(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            <option value="Singapore">Singapore</option>
            <option value="Paris">Paris</option>
            <option value="New York">New York</option>
          </select>
          <input value={labLocality} onChange={(e) => setLabLocality(e.target.value)} placeholder="Locality" className="rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <input type="number" value={labArea} onChange={(e) => setLabArea(e.target.value)} placeholder="Area (sq ft)" className="w-32 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
          <button type="submit" className="rounded-lg bg-[#102A43] px-4 py-2 font-semibold text-white">Compare Live</button>
        </form>
        {liveCompare && (
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {liveCompare.models.map((m: Record<string, any>) => (
              <div key={m.model_name} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <p className="font-semibold">{m.model_name}</p>
                <p className="mt-1 text-lg font-bold text-teal-700 dark:text-teal-400">${Number(m.predicted_usd).toLocaleString()}</p>
                <p className="text-[11px] text-slate-400">Latency: {m.runtime_ms} ms</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Model Card & Data Card */}
      <div className="grid gap-6 lg:grid-cols-2">
        {mc && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-600" />
              <h2 className="font-display text-base font-bold">AVM Model Card ({mc.model_version})</h2>
            </div>
            <p className="mt-1 text-slate-500">{mc.certification_disclaimer}</p>
            <div className="mt-3 space-y-2">
              <p><strong>Primary Model:</strong> {mc.model_name}</p>
              <p><strong>Target:</strong> {mc.target_and_splits.target_variable}</p>
              <p><strong>Protected Attributes Excluded:</strong> {mc.fairness_and_protected_attributes.excluded_fields.join(', ')}</p>
              <p><strong>Test Metrics:</strong> MAE ${mc.quantitative_performance.test_mae_usd?.toLocaleString()} · Median AE ${mc.quantitative_performance.test_median_ae_usd?.toLocaleString()} · Conformal Coverage {(mc.quantitative_performance.conformal_empirical_coverage * 100).toFixed(1)}%</p>
            </div>
          </section>
        )}

        {dc && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-5 w-5 text-teal-600" />
              <h2 className="font-display text-base font-bold">Dataset Card & Provenance</h2>
            </div>
            <div className="mt-3 space-y-2">
              <p><strong>Records:</strong> {dc.validated_usable_records?.toLocaleString()} validated ({dc.rejected_records} rejected)</p>
              <p><strong>Temporal Span:</strong> {dc.temporal_coverage.earliest_transaction} → {dc.temporal_coverage.latest_transaction}</p>
              <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300">
                {dc.known_biases_and_missingness.map((b: string) => <li key={b}>{b}</li>)}
              </ul>
            </div>
          </section>
        )}
      </div>

      {/* DuckDB Parquet Observatory & Human Reviews */}
      <div className="grid gap-6 lg:grid-cols-2">
        {pq && pq.status === 'operational' && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-teal-600" />
              <h2 className="font-display text-base font-bold">DuckDB + ZSTD Parquet Observatory</h2>
            </div>
            <p className="mt-1 text-slate-500">Columnar snapshot: {pq.parquet_path} ({pq.parquet_size_kb} KB)</p>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
              <div><span className="text-slate-400">Rows</span><p className="font-bold">{pq.summary.total_rows.toLocaleString()}</p></div>
              <div><span className="text-slate-400">Geocoded</span><p className="font-bold">{pq.summary.geocoded_rows.toLocaleString()}</p></div>
              <div><span className="text-slate-400">Median $/sqft</span><p className="font-bold">${pq.summary.median_ppsf_usd}</p></div>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6 text-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold">Human Valuation Review Queue</h2>
          {!user ? (
            <p className="mt-2 text-slate-500">Sign in to inspect or submit human appraisal review flags.</p>
          ) : (reviews.data?.items || []).length === 0 ? (
            <p className="mt-2 text-slate-500">No flagged valuations in your review queue yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {(reviews.data?.items || []).map((r: Record<string, any>) => (
                <li key={r.id} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
                  <strong>{r.status}</strong> — {r.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

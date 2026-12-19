import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Database, RefreshCw, Upload } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function DataSourcesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState('External CSV Dataset');
  const [priceCategory, setPriceCategory] = useState('asking_price');
  const [uploadResult, setUploadResult] = useState<string | null>(null);
  const [onlineSync, setOnlineSync] = useState<Record<string, any> | null>(null);
  const [syncing, setSyncing] = useState(false);

  const handleSyncOnline = async () => {
    setSyncing(true);
    try {
      const res = await apiClient.syncOnlineData();
      setOnlineSync(res);
      await qc.invalidateQueries({ queryKey: ['data-quality'] });
      await qc.invalidateQueries({ queryKey: ['data-sources'] });
    } finally {
      setSyncing(false);
    }
  };

  const quality = useQuery({
    queryKey: ['data-quality'],
    queryFn: () => apiClient.getDataQuality(),
  });
  const sources = useQuery({
    queryKey: ['data-sources'],
    queryFn: () => apiClient.getDataSources(),
  });

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploadResult(null);
    try {
      const res = await apiClient.importCsv(file, sourceName, priceCategory);
      setUploadResult(`Imported ${res.inserted_records} validated records cleanly.`);
      await qc.invalidateQueries({ queryKey: ['data-quality'] });
      await qc.invalidateQueries({ queryKey: ['data-sources'] });
    } catch (err) {
      setUploadResult(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const q = quality.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Data Sources & Quality Pipeline</h1>
          <p className="text-sm text-slate-500">
            Transparent provenance, deduplication diagnostics, and strict validation rules across real open datasets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncOnline()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Probing Upstream APIs...' : 'Verify Online Feeds & Sync FX'}
          </button>
          {q && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                q.meets_5000_threshold
                  ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {q.validated_records.toLocaleString()} / 5,000+ Verified Records Target{' '}
              {q.meets_5000_threshold ? 'Met' : 'Pending'}
            </span>
          )}
        </div>
      </div>

      {onlineSync && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-xs dark:border-teal-800 dark:bg-teal-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-teal-900 dark:text-teal-200">
            <span>
              Live Upstream Probe & Sync ({onlineSync.reachable_sources}/{onlineSync.total_sources_checked} open-data APIs reachable · FX status: {onlineSync.fx_status})
            </span>
            <span className="font-mono text-[11px]">{String(onlineSync.synced_at).slice(0, 19)}Z</span>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {(onlineSync.source_checks || []).map((sc: Record<string, any>) => (
              <div key={sc.source} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                <p className="font-semibold">{sc.source}</p>
                <p className={`text-[11px] ${sc.reachable ? 'text-teal-700 dark:text-teal-400' : 'text-amber-700'}`}>
                  {sc.reachable ? `HTTP ${sc.http_status} Reachable` : `Unavailable (${sc.http_status ?? 'timeout'})`}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {q && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Total Imported Raw</p>
            <p className="mt-1 font-display text-2xl font-bold">{q.total_imported_records.toLocaleString()}</p>
            <p className="text-xs text-slate-400">Unique: {q.unique_property_records.toLocaleString()}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Validated & Usable ML</p>
            <p className="mt-1 font-display text-2xl font-bold text-teal-700 dark:text-teal-400">
              {q.usable_ml_records.toLocaleString()}
            </p>
            <p className="text-xs text-slate-400">Duplicates removed: {q.duplicate_records.toLocaleString()}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Rejected by Validation</p>
            <p className="mt-1 font-display text-2xl font-bold text-rose-600">{q.rejected_records.toLocaleString()}</p>
            <p className="text-xs text-slate-400">
              Missing price: {q.missing_price_records} · Bad loc: {q.incomplete_location_records}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Transaction Window</p>
            <p className="mt-1 font-display text-lg font-bold">
              {q.earliest_transaction_date?.slice(0, 7) || 'N/A'} → {q.latest_transaction_date?.slice(0, 7) || 'N/A'}
            </p>
            <p className="text-xs text-slate-400">Collected {q.latest_collection_date?.slice(0, 10) || 'N/A'}</p>
          </div>
        </div>
      )}

      {/* Registered Sources */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-teal-600" />
          <h2 className="font-display text-base font-semibold">Registered Open-Data Providers</h2>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">License</th>
                <th className="py-2 pr-4">Price Category</th>
                <th className="py-2 pr-4">Validated Records</th>
                <th className="py-2 pr-4">Source URL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(sources.data?.items || []).map((s: Record<string, unknown>) => (
                <tr key={String(s.id)}>
                  <td className="py-2.5 pr-4 font-semibold">{String(s.name)}</td>
                  <td className="py-2.5 pr-4">{String(s.license_name)}</td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase dark:bg-slate-800">
                      {String(s.price_category).replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 font-semibold">{Number(s.record_count || 0).toLocaleString()}</td>
                  <td className="py-2.5 pr-4">
                    <a
                      href={String(s.homepage_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 hover:underline dark:text-teal-400"
                    >
                      Portal Link
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Breakdown + CSV Import */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold">Validation Rejection Breakdown</h2>
          <div className="mt-3 space-y-2 text-xs">
            {(q?.rejection_reasons || []).map((r) => (
              <div key={r.reason} className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <span className="font-mono text-slate-600 dark:text-slate-300">{r.reason}</span>
                <span className="font-semibold">{r.count.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-teal-600" />
            <h2 className="font-display text-base font-semibold">Import Authorized CSV Dataset</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Columns supported: country, city, locality, property_type, area, area_unit (explicit), price, currency.
          </p>
          <form onSubmit={handleImport} className="mt-4 space-y-3 text-xs">
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="Source name"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={priceCategory}
              onChange={(e) => setPriceCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="asking_price">Listing Asking Price</option>
              <option value="verified_transaction">Verified Transaction Price</option>
            </select>
            <input
              type="file"
              accept=".csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs"
            />
            <button
              type="submit"
              disabled={!user || !file}
              className="rounded-lg bg-[#102A43] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {user ? 'Validate & Import CSV' : 'Sign in to Import CSV'}
            </button>
            {uploadResult && <p className="text-teal-700 dark:text-teal-400">{uploadResult}</p>}
          </form>
        </div>
      </div>
    </div>
  );
}

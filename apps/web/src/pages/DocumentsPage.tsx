import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, FileText, Globe, Upload } from 'lucide-react';
import { apiClient } from '../lib/client';

export function DocumentsPage() {
  const [docResult, setDocResult] = useState<Record<string, any> | null>(null);
  const [docErr, setDocErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // India Circle Rate Comparator
  const [city, setCity] = useState('Guwahati');
  const [areaVal, setAreaVal] = useState('1200');
  const [areaUnit, setAreaUnit] = useState('sqft');
  const [circleRate, setCircleRate] = useState('3400');
  const [askingInr, setAskingInr] = useState('5400000');
  const [circleRes, setCircleRes] = useState<Record<string, any> | null>(null);

  const india = useQuery({
    queryKey: ['india-portals'],
    queryFn: () => apiClient.getIndiaPortals(),
  });

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    setDocErr(null);
    try {
      const res = await apiClient.analyzeDocument(file);
      setDocResult(res);
    } catch (e) {
      setDocErr(e instanceof Error ? e.message : 'Document analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCircleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.compareCircleRate({
      city,
      area_value: Number(areaVal),
      area_unit: areaUnit,
      official_circle_rate_inr_per_sqft: Number(circleRate),
      asking_or_market_price_inr: Number(askingInr),
    });
    setCircleRes(res);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Document Intelligence & India Regional Hub</h1>
        <p className="text-sm text-slate-500">
          Page-referenced PDF/DOCX property extraction and India-first land-record registry transparency & circle-rate analysis.
        </p>
      </div>

      {/* Document Extraction */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-teal-600" />
          <h2 className="font-display text-lg font-bold">Property Document Extractor (PDF / DOCX / TXT)</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Extracts monetary amounts, area measurements, dates, PIN/ZIP codes, and clause types with page numbers.
        </p>

        <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/40">
          <Upload className="h-4 w-4 text-teal-600" />
          <span>{loading ? 'Extracting text & references...' : 'Upload Property Document (.pdf, .docx, .txt)'}</span>
          <input type="file" accept=".pdf,.docx,.txt,.png,.jpg" className="hidden" onChange={(e) => void handleUpload(e.target.files?.[0])} />
        </label>
        {docErr && <p className="mt-2 text-xs text-rose-600">{docErr}</p>}

        {docResult && (
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex flex-wrap gap-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
              <span><strong>Pages:</strong> {docResult.page_count}</span>
              <span><strong>Confidence:</strong> {docResult.confidence_score}/100</span>
              <span><strong>Categories:</strong> {docResult.detected_document_categories.join(', ')}</span>
            </div>
            {docResult.low_confidence_warning && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {docResult.low_confidence_warning}
              </div>
            )}
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5">Page</th>
                    <th className="py-1.5">Field</th>
                    <th className="py-1.5">Value</th>
                    <th className="py-1.5">Context Snippet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {docResult.extracted_facts.map((f: Record<string, any>, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-mono">p.{f.page}</td>
                      <td className="py-2 pr-3 font-semibold">{f.field}</td>
                      <td className="py-2 pr-3 text-teal-700 dark:text-teal-400">{f.value}</td>
                      <td className="py-2 text-slate-500">{f.source_snippet}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">{docResult.disclaimer}</p>
          </div>
        )}
      </section>

      {/* India-First Property Intelligence */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-teal-600" />
            <h2 className="font-display text-lg font-bold">India Circle-Rate & Regional Unit Comparator</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Supports Assam Bigha/Katha/Lecha, South India Cent, and statutory Guidance Value vs Asking Price comparisons.
          </p>

          <form onSubmit={handleCircleCompare} className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <label className="grid gap-1">
              <span>City / District</span>
              <input value={city} onChange={(e) => setCity(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="grid gap-1">
              <span>Regional Area Unit</span>
              <select value={areaUnit} onChange={(e) => setAreaUnit(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
                <option value="sqft">Square Feet</option>
                <option value="sqm">Square Metres</option>
                <option value="sqyd">Square Yards (Gaj)</option>
                <option value="bigha_assam">Assam Bigha (14,400 sq ft)</option>
                <option value="katha_assam">Assam Katha (2,880 sq ft)</option>
                <option value="lecha_assam">Assam Lecha (144 sq ft)</option>
                <option value="cent">Cent (435.6 sq ft)</option>
              </select>
            </label>
            <label className="grid gap-1">
              <span>Property Area</span>
              <input type="number" step="any" value={areaVal} onChange={(e) => setAreaVal(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="grid gap-1">
              <span>Circle Rate (INR / sq ft)</span>
              <input type="number" value={circleRate} onChange={(e) => setCircleRate(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label className="col-span-2 grid gap-1">
              <span>Asking / Market Price (INR)</span>
              <input type="number" value={askingInr} onChange={(e) => setAskingInr(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <button type="submit" className="col-span-2 rounded-lg bg-[#102A43] py-2 font-semibold text-white">
              Compare Circle Rate vs Market Ask
            </button>
          </form>

          {circleRes && (
            <div className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
              <p><strong>Normalized Area:</strong> {circleRes.area_sqft.toLocaleString()} sq ft ({circleRes.area_conversion_note})</p>
              <p><strong>Statutory Circle Baseline:</strong> {circleRes.circle_baseline_formatted}</p>
              <p><strong>Asking / Market Price:</strong> {circleRes.asking_or_market_formatted} (<strong>{circleRes.deviation_vs_circle_pct > 0 ? '+' : ''}{circleRes.deviation_vs_circle_pct}%</strong> vs circle rate)</p>
              <p className="text-[11px] text-slate-500">{circleRes.ml_model_coverage_note}</p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400">{circleRes.disclaimer}</p>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-bold">Official Indian Land-Record Portals & Access Matrix</h2>
          <p className="mt-1 text-xs text-slate-500">
            EstateLens respects authentication/CAPTCHA boundaries and documents authorized lookup channels only.
          </p>
          <div className="mt-4 space-y-2.5 text-xs">
            {(india.data?.portals || []).map((p: Record<string, any>) => (
              <div key={p.portal} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <strong className="text-slate-900 dark:text-white">{p.portal}</strong>
                  <a href={p.url} target="_blank" rel="noreferrer" className="text-teal-700 hover:underline dark:text-teal-400">
                    Portal
                  </a>
                </div>
                <p className="mt-0.5 text-slate-500">{p.scope} — {p.purpose}</p>
                <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">{p.access_status}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

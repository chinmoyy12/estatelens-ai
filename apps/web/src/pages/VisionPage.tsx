import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Camera, CheckCircle2, Layers, Upload } from 'lucide-react';
import { apiClient } from '../lib/client';

export function VisionPage() {
  const [photoResult, setPhotoResult] = useState<Record<string, any> | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);

  const [fpResult, setFpResult] = useState<Record<string, any> | null>(null);
  const [fpErr, setFpErr] = useState<string | null>(null);
  const [fpLoading, setFpLoading] = useState(false);
  const [knownScale, setKnownScale] = useState('');

  const ablation = useQuery({
    queryKey: ['multimodal-ablation'],
    queryFn: () => apiClient.getMultimodalAblation(),
  });

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setPhotoLoading(true);
    setPhotoErr(null);
    try {
      const res = await apiClient.analyzeVisionPhoto(file);
      setPhotoResult(res);
    } catch (e) {
      setPhotoErr(e instanceof Error ? e.message : 'Vision analysis failed');
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleFloorplanUpload = async (file: File | undefined) => {
    if (!file) return;
    setFpLoading(true);
    setFpErr(null);
    try {
      const scale = knownScale ? Number(knownScale) : undefined;
      const res = await apiClient.analyzeFloorplan(file, scale);
      setFpResult(res);
    } catch (e) {
      setFpErr(e instanceof Error ? e.message : 'Floor plan analysis failed');
    } finally {
      setFpLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Multimodal Computer Vision & Floor-Plan Lab</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Photo quality/condition inspection, experimental room-segmentation floor plans, and controlled multimodal ablation benchmarks.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Photo Analysis */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-teal-600" />
            <h2 className="font-display text-lg font-bold">Property Photograph Inspector</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Runs Laplacian blur variance, luminance exposure, perceptual dHash deduplication, JPEG ELA check, and HSV surface signals.
          </p>

          <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200">
            <Upload className="h-4 w-4 text-teal-600" />
            <span>{photoLoading ? 'Analysing image signals...' : 'Upload Property Photo (JPG / PNG / WebP)'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
            />
          </label>
          {photoErr && <p className="mt-2 text-xs text-rose-600">{photoErr}</p>}

          {photoResult && (
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                <div>
                  <span className="text-slate-400">Quality Score</span>
                  <p className="text-base font-bold">{photoResult.quality_assessment.overall_quality_score}/100</p>
                </div>
                <div>
                  <span className="text-slate-400">Resolution</span>
                  <p className="font-semibold">
                    {photoResult.dimensions.width}×{photoResult.dimensions.height}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Blur Variance</span>
                  <p className="font-semibold">{photoResult.quality_assessment.sharpness_laplacian_var}</p>
                </div>
              </div>

              {photoResult.quality_assessment.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  {photoResult.quality_assessment.warnings.map((w: string) => (
                    <div key={w} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <p className="font-semibold">Visually Observed Cues</p>
                {photoResult.detected_cues.length === 0 ? (
                  <p className="text-slate-500">No strong greenery, bright wall, or architectural trim cues detected.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {photoResult.detected_cues.map((c: Record<string, any>) => (
                      <li key={c.label} className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                          {c.label} ({c.evidence})
                        </span>
                        <span className="font-semibold">{Math.round(c.confidence * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-2.5 text-[11px] text-slate-500 dark:border-slate-700">
                <p><strong>Verification Status:</strong> {photoResult.evidence_classification.professionally_verified}</p>
              </div>
            </div>
          )}
        </section>

        {/* Experimental Floor-Plan Space Analyzer */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-teal-600" />
            <h2 className="font-display text-lg font-bold">Experimental Floor-Plan Space Analyzer</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Detects enclosed white rooms via connected-component segmentation. Refuses to invent dimensions unless total area is supplied.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              type="number"
              value={knownScale}
              onChange={(e) => setKnownScale(e.target.value)}
              placeholder="Optional total scale (sq ft)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]">
              <Upload className="h-3.5 w-3.5" />
              <span>{fpLoading ? 'Segmenting...' : 'Upload Floor Plan'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleFloorplanUpload(e.target.files?.[0])}
              />
            </label>
          </div>
          {fpErr && <p className="mt-2 text-xs text-rose-600">{fpErr}</p>}

          {fpResult && (
            <div className="mt-4 space-y-3 text-xs">
              <p className="font-semibold">
                Detected Enclosed Zones: {fpResult.detected_room_count} ({fpResult.scale_provided ? 'Scaled' : 'Unscaled relative shares only'})
              </p>
              {fpResult.rooms.length > 0 && (
                <>
                  <svg viewBox="0 0 100 100" className="h-44 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                    {fpResult.rooms.map((r: Record<string, any>) => (
                      <g key={r.room_id}>
                        <rect
                          x={r.bbox_norm.x * 100}
                          y={r.bbox_norm.y * 100}
                          width={r.bbox_norm.w * 100}
                          height={r.bbox_norm.h * 100}
                          fill="rgba(15, 118, 110, 0.22)"
                          stroke="#0F766E"
                          strokeWidth="0.8"
                        />
                        <text
                          x={(r.bbox_norm.x + r.bbox_norm.w / 2) * 100}
                          y={(r.bbox_norm.y + r.bbox_norm.h / 2) * 100}
                          fontSize="4"
                          textAnchor="middle"
                          fill="#0F172A"
                        >
                          {r.room_id} ({r.area_share_pct}%)
                        </text>
                      </g>
                    ))}
                  </svg>
                  <div className="max-h-36 overflow-y-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400">
                          <th className="py-1">Room</th>
                          <th className="py-1">Suggested Role</th>
                          <th className="py-1">Share</th>
                          <th className="py-1">Est. Sq Ft</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fpResult.rooms.map((r: Record<string, any>) => (
                          <tr key={r.room_id} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-1 font-semibold">{r.room_id}</td>
                            <td className="py-1">{r.suggested_label}</td>
                            <td className="py-1">{r.area_share_pct}%</td>
                            <td className="py-1">{r.estimated_sqft ? `${r.estimated_sqft} sq ft` : 'Scale not provided'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Controlled Multimodal Ablation Benchmark */}
      {ablation.data && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-bold">Controlled Multimodal Modality Ablation (Untouched Test Set)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Evaluated on identical group-disjoint splits ({ablation.data.train_size.toLocaleString()} train / {ablation.data.test_size.toLocaleString()} test).
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-4">Modality Set</th>
                  <th className="py-2 pr-4">Features</th>
                  <th className="py-2 pr-4">Test MAE (USD)</th>
                  <th className="py-2 pr-4">Test RMSE (USD)</th>
                  <th className="py-2 pr-4">Test R²</th>
                  <th className="py-2 pr-4">sMAPE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ablation.data.experiments.map((e: Record<string, any>) => (
                  <tr key={e.modality_set}>
                    <td className="py-2.5 pr-4 font-semibold">{e.modality_set}</td>
                    <td className="py-2.5 pr-4">{e.feature_count}</td>
                    <td className="py-2.5 pr-4">${Number(e.mae_usd).toLocaleString()}</td>
                    <td className="py-2.5 pr-4">${Number(e.rmse_usd).toLocaleString()}</td>
                    <td className="py-2.5 pr-4 font-bold text-teal-700 dark:text-teal-400">{e.r2}</td>
                    <td className="py-2.5 pr-4">{e.smape_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">{ablation.data.finding} {ablation.data.photo_modality_note}</p>
        </section>
      )}
    </div>
  );
}

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Code2,
  Database,
  Download,
  ExternalLink,
  GitFork,
  Globe,
  Puzzle,
  Server,
  Terminal,
} from 'lucide-react';
import { getApiBaseUrl, isGitHubPagesStaticMode, setApiBaseUrl } from '../lib/client';

const REPO_URL = 'https://github.com/chinmoyy12/estatelens-ai';

const DOWNLOAD_PACKAGES = [
  {
    title: 'Full Source Repository (ZIP)',
    subtitle: 'Complete monorepo: FastAPI backend, 14-model ML pipeline, React 19 PWA, WXT extension & tests',
    badge: 'Source · main',
    url: `${REPO_URL}/archive/refs/heads/main.zip`,
    icon: Code2,
  },
  {
    title: 'Full Source Archive (TAR.GZ)',
    subtitle: 'Compressed Unix tarball ideal for Linux servers, Docker deployments, and CI environments',
    badge: 'Source · tar.gz',
    url: `${REPO_URL}/archive/refs/heads/main.tar.gz`,
    icon: Terminal,
  },
  {
    title: 'Chrome Extension (MV3 Bundle)',
    subtitle: 'Unpacked Manifest V3 production build ready for chrome://extensions (Brave, Opera, Vivaldi, Chrome)',
    badge: 'v1.0.0 · ZIP',
    url: `${REPO_URL}/releases/download/v1.0.0/estatelens-extension-chrome-mv3.zip`,
    icon: Puzzle,
  },
  {
    title: 'Microsoft Edge Extension (MV3)',
    subtitle: 'Dedicated Edge Manifest V3 production bundle for edge://extensions Developer Mode',
    badge: 'v1.0.0 · ZIP',
    url: `${REPO_URL}/releases/download/v1.0.0/estatelens-extension-edge-mv3.zip`,
    icon: Puzzle,
  },
  {
    title: 'Mozilla Firefox Extension (MV2)',
    subtitle: 'Firefox-compatible WebExtension build ready for about:debugging temporary or signed add-on install',
    badge: 'v1.0.0 · ZIP',
    url: `${REPO_URL}/releases/download/v1.0.0/estatelens-extension-firefox-mv2.zip`,
    icon: Puzzle,
  },
  {
    title: 'Verified Dataset & ML Benchmarks',
    subtitle: '23,189 validated open-data transactions (CSV + ZSTD Parquet), quality logs, and 14-model reports',
    badge: 'v1.0.0 · ZIP',
    url: `${REPO_URL}/releases/download/v1.0.0/estatelens-dataset-and-benchmarks.zip`,
    icon: Database,
  },
];

export function DownloadsPage() {
  const [customUrl, setCustomUrl] = useState(getApiBaseUrl());
  const [healthResult, setHealthResult] = useState<string | null>(null);
  const staticMode = isGitHubPagesStaticMode();

  const testAndSaveBackend = async (e: React.FormEvent) => {
    e.preventDefault();
    setHealthResult(null);
    const trimmed = customUrl.trim().replace(/\/+$/, '');
    const healthUrl = trimmed.replace(/\/api\/v1$/, '') + '/health';
    try {
      const resp = await fetch(healthUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as { model_version?: string; status?: string };
      setHealthResult(`Connected (${json.status}, model ${json.model_version || 'loaded'}). Reloading...`);
      setTimeout(() => setApiBaseUrl(trimmed), 600);
    } catch (err) {
      setHealthResult(
        `Could not reach ${healthUrl}: ${err instanceof Error ? err.message : 'Network error'}. Start FastAPI locally first.`,
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Downloads, Extensions & Open-Source Contribution
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Download full source bundles, browser extensions, or the 23,189-record verified dataset to run locally, extend, and contribute.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`${REPO_URL}/fork`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E3A5F]"
          >
            <GitFork className="h-3.5 w-3.5" />
            Fork on GitHub
          </a>
          <a
            href={`${REPO_URL}/issues/new/choose`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Submit Issue / Feature
          </a>
        </div>
      </div>

      {/* Downloadable Artifacts Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {DOWNLOAD_PACKAGES.map((pkg) => {
          const Icon = pkg.icon;
          return (
            <motion.a
              key={pkg.title}
              href={pkg.url}
              target="_blank"
              rel="noreferrer"
              whileHover={{ y: -2 }}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="rounded-lg bg-teal-50 p-2 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {pkg.badge}
                  </span>
                </div>
                <h2 className="mt-3 font-display text-sm font-bold text-slate-900 dark:text-white">{pkg.title}</h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{pkg.subtitle}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400">
                <Download className="h-3.5 w-3.5" />
                Download Package
              </div>
            </motion.a>
          );
        })}
      </div>

      {/* Connect Live Backend API (for GitHub Pages -> Local / Hosted FastAPI) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-teal-600" />
            <h2 className="font-display text-base font-bold">Live Backend API Connection</h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              staticMode
                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                : 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
            }`}
          >
            <Globe className="h-3 w-3" />
            {staticMode ? 'GitHub Pages Static Snapshot Mode' : `API Target: ${getApiBaseUrl()}`}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Run FastAPI locally (`uvicorn apps.api.app.main:app --port 8000`) or deploy via Docker, then connect its `/api/v1` endpoint below to unlock live XGBoost predictions, Auth, PDF exports, Copilot, and SQLite/PostGIS sync right inside this UI.
        </p>

        <form onSubmit={testAndSaveBackend} className="mt-4 flex flex-wrap gap-2">
          <input
            type="url"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            aria-label="FastAPI Base URL"
            placeholder="http://127.0.0.1:8000/api/v1"
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Test & Connect API
          </button>
          <button
            type="button"
            onClick={() => setApiBaseUrl(null)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Reset Default
          </button>
        </form>
        {healthResult && <p className="mt-2 text-xs font-medium text-teal-700 dark:text-teal-400">{healthResult}</p>}
      </section>

      {/* Contributor Quickstart */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-bold">Quick Contributor Setup</h2>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">
          {`git clone ${REPO_URL}.git
cd estatelens-ai
python -m venv .venv && source .venv/bin/activate   # Windows: .\\.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
python -m ml.training.train
uvicorn apps.api.app.main:app --host 127.0.0.1 --port 8000

# In a second terminal:
pnpm install && pnpm dev:web`}
        </pre>
      </section>
    </div>
  );
}

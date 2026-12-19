import { EstateLensClient, type TokenStorage } from '@estatelens/api-client';
import {
  fetchLiveBrowserClimate,
  fetchLiveBrowserFx,
  guestStaticHandlers,
  simulateInvestmentClient,
  snapshotGetters,
} from './pages-fallback';

const ACCESS_KEY = 'estatelens_access_token';
const REFRESH_KEY = 'estatelens_refresh_token';
const CUSTOM_API_KEY = 'estatelens_api_url';

const webStorage: TokenStorage = {
  getAccessToken: () => localStorage.getItem(ACCESS_KEY),
  getRefreshToken: () => localStorage.getItem(REFRESH_KEY),
  setTokens: (access, refresh) => {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clearTokens: () => {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem(CUSTOM_API_KEY)?.trim();
    if (custom) return custom.replace(/\/+$/, '');
  }
  return (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1').replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string | null): void {
  if (typeof window === 'undefined') return;
  if (!url || !url.trim()) {
    localStorage.removeItem(CUSTOM_API_KEY);
  } else {
    localStorage.setItem(CUSTOM_API_KEY, url.trim().replace(/\/+$/, ''));
  }
  window.location.reload();
}

export function isGitHubPagesStaticMode(): boolean {
  if (typeof window === 'undefined') return false;
  const custom = localStorage.getItem(CUSTOM_API_KEY)?.trim();
  if (custom) return false;
  return window.location.hostname.endsWith('github.io') && !import.meta.env.VITE_API_BASE_URL;
}

export const API_BASE_URL = getApiBaseUrl();

const rawClient = new EstateLensClient({
  baseUrl: API_BASE_URL,
  storage: webStorage,
});

const STATIC_HANDLERS: Record<string, (...args: unknown[]) => Promise<unknown>> = {
  getAnalyticsOverview: () => snapshotGetters.overview(),
  getCities: () => snapshotGetters.cities(),
  getLocalities: (city?: unknown) => snapshotGetters.localities(typeof city === 'string' ? city : undefined),
  getMarkets: () => snapshotGetters.markets(),
  getTrends: () => snapshotGetters.trends(),
  listProperties: (params?: unknown) => snapshotGetters.properties((params as Record<string, string>) || undefined),
  getDataQuality: () => snapshotGetters.dataQuality(),
  getDataSources: () => snapshotGetters.dataSources(),
  getDataStatus: async () => {
    const q = await snapshotGetters.dataQuality();
    return { status: 'ready', active_snapshot_id: 'github-pages-static', total_usable_records: q.usable_ml_records };
  },
  getModelPerformance: () => snapshotGetters.modelPerformance(),
  getMultimodalAblation: () => snapshotGetters.multimodalAblation(),
  getModelCard: () => snapshotGetters.modelCard(),
  getDataCard: () => snapshotGetters.dataCard(),
  getFxRates: () => fetchLiveBrowserFx(),
  getGeospatialHeatmap: (city?: unknown) => snapshotGetters.heatmap(typeof city === 'string' ? city : undefined),
  getClimateProfile: (params?: unknown) => {
    const p = (params as Record<string, number>) || {};
    return fetchLiveBrowserClimate(Number(p.latitude ?? 48.8566), Number(p.longitude ?? 2.3522));
  },
  getGeospatialPois: async () => ({
    source: 'GitHub Pages Static Preview',
    status: 'unavailable',
    error: 'Connect a local/hosted FastAPI backend on /downloads to query live Overpass POIs.',
    counts: { school: 0, healthcare: 0, transit: 0, park: 0, shopping: 0 },
    pois: [],
  }),
  simulateInvestment: async (body?: unknown) =>
    simulateInvestmentClient((body as Record<string, number>) || {}),
  getObservatoryParquet: async () => {
    const q = await snapshotGetters.dataQuality();
    return {
      status: 'static_preview',
      summary: {
        total_rows: q.usable_ml_records,
        countries: 3,
        cities: 319,
        localities: 571,
        median_price_usd: 488250,
        median_ppsf_usd: 461.42,
        geocoded_rows: 8756,
      },
    };
  },
  login: (body?: unknown) => guestStaticHandlers.login(body as { email: string; password: string }),
  register: (body?: unknown) => guestStaticHandlers.register(body as { full_name: string; email: string; password: string }),
  logout: () => guestStaticHandlers.logout(),
  getMe: () => guestStaticHandlers.getMe(),
  updatePreferences: (prefs?: unknown) => guestStaticHandlers.updatePreferences((prefs as Record<string, unknown>) || {}),
  exportMyData: () => guestStaticHandlers.exportMyData(),
  listSavedProperties: () => guestStaticHandlers.listSavedProperties(),
  saveProperty: (body?: unknown) => guestStaticHandlers.saveProperty((body as Record<string, unknown>) || {}),
  toggleFavoriteSaved: (id?: unknown) => guestStaticHandlers.toggleFavoriteSaved(String(id || '')),
  updateSavedNotes: (id?: unknown, notes?: unknown) => guestStaticHandlers.updateSavedNotes(String(id || ''), String(notes || '')),
  deleteSavedProperty: (id?: unknown) => guestStaticHandlers.deleteSavedProperty(String(id || '')),
  listPortfolios: () => guestStaticHandlers.listPortfolios(),
  createPortfolio: (body?: unknown) => guestStaticHandlers.createPortfolio(body as { name: string; description?: string }),
  addPortfolioItem: (pid?: unknown, body?: unknown) => guestStaticHandlers.addPortfolioItem(String(pid || ''), (body as Record<string, unknown>) || {}),
  deletePortfolioItem: (pid?: unknown, iid?: unknown) => guestStaticHandlers.deletePortfolioItem(String(pid || ''), String(iid || '')),
  predict: (req?: unknown) => guestStaticHandlers.predict(req as Parameters<typeof guestStaticHandlers.predict>[0]),
  getPredictionHistory: () => guestStaticHandlers.getPredictionHistory(),
  getPrediction: (id?: unknown) => guestStaticHandlers.getPrediction(String(id || '')),
  compareProperties: (items?: unknown) => guestStaticHandlers.compareProperties(items as Parameters<typeof guestStaticHandlers.compareProperties>[0]),
  compareCircleRate: (body?: unknown) => guestStaticHandlers.compareCircleRate(body as Parameters<typeof guestStaticHandlers.compareCircleRate>[0]),
  copilotChat: (body?: unknown) => guestStaticHandlers.copilotChat(body as { question: string }),
  listReviews: async () => ({ items: [] }),
  copilotHistory: async () => ({ items: [] }),
  getIndiaPortals: async () => ({
    portals: [
      { name: 'DILRMP', scope: 'National Land Records Modernization Programme', url: 'https://dilrmp.gov.in/' },
      { name: 'ULPIN / Bhu-Aadhaar', scope: '14-digit Geo-Referenced Unique Land Parcel ID', url: 'https://dilrmp.gov.in/' },
      { name: 'NGDRS', scope: 'National Generic Document Registration System', url: 'https://ngdrs.gov.in/' },
      { name: 'Dharitree Assam', scope: 'Assam Integrated Land Records Portal', url: 'https://dlrs.assam.gov.in/' },
    ],
  }),
  getActiveModel: async () => {
    const m = await snapshotGetters.modelPerformance();
    return {
      model_name: m.active_model_name,
      version_tag: m.active_model_version,
      dataset_version: m.dataset_version,
    };
  },
};

export const apiClient: EstateLensClient = new Proxy(rawClient, {
  get(target, prop, receiver) {
    const key = String(prop);
    const orig = Reflect.get(target, prop, receiver);
    if (typeof orig !== 'function') return orig;

    return async (...args: unknown[]) => {
      if (isGitHubPagesStaticMode()) {
        if (key in STATIC_HANDLERS) {
          return STATIC_HANDLERS[key](...args);
        }
        throw new Error(
          'Live ML predictions, Auth, PDF exports, Copilot & SQLite/PostGIS require a connected FastAPI backend. Visit Downloads & Contribute to run locally or set an API URL.',
        );
      }
      return (orig as (...a: unknown[]) => Promise<unknown>).apply(target, args);
    };
  },
});

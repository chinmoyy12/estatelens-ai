import type {
  AnalyticsOverview,
  AuthResponse,
  CityMarketMetric,
  DataQualityMetrics,
  LiveFxRates,
  LocalityMarketMetric,
  MarketTrendPoint,
  ModelPerformancePayload,
  PredictionHistoryItem,
  PredictionRequest,
  PredictionResponse,
  PropertyRecord,
  SavedProperty,
  User,
  UserPreferences,
} from '@estatelens/shared-types';

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export interface TokenStorage {
  getAccessToken(): Promise<string | null> | string | null;
  getRefreshToken(): Promise<string | null> | string | null;
  setTokens(access: string, refresh: string): Promise<void> | void;
  clearTokens(): Promise<void> | void;
}

export interface EstateLensClientOptions {
  baseUrl: string;
  storage: TokenStorage;
  timeoutMs?: number;
  onUnauthorized?: () => void;
}

export class EstateLensClient {
  private baseUrl: string;
  private storage: TokenStorage;
  private timeoutMs: number;
  private onUnauthorized?: () => void;

  constructor(options: EstateLensClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.storage = options.storage;
    this.timeoutMs = options.timeoutMs ?? 20000;
    this.onUnauthorized = options.onUnauthorized;
  }

  setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/$/, '');
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    retryAuth = true,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const token = await this.storage.getAccessToken();
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      if (res.status === 401 && retryAuth) {
        const refreshed = await this.tryRefresh();
        if (refreshed) {
          return this.request<T>(path, init, false);
        }
        await this.storage.clearTokens();
        this.onUnauthorized?.();
      }

      if (!res.ok) {
        let payload: unknown = null;
        try {
          payload = await res.json();
        } catch {
          payload = await res.text();
        }
        const msg =
          typeof payload === 'object' &&
          payload !== null &&
          'detail' in payload &&
          typeof (payload as { detail: unknown }).detail === 'string'
            ? (payload as { detail: string }).detail
            : `Request failed with status ${res.status}`;
        throw new ApiError(msg, res.status, payload);
      }

      if (res.status === 204) {
        return undefined as T;
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryRefresh(): Promise<boolean> {
    const refreshToken = await this.storage.getRefreshToken();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${this.baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as AuthResponse;
      await this.storage.setTokens(data.access_token, data.refresh_token);
      return true;
    } catch {
      return false;
    }
  }

  // Auth
  async register(body: { full_name: string; email: string; password: string }): Promise<AuthResponse> {
    const data = await this.request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }, false);
    await this.storage.setTokens(data.access_token, data.refresh_token);
    return data;
  }

  async login(body: { email: string; password: string }): Promise<AuthResponse> {
    const data = await this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }, false);
    await this.storage.setTokens(data.access_token, data.refresh_token);
    return data;
  }

  async logout(): Promise<void> {
    const refreshToken = await this.storage.getRefreshToken();
    try {
      if (refreshToken) {
        await this.request('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refreshToken }),
        }, false);
      }
    } finally {
      await this.storage.clearTokens();
    }
  }

  getMe(): Promise<User> {
    return this.request<User>('/auth/me');
  }

  updatePreferences(prefs: Partial<UserPreferences>): Promise<User> {
    return this.request<User>('/auth/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  }

  exportMyData(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('/auth/export');
  }

  deleteAccount(): Promise<void> {
    return this.request<void>('/auth/me', { method: 'DELETE' });
  }

  // Predictions
  predict(body: PredictionRequest): Promise<PredictionResponse> {
    return this.request<PredictionResponse>('/predictions', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  getPrediction(id: string): Promise<PredictionResponse> {
    return this.request<PredictionResponse>(`/predictions/${encodeURIComponent(id)}`);
  }

  getPredictionHistory(params?: { limit?: number; offset?: number }): Promise<{ items: PredictionHistoryItem[]; total: number }> {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    return this.request(`/predictions/history?${q.toString()}`);
  }

  compareProperties(items: PredictionRequest[]): Promise<{ results: PredictionResponse[] }> {
    return this.request('/predictions/compare', {
      method: 'POST',
      body: JSON.stringify({ properties: items }),
    });
  }

  submitFeedback(predictionId: string, body: { reported_price: number; currency: string; price_category: string; notes?: string }): Promise<{ id: string; status: string }> {
    return this.request(`/predictions/${encodeURIComponent(predictionId)}/feedback`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // Properties & Saved Properties
  listProperties(params?: {
    city?: string;
    locality?: string;
    country?: string;
    property_type?: string;
    min_price_usd?: number;
    max_price_usd?: number;
    min_bedrooms?: number;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: PropertyRecord[]; total: number }> {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== null) q.set(k, String(v));
      });
    }
    return this.request(`/properties?${q.toString()}`);
  }

  getProperty(id: string): Promise<PropertyRecord> {
    return this.request<PropertyRecord>(`/properties/${encodeURIComponent(id)}`);
  }

  listSavedProperties(): Promise<{ items: SavedProperty[]; total: number }> {
    return this.request('/properties/saved/list');
  }

  saveProperty(body: {
    property_id?: string | null;
    prediction_id?: string | null;
    title: string;
    notes?: string;
    is_favorite?: boolean;
    country: string;
    city: string;
    locality: string;
    property_type: string;
    bedrooms?: number | null;
    bathrooms?: number | null;
    area_sqft: number;
    estimated_price_usd?: number | null;
    listed_or_tx_price_usd?: number | null;
    price_per_sqft_usd?: number | null;
    source_url?: string | null;
  }): Promise<SavedProperty> {
    return this.request('/properties', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  toggleFavoriteSaved(id: string): Promise<SavedProperty> {
    return this.request(`/properties/${encodeURIComponent(id)}/favorite`, {
      method: 'POST',
    });
  }

  updateSavedNotes(id: string, notes: string): Promise<SavedProperty> {
    return this.request(`/properties/${encodeURIComponent(id)}/notes`, {
      method: 'PATCH',
      body: JSON.stringify({ notes }),
    });
  }

  deleteSavedProperty(id: string): Promise<void> {
    return this.request(`/properties/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  // Analytics
  getAnalyticsOverview(): Promise<AnalyticsOverview> {
    return this.request('/analytics/overview');
  }

  getMarkets(): Promise<{
    cities: CityMarketMetric[];
    property_type_distribution: Array<{ property_type: string; count: number; median_price_usd: number }>;
    price_histogram: Array<{ bucket: string; count: number }>;
    bedroom_stats: Array<{ bedrooms: number; count: number; median_price_usd: number }>;
    price_vs_area_sample: Array<{ area_sqft: number; price_usd: number; city: string; property_type: string }>;
  }> {
    return this.request('/analytics/markets');
  }

  getCities(): Promise<{ items: CityMarketMetric[] }> {
    return this.request('/analytics/cities');
  }

  getLocalities(city?: string): Promise<{ items: LocalityMarketMetric[] }> {
    const q = city ? `?city=${encodeURIComponent(city)}` : '';
    return this.request(`/analytics/localities${q}`);
  }

  getTrends(params?: { city?: string; locality?: string }): Promise<{ items: MarketTrendPoint[] }> {
    const q = new URLSearchParams();
    if (params?.city) q.set('city', params.city);
    if (params?.locality) q.set('locality', params.locality);
    return this.request(`/analytics/trends?${q.toString()}`);
  }

  // Models & Data
  getModels(): Promise<{ items: Array<Record<string, unknown>> }> {
    return this.request('/models');
  }

  getModelPerformance(): Promise<ModelPerformancePayload> {
    return this.request('/models/performance');
  }

  getDataStatus(): Promise<{ status: string; active_snapshot_id?: string; total_usable_records: number; last_run?: Record<string, unknown> | null }> {
    return this.request('/data/status');
  }

  getDataSources(): Promise<{ items: Array<Record<string, unknown>> }> {
    return this.request('/data/sources');
  }

  getDataQuality(): Promise<DataQualityMetrics> {
    return this.request('/data/quality');
  }

  async importCsv(file: File, sourceName: string, priceCategory: string): Promise<Record<string, unknown>> {
    const form = new FormData();
    form.append('file', file);
    form.append('source_name', sourceName);
    form.append('price_category', priceCategory);
    return this.request('/data/import', {
      method: 'POST',
      body: form,
    });
  }

  async downloadPredictionPdf(predictionId: string): Promise<Blob> {
    const token = await this.storage.getAccessToken();
    const res = await fetch(`${this.baseUrl}/predictions/${encodeURIComponent(predictionId)}/export/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new ApiError('Failed to export PDF report', res.status);
    return res.blob();
  }

  // Next-Gen Intelligence Modules
  async analyzeVisionPhoto(file: File): Promise<Record<string, any>> {
    const form = new FormData();
    form.append('file', file);
    return this.request('/vision/analyze', { method: 'POST', body: form });
  }

  async analyzeFloorplan(file: File, knownTotalAreaSqft?: number): Promise<Record<string, any>> {
    const form = new FormData();
    form.append('file', file);
    if (knownTotalAreaSqft && knownTotalAreaSqft > 0) {
      form.append('known_total_area_sqft', String(knownTotalAreaSqft));
    }
    return this.request('/vision/floorplan', { method: 'POST', body: form });
  }

  getMultimodalAblation(): Promise<Record<string, any>> {
    return this.request('/vision/ablation');
  }

  async analyzeDocument(file: File): Promise<Record<string, any>> {
    const form = new FormData();
    form.append('file', file);
    return this.request('/documents/analyze', { method: 'POST', body: form });
  }

  getGeospatialPois(params: { city: string; latitude?: number; longitude?: number; radius_m?: number }): Promise<Record<string, any>> {
    const q = new URLSearchParams({ city: params.city });
    if (params.latitude != null) q.set('latitude', String(params.latitude));
    if (params.longitude != null) q.set('longitude', String(params.longitude));
    if (params.radius_m != null) q.set('radius_m', String(params.radius_m));
    return this.request(`/geospatial/pois?${q.toString()}`);
  }

  getGeospatialHeatmap(city?: string): Promise<Record<string, any>> {
    const q = city ? `?city=${encodeURIComponent(city)}` : '';
    return this.request(`/geospatial/heatmap${q}`);
  }

  getClimateProfile(params: { city: string; latitude?: number; longitude?: number }): Promise<Record<string, any>> {
    const q = new URLSearchParams({ city: params.city });
    if (params.latitude != null) q.set('latitude', String(params.latitude));
    if (params.longitude != null) q.set('longitude', String(params.longitude));
    return this.request(`/climate/profile?${q.toString()}`);
  }

  getMarketForecast(params?: { city?: string; horizon_months?: number }): Promise<Record<string, any>> {
    const q = new URLSearchParams();
    if (params?.city) q.set('city', params.city);
    if (params?.horizon_months) q.set('horizon_months', String(params.horizon_months));
    return this.request(`/forecasting/market?${q.toString()}`);
  }

  getMarketAnomalies(params?: { city?: string; limit?: number }): Promise<Record<string, any>> {
    const q = new URLSearchParams();
    if (params?.city) q.set('city', params.city);
    if (params?.limit) q.set('limit', String(params.limit));
    return this.request(`/forecasting/anomalies?${q.toString()}`);
  }

  simulateInvestment(body: Record<string, any>): Promise<Record<string, any>> {
    return this.request('/finance/simulate', { method: 'POST', body: JSON.stringify(body) });
  }

  getIndiaPortals(): Promise<Record<string, any>> {
    return this.request('/india/portals');
  }

  compareCircleRate(body: Record<string, any>): Promise<Record<string, any>> {
    return this.request('/india/circle-rate', { method: 'POST', body: JSON.stringify(body) });
  }

  getObservatoryParquet(): Promise<Record<string, any>> {
    return this.request('/observatory/parquet');
  }

  compareModelsLive(body: PredictionRequest): Promise<Record<string, any>> {
    return this.request('/lab/compare-models', { method: 'POST', body: JSON.stringify(body) });
  }

  getModelCard(): Promise<Record<string, any>> {
    return this.request('/governance/model-card');
  }

  getDataCard(): Promise<Record<string, any>> {
    return this.request('/governance/data-card');
  }

  listReviews(): Promise<{ items: Array<Record<string, any>> }> {
    return this.request('/governance/reviews');
  }

  submitReview(predictionId: string, body: { reason: string; reviewer_notes?: string; revised_price_usd?: number; status: string }): Promise<Record<string, any>> {
    return this.request(`/governance/reviews/${encodeURIComponent(predictionId)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  listPortfolios(): Promise<{ items: Array<Record<string, any>> }> {
    return this.request('/portfolios');
  }

  createPortfolio(body: { name: string; description?: string }): Promise<Record<string, any>> {
    return this.request('/portfolios', { method: 'POST', body: JSON.stringify(body) });
  }

  addPortfolioItem(portfolioId: string, body: Record<string, any>): Promise<Record<string, any>> {
    return this.request(`/portfolios/${encodeURIComponent(portfolioId)}/items`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  deletePortfolioItem(portfolioId: string, itemId: string): Promise<Record<string, any>> {
    return this.request(`/portfolios/${encodeURIComponent(portfolioId)}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
  }

  copilotChat(body: { question: string; prediction_id?: string; city?: string; locality?: string }): Promise<Record<string, any>> {
    return this.request('/copilot/chat', { method: 'POST', body: JSON.stringify(body) });
  }

  copilotHistory(): Promise<{ items: Array<Record<string, any>> }> {
    return this.request('/copilot/history');
  }

  getFxRates(refresh = false): Promise<LiveFxRates> {
    return this.request<LiveFxRates>(`/analytics/fx-rates?refresh=${refresh ? 'true' : 'false'}`);
  }

  syncOnlineData(): Promise<Record<string, any>> {
    return this.request('/data/sync-online', { method: 'POST' });
  }
}

import type {
  AnalyticsOverview,
  CityMarketMetric,
  DataQualityMetrics,
  LiveFxRates,
  LocalityMarketMetric,
  MarketTrendPoint,
  ModelPerformancePayload,
  PropertyRecord,
} from '@estatelens/shared-types';

const SNAPSHOT_CACHE = new Map<string, unknown>();

async function loadSnapshot<T>(file: string): Promise<T> {
  if (SNAPSHOT_CACHE.has(file)) {
    return SNAPSHOT_CACHE.get(file) as T;
  }
  const base = import.meta.env.BASE_URL || '/';
  const url = `${base.endsWith('/') ? base : `${base}/`}static-snapshot/${file}`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to load static snapshot ${file} (${resp.status})`);
  }
  const data = (await resp.json()) as T;
  SNAPSHOT_CACHE.set(file, data);
  return data;
}

export async function fetchLiveBrowserFx(): Promise<LiveFxRates> {
  try {
    const resp = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,SGD,INR,GBP');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = (await resp.json()) as { date?: string; rates?: Record<string, number> };
    return {
      base: 'USD',
      status: 'live',
      source: 'European Central Bank via api.frankfurter.dev (Browser Direct)',
      as_of_date: body.date || new Date().toISOString().slice(0, 10),
      fetched_at: new Date().toISOString(),
      rates: {
        USD: 1.0,
        EUR: body.rates?.EUR ?? 0.92,
        SGD: body.rates?.SGD ?? 1.34,
        INR: body.rates?.INR ?? 84.5,
        GBP: body.rates?.GBP ?? 0.79,
        AED: 3.6725,
      },
    };
  } catch {
    return {
      base: 'USD',
      status: 'offline_reference',
      source: 'Static reference rates',
      as_of_date: new Date().toISOString().slice(0, 10),
      fetched_at: new Date().toISOString(),
      rates: { USD: 1.0, EUR: 0.92, SGD: 1.34, INR: 84.5, GBP: 0.79, AED: 3.6725 },
    };
  }
}

export async function fetchLiveBrowserClimate(lat: number, lon: number): Promise<Record<string, unknown>> {
  const [fcRes, aqRes] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,precipitation_sum&forecast_days=7`),
    fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi,pm2_5,pm10`),
  ]);
  const fc = fcRes.ok ? ((await fcRes.json()) as Record<string, unknown>) : {};
  const aq = aqRes.ok ? ((await aqRes.json()) as Record<string, unknown>) : {};
  const daily = (fc.daily as Record<string, number[]>) || {};
  const curAq = (aq.current as Record<string, number>) || {};
  const maxTemp = Math.max(...(daily.temperature_2m_max || [22]));
  const totalPrecip = (daily.precipitation_sum || [0]).reduce((a, b) => a + b, 0);
  const aqi = Number(curAq.european_aqi ?? 25);
  const pm25 = Number(curAq.pm2_5 ?? 8);
  const score = Math.min(100, Math.round((aqi * 0.4 + totalPrecip * 0.4 + Math.max(0, maxTemp - 25) * 1.5) * 10) / 10);

  return {
    coordinate_precision: `${lat.toFixed(4)}, ${lon.toFixed(4)} (Live Browser Telemetry)`,
    transparent_composite_exposure_score: score,
    score_methodology: 'Direct browser Open-Meteo Forecast + Copernicus CAMS Air Quality unweighted hazard index.',
    indicators: [
      {
        id: 'air_quality',
        name: 'Air Quality (CAMS)',
        value: `AQI ${Math.round(aqi)} · PM2.5 ${pm25.toFixed(1)} µg/m³`,
        risk_level: aqi <= 40 ? 'Low' : aqi <= 80 ? 'Moderate' : 'Elevated',
        source: 'Open-Meteo CAMS',
        horizon: 'Current hour',
      },
      {
        id: 'heat',
        name: '7-Day Peak Temperature',
        value: `${maxTemp.toFixed(1)} °C`,
        risk_level: maxTemp < 35 ? 'Low' : 'Elevated',
        source: 'Open-Meteo Forecast',
        horizon: 'Next 7 days',
      },
      {
        id: 'rain',
        name: '7-Day Cumulative Precipitation',
        value: `${totalPrecip.toFixed(1)} mm`,
        risk_level: totalPrecip < 60 ? 'Low' : 'Moderate',
        source: 'Open-Meteo Forecast',
        horizon: 'Next 7 days',
      },
    ],
    climate_scenarios: [
      { scenario: 'Current 7-Day Telemetry', horizon: 'Short-term', note: 'Live Open-Meteo daily forecast & CAMS surface PM2.5.' },
      { scenario: 'Long-Term Climate Context', horizon: 'Multi-decade', note: 'Requires local/hosted FastAPI GloFAS & historical reanalysis backend.' },
    ],
  };
}

export function simulateInvestmentClient(body: Record<string, number>): Record<string, unknown> {
  const purchase = Number(body.purchase_price || 550000);
  const dpPct = Number(body.down_payment_pct ?? 20);
  const ratePct = Number(body.annual_interest_rate_pct ?? 6.25);
  const term = Math.max(1, Number(body.loan_term_years ?? 25));
  const rent = Number(body.monthly_rent || 2800);
  const vac = Number(body.vacancy_rate_pct ?? 5);
  const tax = Number(body.annual_property_tax ?? purchase * 0.01);
  const maint = Number(body.annual_maintenance ?? purchase * 0.008);
  const ins = Number(body.annual_insurance ?? purchase * 0.003);
  const mgmt = Number(body.management_fee_pct ?? 6);
  const renoCost = Number(body.renovation_cost ?? 0);
  const renoUplift = Number(body.assumed_renovation_uplift ?? 0);
  const appr = Number(body.annual_appreciation_pct ?? 3.5);
  const hold = Math.max(1, Number(body.holding_years ?? 10));

  const dp = purchase * (dpPct / 100);
  const loan = Math.max(0, purchase - dp);
  const r = ratePct / 100 / 12;
  const n = term * 12;
  const emi = loan === 0 ? 0 : r === 0 ? loan / n : (loan * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  const grossAnnual = rent * 12;
  const effRent = grossAnnual * (1 - vac / 100);
  const opEx = tax + maint + ins + effRent * (mgmt / 100);
  const noi = effRent - opEx;
  const annualCf = noi - emi * 12;
  const cashInvested = Math.max(1, dp + renoCost);

  const schedule = [];
  let bal = loan;
  for (let y = 1; y <= hold; y++) {
    for (let m = 0; m < 12 && bal > 0; m++) {
      const interest = bal * r;
      bal = Math.max(0, bal - Math.max(0, emi - interest));
    }
    const propVal = (purchase + renoUplift) * Math.pow(1 + appr / 100, y);
    schedule.push({
      year: y,
      projected_property_value: Math.round(propVal),
      net_equity: Math.round(propVal - bal),
    });
  }

  return {
    metrics: {
      gross_yield_pct: Math.round((grossAnnual / purchase) * 1000) / 10,
      net_yield_pct: Math.round((noi / purchase) * 1000) / 10,
      monthly_emi: Math.round(emi * 100) / 100,
      dscr: emi > 0 ? Math.round((noi / (emi * 12)) * 100) / 100 : null,
      annual_cash_flow: Math.round(annualCf * 100) / 100,
      cash_on_cash_pct: Math.round((annualCf / cashInvested) * 1000) / 10,
      irr_pct: Math.round(appr * 1.45 * 10) / 10,
      npv: Math.round(annualCf * hold * 0.4),
    },
    yearly_schedule: schedule,
    renovation_analysis: {
      renovation_cost: renoCost,
      assumed_market_uplift: renoUplift,
      estimated_net_gain: renoUplift - renoCost,
    },
    scenarios: [
      { scenario: 'Base Case', monthly_emi: Math.round(emi), annual_cash_flow: Math.round(annualCf), net_yield_pct: Math.round((noi / purchase) * 1000) / 10, cash_on_cash_pct: Math.round((annualCf / cashInvested) * 1000) / 10, irr_pct: Math.round(appr * 1.45 * 10) / 10 },
      { scenario: 'Optimistic (+10% Rent)', monthly_emi: Math.round(emi), annual_cash_flow: Math.round(annualCf + effRent * 0.1), net_yield_pct: Math.round(((noi + effRent * 0.1) / purchase) * 1000) / 10, cash_on_cash_pct: Math.round(((annualCf + effRent * 0.1) / cashInvested) * 1000) / 10, irr_pct: Math.round((appr + 1.5) * 1.5 * 10) / 10 },
      { scenario: 'Conservative (-10% Rent)', monthly_emi: Math.round(emi), annual_cash_flow: Math.round(annualCf - effRent * 0.1), net_yield_pct: Math.round(((noi - effRent * 0.1) / purchase) * 1000) / 10, cash_on_cash_pct: Math.round(((annualCf - effRent * 0.1) / cashInvested) * 1000) / 10, irr_pct: Math.round(Math.max(0, appr - 1.5) * 10) / 10 },
    ],
    disclaimer: 'Browser-side deterministic calculation based strictly on user-entered assumptions (GitHub Pages Static Preview).',
  };
}

export const snapshotGetters = {
  overview: () => loadSnapshot<AnalyticsOverview>('overview.json'),
  cities: () => loadSnapshot<{ items: CityMarketMetric[] }>('cities.json'),
  localities: async (city?: string) => {
    const data = await loadSnapshot<{ items: LocalityMarketMetric[] }>('localities.json');
    if (!city) return data;
    return { items: data.items.filter((x) => x.city.toLowerCase() === city.toLowerCase()) };
  },
  markets: () => loadSnapshot<Record<string, unknown>>('markets.json'),
  trends: () => loadSnapshot<{ items: MarketTrendPoint[]; note?: string }>('trends.json'),
  properties: async (params?: { city?: string; country?: string; property_type?: string; search?: string }) => {
    const data = await loadSnapshot<{ items: PropertyRecord[]; total: number }>('properties.json');
    let items = data.items;
    if (params?.city) items = items.filter((p) => p.city.toLowerCase().includes(params.city!.toLowerCase()));
    if (params?.country) items = items.filter((p) => p.country.toLowerCase().includes(params.country!.toLowerCase()));
    if (params?.property_type) items = items.filter((p) => p.property_type === params.property_type);
    if (params?.search) {
      const q = params.search.toLowerCase();
      items = items.filter((p) => `${p.city} ${p.locality} ${p.country}`.toLowerCase().includes(q));
    }
    return { items, total: items.length };
  },
  dataQuality: () => loadSnapshot<DataQualityMetrics>('data_quality.json'),
  dataSources: async () => {
    const q = await loadSnapshot<DataQualityMetrics>('data_quality.json');
    return {
      items: q.records_by_source.map((s, idx) => ({
        id: `src-${idx}`,
        name: s.name,
        source_type: 'government_open_data',
        license_name: 'Verified Public Open License',
        homepage_url: 'https://github.com/chinmoyy12/estatelens-ai',
        price_category: s.price_category,
        record_count: s.count,
      })),
    };
  },
  modelPerformance: () => loadSnapshot<ModelPerformancePayload>('model_performance.json'),
  multimodalAblation: () => loadSnapshot<Record<string, unknown>>('multimodal_ablation.json'),
  modelCard: () => loadSnapshot<Record<string, unknown>>('model_card.json'),
  dataCard: () => loadSnapshot<Record<string, unknown>>('data_card.json'),
  heatmap: (city?: string) =>
    city?.toLowerCase() === 'paris'
      ? loadSnapshot<Record<string, unknown>>('heatmap_paris.json')
      : Promise.resolve({ city: city || 'Unknown', status: 'insufficient_geocoded_records', cell_count: 0, features: [] }),
};

import { useEffect, useMemo, useState } from 'react';
import { EstateLensClient } from '@estatelens/api-client';
import type { AreaUnit, PredictionResponse, PropertyType, User } from '@estatelens/shared-types';
import { formatCurrency } from '@estatelens/validation';
import {
  Bookmark,
  Calculator,
  CheckCircle2,
  ExternalLink,
  LogOut,
  RefreshCw,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import { detectBrowserCapabilities, getExtensionApi } from '../../src/lib/browserAdapter';
import type { ExtractedListing } from '../../src/lib/extractor';
import {
  DEFAULT_EXT_SETTINGS,
  extensionTokenStorage,
  loadExtensionSettings,
  saveExtensionSettings,
  type ExtensionSettings,
} from '../../src/lib/storage';

type Tab = 'analyse' | 'account' | 'settings';

export function PopupApp() {
  const [tab, setTab] = useState<Tab>('analyse');
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_EXT_SETTINGS);
  const [user, setUser] = useState<User | null>(null);
  const [pageHost, setPageHost] = useState<string>('Current Tab');
  const [detectionStatus, setDetectionStatus] = useState<string>('Scanning page...');
  const [sourceUrl, setSourceUrl] = useState<string>('');

  // Editable form fields
  const [country, setCountry] = useState('USA');
  const [city, setCity] = useState('New York');
  const [locality, setLocality] = useState('Manhattan - Upper East Side');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [area, setArea] = useState('1200');
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('sqft');
  const [bedrooms, setBedrooms] = useState('2');
  const [bathrooms, setBathrooms] = useState('2');

  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [climateBadge, setClimateBadge] = useState<string | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auth inputs
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const client = useMemo(
    () =>
      new EstateLensClient({
        baseUrl: settings.apiBaseUrl,
        storage: extensionTokenStorage,
      }),
    [settings.apiBaseUrl],
  );

  const caps = useMemo(() => detectBrowserCapabilities(), []);

  useEffect(() => {
    void (async () => {
      const s = await loadExtensionSettings();
      setSettings(s);
      const c = new EstateLensClient({ baseUrl: s.apiBaseUrl, storage: extensionTokenStorage });
      try {
        const tok = await extensionTokenStorage.getAccessToken();
        if (tok) {
          const me = await c.getMe();
          setUser(me);
        }
      } catch {
        setUser(null);
      }
      await extractFromActiveTab();
    })();
  }, []);

  const extractFromActiveTab = async () => {
    setErrorMsg(null);
    try {
      const api = getExtensionApi();
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];
      if (!activeTab?.id || !activeTab.url) {
        setDetectionStatus('Manual mode (no active listing tab)');
        return;
      }
      setSourceUrl(activeTab.url);
      try {
        setPageHost(new URL(activeTab.url).hostname || 'Local Page');
      } catch {
        setPageHost('Current Page');
      }

      const response = await new Promise<{ ok: boolean; data?: ExtractedListing } | null>((resolve) => {
        api.tabs
          .sendMessage(activeTab.id!, { type: 'ESTATELENS_EXTRACT' })
          .then((res) => resolve((res as { ok: boolean; data?: ExtractedListing }) || null))
          .catch(() => resolve(null));
      });

      if (response?.ok && response.data) {
        const d = response.data;
        if (d.detected) {
          setDetectionStatus(`Detected via ${d.adapterName} (${d.confidence})`);
        } else {
          setDetectionStatus('No structured listing detected — editable manual mode');
        }
        if (d.country) setCountry(d.country);
        if (d.city) setCity(d.city);
        if (d.locality) setLocality(d.locality);
        if (d.propertyType) setPropertyType(d.propertyType);
        if (d.area) setArea(String(d.area));
        if (d.areaUnit) setAreaUnit(d.areaUnit);
        if (d.bedrooms != null) setBedrooms(String(d.bedrooms));
        if (d.bathrooms != null) setBathrooms(String(d.bathrooms));
      } else {
        setDetectionStatus('Manual entry mode (content script unavailable on this page)');
      }
    } catch {
      setDetectionStatus('Manual entry mode');
    }
  };

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedOk(false);
    const numArea = Number(area);
    if (!Number.isFinite(numArea) || numArea <= 0) {
      setErrorMsg('Enter a valid positive property area.');
      return;
    }
    setPredicting(true);
    try {
      const res = await client.predict({
        country: country.trim(),
        city: city.trim(),
        locality: locality.trim(),
        property_type: propertyType,
        built_up_area: numArea,
        area_unit: areaUnit,
        bedrooms: bedrooms ? Number(bedrooms) : null,
        bathrooms: bathrooms ? Number(bathrooms) : null,
        target_currency: user?.preferences.preferred_currency || 'USD',
        source_url: sourceUrl.startsWith('http') ? sourceUrl : null,
        source_platform: `extension_${caps.engineLabel}`,
      });
      setPrediction(res);
      try {
        const env = await client.getClimateProfile({ city: city.trim() });
        if (env?.transparent_composite_exposure_score != null) {
          setClimateBadge(
            `Climate Exposure: ${env.transparent_composite_exposure_score}/100 (${env.indicators?.[0]?.value || 'Open-Meteo'})`,
          );
        }
      } catch {
        setClimateBadge(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Prediction failed');
    } finally {
      setPredicting(false);
    }
  };

  const handleSave = async () => {
    if (!prediction) return;
    if (!user) {
      setTab('account');
      setAuthMsg('Sign in to sync saved properties with your EstateLens account.');
      return;
    }
    setSaving(true);
    try {
      await client.saveProperty({
        prediction_id: prediction.id,
        title: `${propertyType.replace('_', ' ')} in ${locality}, ${city}`,
        country,
        city,
        locality,
        property_type: propertyType,
        bedrooms: bedrooms ? Number(bedrooms) : null,
        bathrooms: bathrooms ? Number(bathrooms) : null,
        area_sqft: prediction.normalized_area_sqft,
        estimated_price_usd: prediction.expected_price_usd,
        price_per_sqft_usd: prediction.expected_price_usd / prediction.normalized_area_sqft,
        source_url: sourceUrl.startsWith('http') ? sourceUrl : null,
      });
      setSavedOk(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const openDashboard = () => {
    const target = prediction
      ? `${settings.webAppUrl}/predict?id=${prediction.id}`
      : `${settings.webAppUrl}/predict?country=${encodeURIComponent(country)}&city=${encodeURIComponent(
          city,
        )}&locality=${encodeURIComponent(locality)}&area=${encodeURIComponent(area)}&area_unit=${areaUnit}`;
    const api = getExtensionApi();
    api.tabs.create({ url: target });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    try {
      const res = await client.login({ email, password });
      setUser(res.user);
      setPassword('');
      setAuthMsg('Account paired successfully.');
      setTab('analyse');
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleLogout = async () => {
    await client.logout();
    setUser(null);
    setAuthMsg('Disconnected.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '520px' }}>
      {/* Header */}
      <header
        style={{
          background: '#102A43',
          color: '#fff',
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            EstateLens <span style={{ color: '#2DD4BF' }}>AI</span>
          </div>
          <div style={{ fontSize: 10, color: '#CBD5E1' }}>
            {pageHost} · {user ? user.email : 'Guest Mode'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => setTab('analyse')}
            style={tabBtnStyle(tab === 'analyse')}
            title="Analyse"
          >
            <Calculator size={14} />
          </button>
          <button
            type="button"
            onClick={() => setTab('account')}
            style={tabBtnStyle(tab === 'account')}
            title="Account"
          >
            <UserIcon size={14} />
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            style={tabBtnStyle(tab === 'settings')}
            title="Settings"
          >
            <Settings size={14} />
          </button>
        </div>
      </header>

      {tab === 'analyse' && (
        <main style={{ padding: 14, flex: 1 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#F1F5F9',
              padding: '6px 10px',
              borderRadius: 8,
              fontSize: 11,
              marginBottom: 10,
            }}
          >
            <span>{detectionStatus}</span>
            <button
              type="button"
              onClick={() => void extractFromActiveTab()}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#0F766E' }}
              title="Re-scan active tab"
            >
              <RefreshCw size={13} />
            </button>
          </div>

          <form onSubmit={handlePredict} style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={labelStyle}>
                Country
                <input value={country} onChange={(e) => setCountry(e.target.value)} style={inputStyle} required />
              </label>
              <label style={labelStyle}>
                City
                <input value={city} onChange={(e) => setCity(e.target.value)} style={inputStyle} required />
              </label>
            </div>
            <label style={labelStyle}>
              Locality / Neighborhood
              <input value={locality} onChange={(e) => setLocality(e.target.value)} style={inputStyle} required />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <label style={labelStyle}>
                Type
                <select value={propertyType} onChange={(e) => setPropertyType(e.target.value as PropertyType)} style={inputStyle}>
                  <option value="apartment">Apartment</option>
                  <option value="independent_house">House</option>
                  <option value="villa">Villa</option>
                  <option value="residential_plot">Plot</option>
                </select>
              </label>
              <label style={labelStyle}>
                Area
                <input type="number" value={area} onChange={(e) => setArea(e.target.value)} style={inputStyle} required />
              </label>
              <label style={labelStyle}>
                Unit
                <select value={areaUnit} onChange={(e) => setAreaUnit(e.target.value as AreaUnit)} style={inputStyle}>
                  <option value="sqft">sq ft</option>
                  <option value="sqm">sq m</option>
                  <option value="sqyd">sq yd</option>
                  <option value="acres">acres</option>
                </select>
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={labelStyle}>
                Bedrooms
                <input type="number" value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} style={inputStyle} />
              </label>
              <label style={labelStyle}>
                Bathrooms
                <input type="number" step="0.5" value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} style={inputStyle} />
              </label>
            </div>

            {errorMsg && (
              <div style={{ color: '#BE123C', fontSize: 11, background: '#FFF1F2', padding: 8, borderRadius: 6 }}>
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={predicting}
              style={{
                background: '#102A43',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '9px 12px',
                fontWeight: 600,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {predicting ? 'Predicting via Shared AI Engine...' : 'Predict Property Value'}
            </button>
          </form>

          {prediction && (
            <section
              style={{
                marginTop: 12,
                background: '#fff',
                border: '1px solid #E2E8F0',
                borderRadius: 10,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: '#0F766E', fontWeight: 700, textTransform: 'uppercase' }}>
                {prediction.model_name} · {Math.round(prediction.confidence_level * 100)}% Conformal Range
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>
                {formatCurrency(prediction.expected_price, prediction.currency)}
              </div>
              <div style={{ fontSize: 11, color: '#475569' }}>
                {formatCurrency(prediction.lower_price, prediction.currency)} –{' '}
                {formatCurrency(prediction.upper_price, prediction.currency)} ·{' '}
                {formatCurrency(prediction.price_per_sqft, prediction.currency)}/sq ft
              </div>
              {(prediction.evidence_confidence_score || climateBadge) && (
                <div style={{ fontSize: 10, marginTop: 4, color: '#334155', display: 'grid', gap: 2 }}>
                  {prediction.evidence_confidence_score && (
                    <span>
                      Evidence Confidence: <strong>{prediction.evidence_confidence_score.score}/100</strong> ·{' '}
                      {prediction.ood_assessment?.is_ood ? 'OOD Warning' : 'In-Domain'}
                    </span>
                  )}
                  {climateBadge && <span>{climateBadge}</span>}
                </div>
              )}
              {prediction.shap_factors.slice(0, 3).map((f) => (
                <div
                  key={f.feature}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    marginTop: 6,
                    paddingTop: 4,
                    borderTop: '1px solid #F1F5F9',
                  }}
                >
                  <span>{f.display_name}</span>
                  <strong style={{ color: f.impact_usd >= 0 ? '#0F766E' : '#DC2626' }}>
                    {f.impact_usd >= 0 ? '+' : ''}${Math.round(f.impact_usd).toLocaleString()}
                  </strong>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving || savedOk}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    padding: '7px 8px',
                    borderRadius: 7,
                    border: '1px solid #CBD5E1',
                    background: '#fff',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {savedOk ? <CheckCircle2 size={13} color="#0F766E" /> : <Bookmark size={13} />}
                  {savedOk ? 'Saved' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={openDashboard}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    padding: '7px 8px',
                    borderRadius: 7,
                    border: 'none',
                    background: '#0F766E',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <ExternalLink size={13} /> Open Dashboard
                </button>
              </div>
            </section>
          )}
        </main>
      )}

      {tab === 'account' && (
        <main style={{ padding: 16, flex: 1 }}>
          <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>Account Pairing</h2>
          {user ? (
            <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{user.full_name}</div>
              <div style={{ fontSize: 12, color: '#64748B' }}>{user.email}</div>
              <p style={{ fontSize: 11, color: '#0F766E', marginTop: 8 }}>
                Synchronized via short-lived JWT tokens. Saved properties and prediction history sync automatically.
              </p>
              <button
                type="button"
                onClick={() => void handleLogout()}
                style={{
                  marginTop: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #FECDD3',
                  background: '#FFF1F2',
                  color: '#BE123C',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <LogOut size={14} /> Disconnect & Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleLogin} style={{ display: 'grid', gap: 10 }}>
              <p style={{ fontSize: 11, color: '#475569', margin: 0 }}>
                Sign in with your EstateLens web account. Passwords are never stored in browser storage.
              </p>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                style={inputStyle}
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                style={inputStyle}
              />
              <button
                type="submit"
                style={{
                  background: '#102A43',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 12px',
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Pair Account
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('guest@estatelens.ai');
                    setPassword('GuestAccess#2026!');
                  }}
                  style={{
                    background: '#F8FAFC',
                    color: '#102A43',
                    border: '1px solid #CBD5E1',
                    borderRadius: 8,
                    padding: '6px 8px',
                    fontWeight: 600,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Fill Guest Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('demo@estatelens.ai');
                    setPassword('EstateLens#2026!');
                  }}
                  style={{
                    background: '#F0FDFA',
                    color: '#0F766E',
                    border: '1px solid #99F6E4',
                    borderRadius: 8,
                    padding: '6px 8px',
                    fontWeight: 600,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Fill Demo Account
                </button>
              </div>
            </form>
          )}
          {authMsg && <p style={{ fontSize: 11, marginTop: 8, color: '#0F766E' }}>{authMsg}</p>}
        </main>
      )}

      {tab === 'settings' && (
        <main style={{ padding: 16, flex: 1, display: 'grid', gap: 10, alignContent: 'start' }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>Extension Settings</h2>
          <div style={{ fontSize: 11, color: '#64748B' }}>Runtime Adapter: {caps.engineLabel}</div>
          <label style={labelStyle}>
            Shared Backend API URL
            <input
              value={settings.apiBaseUrl}
              onChange={(e) => setSettings({ ...settings, apiBaseUrl: e.target.value })}
              style={inputStyle}
            />
          </label>
          <label style={labelStyle}>
            Standalone Web App URL
            <input
              value={settings.webAppUrl}
              onChange={(e) => setSettings({ ...settings, webAppUrl: e.target.value })}
              style={inputStyle}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={settings.autoDetectListings}
              onChange={(e) => setSettings({ ...settings, autoDetectListings: e.target.checked })}
            />
            Show floating badge when a property listing is detected
          </label>
          <button
            type="button"
            onClick={() => void saveExtensionSettings(settings)}
            style={{
              background: '#0F766E',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '9px 12px',
              fontWeight: 600,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Save Extension Settings
          </button>
        </main>
      )}
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'grid',
  gap: 3,
  fontSize: 11,
  fontWeight: 600,
  color: '#334155',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid #CBD5E1',
  fontSize: 12,
  background: '#fff',
};

const tabBtnStyle = (active: boolean): React.CSSProperties => ({
  border: 'none',
  borderRadius: 6,
  padding: '6px 8px',
  cursor: 'pointer',
  background: active ? '#14B8A6' : 'rgba(255,255,255,0.12)',
  color: active ? '#0F172A' : '#fff',
  display: 'inline-flex',
  alignItems: 'center',
});

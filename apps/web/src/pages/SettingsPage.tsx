import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { User, UserPreferences } from '@estatelens/shared-types';
import { Download, Lock, Puzzle, Save, Trash2 } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function SettingsPage() {
  const { user, loading, updatePreferences, logout } = useAuth();

  if (loading) {
    return <div className="h-48 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />;
  }

  if (!user) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 font-display text-xl font-bold">Sign in to manage Settings</h1>
        <Link
          to="/auth"
          className="mt-4 inline-block rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white"
        >
          Sign In / Register
        </Link>
      </div>
    );
  }

  return <SettingsForm user={user} updatePreferences={updatePreferences} logout={logout} />;
}

function SettingsForm({
  user,
  updatePreferences,
  logout,
}: {
  user: User;
  updatePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
  logout: () => Promise<void>;
}) {
  const [currency, setCurrency] = useState(user.preferences?.preferred_currency || 'USD');
  const [areaUnit, setAreaUnit] = useState<'sqft' | 'sqm' | 'sqyd' | 'acres'>(
    user.preferences?.preferred_area_unit || 'sqft',
  );
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(user.preferences?.theme || 'light');
  const [defaultCountry, setDefaultCountry] = useState(user.preferences?.default_country || '');
  const [defaultCity, setDefaultCity] = useState(user.preferences?.default_city || '');
  const [autoDetect, setAutoDetect] = useState(user.preferences?.extension_auto_detect ?? true);
  const [consent, setConsent] = useState(user.preferences?.consent_analytics ?? true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user.preferences) {
      setCurrency(user.preferences.preferred_currency);
      setAreaUnit(user.preferences.preferred_area_unit);
      setTheme(user.preferences.theme);
      setDefaultCountry(user.preferences.default_country || '');
      setDefaultCity(user.preferences.default_city || '');
      setAutoDetect(user.preferences.extension_auto_detect);
      setConsent(user.preferences.consent_analytics);
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    await updatePreferences({
      preferred_currency: currency,
      preferred_area_unit: areaUnit,
      theme,
      default_country: defaultCountry || null,
      default_city: defaultCity || null,
      extension_auto_detect: autoDetect,
      consent_analytics: consent,
    });
    setStatusMsg('Preferences saved and synchronized.');
  };

  const handleExport = async () => {
    const data = await apiClient.exportMyData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'estatelens-my-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Permanently delete your account, saved properties, and prediction history?')) return;
    await apiClient.deleteAccount();
    await logout();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Account & Extension Settings</h1>
        <p className="text-sm text-slate-500">Manage valuation defaults, privacy controls, and browser extension pairing.</p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Preferred Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="Preferred Currency"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="USD">USD ($)</option>
              <option value="SGD">SGD (S$)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="INR">INR (₹)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Preferred Area Unit</label>
            <select
              value={areaUnit}
              onChange={(e) => setAreaUnit(e.target.value as typeof areaUnit)}
              aria-label="Preferred Area Unit"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="sqft">Square Feet (sq ft)</option>
              <option value="sqm">Square Metres (sq m)</option>
              <option value="sqyd">Square Yards (sq yd)</option>
              <option value="acres">Acres</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as typeof theme)}
              aria-label="Theme"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="light">Light (Warm Editorial)</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Default City</label>
            <input
              value={defaultCity}
              onChange={(e) => setDefaultCity(e.target.value)}
              placeholder="e.g. New York"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={autoDetect} onChange={(e) => setAutoDetect(e.target.checked)} />
            <span>Enable browser extension listing indicator on supported property pages (user-controlled)</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Store prediction history & saved properties in my EstateLens account</span>
          </label>
        </div>

        {statusMsg && <p className="text-xs font-medium text-teal-700 dark:text-teal-400">{statusMsg}</p>}

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A5F]"
        >
          <Save className="h-4 w-4" /> Save Preferences
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Puzzle className="h-4 w-4 text-teal-600" />
          <h2 className="font-display text-base font-semibold">Browser Extension Pairing</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Sign in inside the EstateLens Browser Extension popup using <strong>{user.email}</strong> to automatically
          sync saved properties, prediction history, and your currency/unit preferences over short-lived JWT tokens.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
        >
          <Download className="h-4 w-4" /> Export Account Data (JSON)
        </button>
        <button
          type="button"
          onClick={handleDeleteAccount}
          className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <Trash2 className="h-4 w-4" /> Delete Account
        </button>
      </div>
    </div>
  );
}

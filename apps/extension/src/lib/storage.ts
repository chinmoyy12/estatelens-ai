import type { TokenStorage } from '@estatelens/api-client';
import { getExtensionApi } from './browserAdapter';

const ACCESS_KEY = 'estatelens_ext_access_token';
const REFRESH_KEY = 'estatelens_ext_refresh_token';
const SETTINGS_KEY = 'estatelens_ext_settings';

export interface ExtensionSettings {
  apiBaseUrl: string;
  webAppUrl: string;
  autoDetectListings: boolean;
}

export const DEFAULT_EXT_SETTINGS: ExtensionSettings = {
  apiBaseUrl: import.meta.env.WXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api/v1',
  webAppUrl: import.meta.env.WXT_PUBLIC_WEB_APP_URL || 'http://localhost:5173',
  autoDetectListings: true,
};

async function storageGet(keys: string[]): Promise<Record<string, unknown>> {
  const api = getExtensionApi();
  return (await api.storage.local.get(keys)) || {};
}

async function storageSet(items: Record<string, unknown>): Promise<void> {
  const api = getExtensionApi();
  await api.storage.local.set(items);
}

async function storageRemove(keys: string[]): Promise<void> {
  const api = getExtensionApi();
  await api.storage.local.remove(keys);
}

export const extensionTokenStorage: TokenStorage = {
  async getAccessToken() {
    const res = await storageGet([ACCESS_KEY]);
    return (res[ACCESS_KEY] as string) || null;
  },
  async getRefreshToken() {
    const res = await storageGet([REFRESH_KEY]);
    return (res[REFRESH_KEY] as string) || null;
  },
  async setTokens(access, refresh) {
    await storageSet({ [ACCESS_KEY]: access, [REFRESH_KEY]: refresh });
  },
  async clearTokens() {
    await storageRemove([ACCESS_KEY, REFRESH_KEY]);
  },
};

export async function loadExtensionSettings(): Promise<ExtensionSettings> {
  try {
    const res = await storageGet([SETTINGS_KEY]);
    const saved = (res[SETTINGS_KEY] as Partial<ExtensionSettings>) || {};
    return { ...DEFAULT_EXT_SETTINGS, ...saved };
  } catch {
    return DEFAULT_EXT_SETTINGS;
  }
}

export async function saveExtensionSettings(next: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await loadExtensionSettings();
  const merged = { ...current, ...next };
  await storageSet({ [SETTINGS_KEY]: merged });
  return merged;
}

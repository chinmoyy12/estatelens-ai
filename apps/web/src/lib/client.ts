import { EstateLensClient, type TokenStorage } from '@estatelens/api-client';

const ACCESS_KEY = 'estatelens_access_token';
const REFRESH_KEY = 'estatelens_refresh_token';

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

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1';

export const apiClient = new EstateLensClient({
  baseUrl: API_BASE_URL,
  storage: webStorage,
});

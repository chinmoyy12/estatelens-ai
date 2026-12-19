import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User, UserPreferences } from '@estatelens/shared-types';
import { apiClient } from './client';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updatePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('estatelens_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('estatelens_theme', theme);
  }, [theme]);

  const refreshUser = async () => {
    const token = localStorage.getItem('estatelens_access_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiClient.getMe();
      setUser(me);
      if (me.preferences?.theme === 'dark' || me.preferences?.theme === 'light') {
        setTheme(me.preferences.theme);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshUser();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiClient.login({ email, password });
    setUser(res.user);
    if (res.user.preferences?.theme === 'dark' || res.user.preferences?.theme === 'light') {
      setTheme(res.user.preferences.theme);
    }
  };

  const register = async (fullName: string, email: string, password: string) => {
    const res = await apiClient.register({ full_name: fullName, email, password });
    setUser(res.user);
  };

  const logout = async () => {
    await apiClient.logout();
    setUser(null);
  };

  const updatePreferences = async (prefs: Partial<UserPreferences>) => {
    const updated = await apiClient.updatePreferences(prefs);
    setUser(updated);
    if (prefs.theme === 'dark' || prefs.theme === 'light') {
      setTheme(prefs.theme);
    }
  };

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (user) {
      void updatePreferences({ theme: next }).catch(() => undefined);
    }
  };

  const setThemeMode = (mode: 'light' | 'dark' | 'system') => {
    const resolved =
      mode === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : mode;
    setTheme(resolved);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        theme,
        toggleTheme,
        setThemeMode,
        login,
        register,
        logout,
        refreshUser,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

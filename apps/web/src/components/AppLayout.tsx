import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Bookmark,
  Bot,
  Briefcase,
  Building2,
  Calculator,
  Camera,
  CloudRain,
  Cpu,
  Database,
  Download,
  FileText,
  GitCompare,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { isGitHubPagesStaticMode } from '../lib/client';
import { useRealtimeSync } from '../lib/sync-context';
import { BrandLogo } from './BrandLogo';

type LangCode = 'en' | 'hi' | 'as';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ to: string; label: Record<LangCode, string>; icon: typeof LayoutDashboard }>;
}> = [
  {
    title: 'Core Valuation',
    items: [
      { to: '/', label: { en: 'Overview', hi: 'अवलोकन', as: 'অৱলোকন' }, icon: LayoutDashboard },
      { to: '/predict', label: { en: 'AI Valuation', hi: 'AI मूल्यांकन', as: 'AI মূল্যাংকন' }, icon: Calculator },
      { to: '/explore', label: { en: 'Explore Properties', hi: 'संपत्ति खोजें', as: 'সম্পত্তি চাওক' }, icon: Building2 },
      { to: '/compare', label: { en: 'Property Comparison', hi: 'संपत्ति तुलना', as: 'সম্পত্তি তুলনা' }, icon: GitCompare },
      { to: '/saved', label: { en: 'Saved Properties', hi: 'सहेजी गई संपत्ति', as: 'সংৰক্ষিত সম্পত্তি' }, icon: Bookmark },
      { to: '/history', label: { en: 'Prediction History', hi: 'अनुमान इतिहास', as: 'মূল্যাংকন ইতিহাস' }, icon: History },
    ],
  },
  {
    title: 'Next-Gen Intelligence',
    items: [
      { to: '/vision', label: { en: 'Computer Vision', hi: 'कंप्यूटर विजन', as: 'কম্পিউটাৰ ভিজন' }, icon: Camera },
      { to: '/location-risk', label: { en: 'Location & Climate', hi: 'स्थान और जलवायु', as: 'অৱস্থান আৰু জলবায়ু' }, icon: CloudRain },
      { to: '/markets', label: { en: 'Market Intelligence', hi: 'बाजार विश्लेषण', as: 'বজাৰ বিশ্লেষণ' }, icon: BarChart3 },
      { to: '/forecasts', label: { en: 'Market Forecasts', hi: 'बाजार पूर्वानुमान', as: 'বজাৰ পূৰ্বাভাস' }, icon: TrendingUp },
      { to: '/investment', label: { en: 'Investment Lab', hi: 'निवेश प्रयोगशाला', as: 'বিনিয়োগ পৰীক্ষাগাৰ' }, icon: Calculator },
      { to: '/portfolio', label: { en: 'Portfolio', hi: 'पोर्टफोलियो', as: 'পৰ্টফলিঅ’' }, icon: Briefcase },
      { to: '/copilot', label: { en: 'Estate Copilot', hi: 'एस्टेट कोपायलट', as: 'এষ্টেট ক’পাইলট' }, icon: Bot },
      { to: '/documents', label: { en: 'Documents & India', hi: 'दस्तावेज़ और भारत', as: 'নথিপত্ৰ আৰু ভাৰত' }, icon: FileText },
    ],
  },
  {
    title: 'Governance & Data',
    items: [
      { to: '/models', label: { en: 'Model Intelligence', hi: 'मॉडल बुद्धिमत्ता', as: 'মডেল বুদ্ধিমত্তা' }, icon: Activity },
      { to: '/data', label: { en: 'Data Observatory', hi: 'डेटा स्रोत', as: 'তথ্য উৎস' }, icon: Database },
      { to: '/lab', label: { en: 'Research Lab', hi: 'रिसर्च लैब', as: 'গৱেষণাগাৰ' }, icon: Cpu },
      { to: '/downloads', label: { en: 'Downloads & Contribute', hi: 'डाउनलोड और योगदान', as: 'ডাউনল’ড আৰু অৱদান' }, icon: Download },
      { to: '/settings', label: { en: 'Settings', hi: 'सेटिंग्स', as: 'ছেটিংছ' }, icon: Settings },
    ],
  },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, theme, toggleTheme, logout } = useAuth();
  const { syncStatus, lastSyncedAt, fxRates, syncingOnline, triggerLiveSync } = useRealtimeSync();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lang, setLang] = useState<LangCode>(() => {
    const saved = localStorage.getItem('estatelens_lang');
    return saved === 'hi' || saved === 'as' ? saved : 'en';
  });
  const navigate = useNavigate();
  const location = useLocation();

  const changeLang = (next: LangCode) => {
    setLang(next);
    localStorage.setItem('estatelens_lang', next);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200/80 px-5 dark:border-slate-800">
          <NavLink to="/">
            <BrandLogo />
          </NavLink>
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.title}>
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {grp.title}
              </p>
              <div className="space-y-0.5">
                {grp.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        isActive
                          ? 'text-white dark:text-teal-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="sidebar-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-[#102A43] dark:bg-teal-600/20"
                          />
                        )}
                        <Icon className="relative z-10 h-4 w-4 shrink-0" />
                        <span className="relative z-10">{label[lang]}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800">
          {user ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <NavLink
              to="/auth"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#102A43] px-3 py-2 text-sm font-medium text-white hover:bg-[#1E3A5F]"
            >
              <LogIn className="h-4 w-4" />
              Sign In / Register
            </NavLink>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="fixed inset-y-0 left-0 flex w-72 flex-col bg-white p-4 shadow-xl dark:bg-slate-900"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <BrandLogo />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-4 flex-1 space-y-3 overflow-y-auto">
                {NAV_GROUPS.map((grp) => (
                  <div key={grp.title} className="space-y-0.5">
                    <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {grp.title}
                    </p>
                    {grp.items.map(({ to, label, icon: Icon }) => (
                      <NavLink
                        key={to}
                        to={to}
                        end={to === '/'}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                            isActive
                              ? 'bg-[#102A43] text-white dark:bg-teal-600/20 dark:text-teal-300'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4" />
                        <span>{label[lang]}</span>
                      </NavLink>
                    ))}
                  </div>
                ))}
              </nav>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/85 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo compact />
            </div>
            <span className="hidden items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-300 sm:inline-flex">
              <Radio className={`h-3 w-3 ${syncStatus === 'live' ? 'animate-pulse text-emerald-600' : 'text-amber-500'}`} />
              <span>{syncStatus === 'live' ? 'Real-Time Sync' : 'Syncing...'}</span>
              {lastSyncedAt && <span className="text-[10px] opacity-75">· {lastSyncedAt}</span>}
            </span>
            {fxRates?.rates && (
              <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 md:inline-flex">
                1 USD = ₹{fxRates.rates.INR?.toFixed(1)} · S${fxRates.rates.SGD?.toFixed(2)} · €{fxRates.rates.EUR?.toFixed(2)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void triggerLiveSync()}
              disabled={syncingOnline}
              title="Refresh live FX & upstream open-data status"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-teal-600 ${syncingOnline ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{syncingOnline ? 'Syncing...' : 'Sync Live'}</span>
            </button>
            <select
              value={lang}
              onChange={(e) => changeLang(e.target.value as LangCode)}
              aria-label="Interface Language"
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="en">EN</option>
              <option value="hi">हिन्दी</option>
              <option value="as">অসমীয়া</option>
            </select>
            {user && (
              <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:inline">
                {user.preferences.preferred_currency} · {user.preferences.preferred_area_unit}
              </span>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!user && (
              <NavLink
                to="/auth"
                className="rounded-lg bg-[#102A43] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A5F] lg:hidden"
              >
                Sign In
              </NavLink>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {isGitHubPagesStaticMode() && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <span>
                <strong>GitHub Pages Live Preview:</strong> Running verified 23,189-record open-data snapshots + live browser ECB FX & Open-Meteo climate feeds. Connect a local/hosted FastAPI URL for live XGBoost predictions & Auth.
              </span>
              <NavLink
                to="/downloads"
                className="rounded-md bg-[#102A43] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E3A5F]"
              >
                Downloads & Backend Setup
              </NavLink>
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion } from 'framer-motion';
import { KeyRound } from 'lucide-react';
import { loginSchema, registerSchema } from '@estatelens/validation';
import { useAuth } from '../lib/auth-context';
import { BrandLogo } from '../components/BrandLogo';

const DEMO_EMAIL = 'demo@estatelens.ai';
const DEMO_PASS = 'EstateLens#2026!';
const GUEST_EMAIL = 'guest@estatelens.ai';
const GUEST_PASS = 'GuestAccess#2026!';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState<string | null>(null);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const loginForm = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const regForm = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: '', email: '', password: '' },
  });

  const onLogin = loginForm.handleSubmit(async (data) => {
    setError(null);
    try {
      await login(data.email, data.password);
      navigate('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed');
    }
  });

  const onRegister = regForm.handleSubmit(async (data) => {
    setError(null);
    try {
      await register(data.full_name, data.email, data.password);
      navigate('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed');
    }
  });

  const signInQuick = async (emailVal: string, passVal: string) => {
    setMode('login');
    setError(null);
    loginForm.setValue('email', emailVal);
    loginForm.setValue('password', passVal);
    try {
      await login(emailVal, passVal);
      navigate('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Quick login failed');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="mx-auto my-8 max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex justify-center">
        <BrandLogo />
      </div>
      <h1 className="mt-6 text-center font-display text-2xl font-bold text-slate-900 dark:text-white">
        {mode === 'login' ? 'Sign in to EstateLens AI' : 'Create your EstateLens account'}
      </h1>
      <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
        Sync saved properties, prediction history, and the browser extension across devices.
      </p>

      <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`rounded-md py-1.5 text-xs font-semibold ${
            mode === 'login'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
          }}
          className={`rounded-md py-1.5 text-xs font-semibold ${
            mode === 'register'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Create Account
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {mode === 'login' ? (
        <div className="mt-5 space-y-4">
          <div className="space-y-2.5 rounded-xl border border-teal-200/80 bg-teal-50/70 p-3.5 text-xs dark:border-teal-800/60 dark:bg-teal-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-teal-900 dark:text-teal-300">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" /> Public Guest & Demo Access
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void signInQuick(GUEST_EMAIL, GUEST_PASS)}
                  className="rounded-md border border-[#102A43] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#102A43] transition hover:bg-slate-100 dark:bg-slate-900 dark:text-teal-300 dark:border-teal-600"
                >
                  Continue as Guest
                </button>
                <button
                  type="button"
                  onClick={() => void signInQuick(DEMO_EMAIL, DEMO_PASS)}
                  className="rounded-md bg-[#102A43] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#1E3A5F]"
                >
                  1-Click Demo Sign In
                </button>
              </div>
            </div>
            <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
              <span className="text-slate-500">Guest:</span>
              <span>{GUEST_EMAIL} / {GUEST_PASS}</span>
              <span className="text-slate-500">Demo:</span>
              <span>{DEMO_EMAIL} / {DEMO_PASS}</span>
            </div>
          </div>
          <form onSubmit={onLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
            <input
              type="email"
              {...loginForm.register('email')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              placeholder="alex@example.com"
            />
            {loginForm.formState.errors.email && (
              <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.email.message}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Password</label>
            <input
              type="password"
              {...loginForm.register('password')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              placeholder="••••••••"
            />
            {loginForm.formState.errors.password && (
              <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.password.message}</p>
            )}
          </div>
          <button
            type="submit"
            disabled={loginForm.formState.isSubmitting}
            className="w-full rounded-lg bg-[#102A43] py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            {loginForm.formState.isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
        </div>
      ) : (
        <form onSubmit={onRegister} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Full Name</label>
            <input
              type="text"
              {...regForm.register('full_name')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              placeholder="Alex Mercer"
            />
            {regForm.formState.errors.full_name && (
              <p className="mt-1 text-xs text-rose-600">{regForm.formState.errors.full_name.message}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
            <input
              type="email"
              {...regForm.register('email')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              placeholder="alex@example.com"
            />
            {regForm.formState.errors.email && (
              <p className="mt-1 text-xs text-rose-600">{regForm.formState.errors.email.message}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Password</label>
            <input
              type="password"
              {...regForm.register('password')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              placeholder="Minimum 8 characters"
            />
            {regForm.formState.errors.password && (
              <p className="mt-1 text-xs text-rose-600">{regForm.formState.errors.password.message}</p>
            )}
          </div>
          <button
            type="submit"
            disabled={regForm.formState.isSubmitting}
            className="w-full rounded-lg bg-[#102A43] py-2.5 text-sm font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            {regForm.formState.isSubmitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>
      )}
    </motion.div>
  );
}

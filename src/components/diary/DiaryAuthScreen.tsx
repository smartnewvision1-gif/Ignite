import { useState } from 'react';
import { CalendarDays, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import {
  isDiarySupabaseLive,
  sendDiaryPasswordReset,
  signInDiaryWithEmail,
} from '../../lib/diaryDataService';
import type { DiaryProfile, DiaryUserRole } from '../../types/diarySystem';

interface DiaryAuthScreenProps {
  onAuthenticated: (profile: DiaryProfile, accessToken: string | null, demoMode: boolean) => void;
  onEnterPreviewRole?: (role: DiaryUserRole) => void;
  onBackPublic?: () => void;
}

export function DiaryAuthScreen({
  onAuthenticated,
  onEnterPreviewRole,
  onBackPublic,
}: DiaryAuthScreenProps) {
  const supabaseLive = isDiarySupabaseLive();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!supabaseLive) {
      setError(
        'Supabase Auth environment keys are not configured yet (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). Use Preview Mode below to explore both Admin and Instructor views.'
      );
      return;
    }

    setLoading(true);
    try {
      const { profile, accessToken } = await signInDiaryWithEmail(email.trim(), password);
      onAuthenticated(profile, accessToken, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check your email and password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword() {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError('Enter your email address first, then click Forgot password.');
      return;
    }
    if (!supabaseLive) {
      setError('Password reset requires Supabase Auth to be configured.');
      return;
    }
    setLoading(true);
    try {
      await sendDiaryPasswordReset(email.trim());
      setNotice(`Password reset email sent to ${email.trim()}. Check your inbox.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-sky-100 flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-lg shadow-sky-200/80">
            <CalendarDays className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Ignite Driving Academy
          </h1>
          <p className="text-sm text-sky-900/80 font-medium">
            Multi-Instructor Diary &amp; Learner Management Portal
          </p>
        </div>

        <div className="bg-white border border-sky-200 rounded-2xl shadow-xl shadow-sky-100/70 p-6 sm:p-7 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Sign in to your diary</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Sign in with your Supabase email and password. Access is scoped automatically by your role.
            </p>
          </div>

          {!supabaseLive && (
            <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-950 leading-relaxed">
              <strong>Supabase setup pending:</strong> Add <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono bg-white px-1 rounded">VITE_SUPABASE_ANON_KEY</code> to enable live email login &amp; RLS sync.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="diary-login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="diary-login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="instructor@ignitedrivingacademy.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="diary-login-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => void handleResetPassword()}
                  className="text-xs font-medium text-sky-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="diary-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          {!supabaseLive && onEnterPreviewRole && (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 text-center">
                Explore UI Preview (Offline Sample Data)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onEnterPreviewRole('admin')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-xl transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 text-sky-600" aria-hidden="true" />
                  Preview as Admin
                </button>
                <button
                  type="button"
                  onClick={() => onEnterPreviewRole('instructor')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  <User className="w-4 h-4 text-slate-600" aria-hidden="true" />
                  Preview as Instructor
                </button>
              </div>
            </div>
          )}
        </div>

        {onBackPublic && (
          <div className="text-center">
            <button
              type="button"
              onClick={onBackPublic}
              className="text-xs font-medium text-sky-800 hover:underline"
            >
              ← Back to Ignite Driving Academy website
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

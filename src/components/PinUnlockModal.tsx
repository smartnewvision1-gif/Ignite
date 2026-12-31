import { useEffect, useState } from 'react';
import { Delete, KeyRound, Loader2, Lock, X } from 'lucide-react';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';

interface PinUnlockModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: (token: string, mode: 'env' | 'claimed') => void;
}

type PinMode = 'loading' | 'setup' | 'unlock';

export function PinUnlockModal({ open, onClose, onUnlocked }: PinUnlockModalProps) {
  const [mode, setMode] = useState<PinMode>('loading');
  const [source, setSource] = useState<'env' | 'claimed' | 'setup'>('setup');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [setupStage, setSetupStage] = useState<'enter' | 'confirm'>('enter');
  const [lockedSeconds, setLockedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setMode('loading');
    setPin('');
    setConfirmPin('');
    setSetupStage('enter');
    setError(null);

    fetch(getApiUrl('/api/staff/status'))
      .then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        const { data, text } = await readJsonSafe<{
          mode?: 'setup' | 'env' | 'claimed';
          lockedSeconds?: number;
          configured?: boolean;
          error?: string;
        }>(res);
        if (!ct.includes('application/json') || !data) {
          throw new Error(
            res.ok && !ct.includes('application/json')
              ? 'Staff authentication API is not connected to this domain yet.'
              : extractResponseError(res, data, text, 'Unable to reach the authentication server.')
          );
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setSource(data.mode || 'setup');
        setLockedSeconds(Number(data.lockedSeconds) || 0);
        setMode(data.configured ? 'unlock' : 'setup');
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error && err.message.includes('not connected')
            ? err.message
            : 'Unable to reach the authentication server. Please try again.'
        );
        setMode('unlock');
      });

    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const activeValue = mode === 'setup' && setupStage === 'confirm' ? confirmPin : pin;
  const setActiveValue =
    mode === 'setup' && setupStage === 'confirm' ? setConfirmPin : setPin;

  function appendDigit(digit: string) {
    if (submitting || lockedSeconds > 0) return;
    setError(null);
    setActiveValue((prev) => (prev.length >= 8 ? prev : prev + digit));
  }

  function backspace() {
    if (submitting) return;
    setError(null);
    setActiveValue((prev) => prev.slice(0, -1));
  }

  async function handleSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (submitting || lockedSeconds > 0) return;
    setError(null);

    if (mode === 'setup') {
      if (setupStage === 'enter') {
        if (pin.length < 4) {
          setError('Choose a PIN of 4 to 8 digits.');
          return;
        }
        setSetupStage('confirm');
        return;
      }
      if (confirmPin !== pin) {
        setError('PIN entries do not match. Re-enter to confirm.');
        setConfirmPin('');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch(getApiUrl('/api/staff/setup'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin, confirmPin }),
        });
        const ct = res.headers.get('content-type') || '';
        const { data, text } = await readJsonSafe<{ error?: string; token?: string }>(res);
        if (!res.ok || !data || !data.token) {
          throw new Error(
            !ct.includes('application/json') && res.ok
              ? 'Staff authentication API is not connected to this domain yet.'
              : extractResponseError(res, data, text, 'Could not save PIN.')
          );
        }
        setPin('');
        setConfirmPin('');
        onUnlocked(data.token, 'claimed');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save PIN.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (pin.length < 4) {
      setError('Enter your 4 to 8 digit staff PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getApiUrl('/api/staff/unlock'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const ct = res.headers.get('content-type') || '';
      const { data, text } = await readJsonSafe<{
        error?: string;
        token?: string;
        mode?: string;
        lockedSeconds?: number;
      }>(res);
      if (!res.ok || !data || !data.token) {
        if (data?.lockedSeconds) setLockedSeconds(Number(data.lockedSeconds));
        setPin('');
        throw new Error(
          !ct.includes('application/json') && res.ok
            ? 'Staff authentication API is not connected to this domain yet.'
            : extractResponseError(res, data, text, 'Incorrect PIN.')
        );
      }
      setPin('');
      onUnlocked(data.token, data.mode === 'env' ? 'env' : 'claimed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify PIN.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55"
      role="dialog"
      aria-modal="true"
      aria-label="Staff PIN Unlock"
    >
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            {mode === 'setup' ? (
              <KeyRound className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
            )}
            <h2 className="text-base font-semibold text-slate-900">
              {mode === 'setup' ? 'Create Staff Unlock PIN' : 'Staff Portal Unlock'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff unlock"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {mode === 'loading' ? (
            <div className="py-10 flex flex-col items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#1B43B8]" aria-hidden="true" />
              Checking access status…
            </div>
          ) : (
            <>
              <div className="text-center space-y-1">
                <p className="text-sm text-slate-600">
                  {mode === 'setup'
                    ? setupStage === 'enter'
                      ? 'Set a 4–8 digit PIN to protect Instructor Diary, Operations, Admin, and Website Editor.'
                      : 'Re-enter the same PIN to confirm.'
                    : 'Enter your PIN to access Instructor Diary, Operations, Admin, and Website Editor.'}
                </p>
                {source === 'env' && mode === 'unlock' && (
                  <p className="text-xs text-slate-400">Managed by server secret</p>
                )}
              </div>

              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  maxLength={8}
                  value={activeValue}
                  disabled={submitting || lockedSeconds > 0}
                  onChange={(e) => {
                    setError(null);
                    setActiveValue(e.target.value.replace(/\D/g, '').slice(0, 8));
                  }}
                  placeholder={mode === 'setup' && setupStage === 'confirm' ? 'Confirm PIN' : '••••'}
                  aria-label={mode === 'setup' && setupStage === 'confirm' ? 'Confirm PIN' : 'Staff PIN'}
                  className="w-full px-4 py-3 text-center text-2xl font-mono tracking-[0.45em] bg-[#F7F8FB] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                />
              </div>

              {/* Touch-friendly keypad */}
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={submitting || lockedSeconds > 0}
                    onClick={() => appendDigit(digit)}
                    className="h-11 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 font-mono text-base font-semibold text-slate-900 transition-colors"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setError(null);
                    if (mode === 'setup' && setupStage === 'confirm') {
                      setConfirmPin('');
                      setSetupStage('enter');
                    } else {
                      setPin('');
                    }
                  }}
                  className="h-11 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-600"
                >
                  {mode === 'setup' && setupStage === 'confirm' ? 'Back' : 'Clear'}
                </button>
                <button
                  type="button"
                  disabled={submitting || lockedSeconds > 0}
                  onClick={() => appendDigit('0')}
                  className="h-11 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 font-mono text-base font-semibold text-slate-900 transition-colors"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={backspace}
                  aria-label="Delete last digit"
                  className="h-11 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                >
                  <Delete className="w-4 h-4" />
                </button>
              </div>

              {error && (
                <p className="text-xs text-red-700 text-center bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || lockedSeconds > 0 || activeValue.length < 4}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {mode === 'setup'
                  ? setupStage === 'enter'
                    ? 'Continue'
                    : 'Save PIN & Unlock'
                  : 'Unlock Staff Portal'}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

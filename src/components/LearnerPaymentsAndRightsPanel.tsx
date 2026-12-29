import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Landmark,
  MessageSquareWarning,
  RefreshCw,
  Scale,
  Wallet,
} from 'lucide-react';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';
import type { CreditLedgerEntry } from '../types';

interface LearnerPaymentsAndRightsPanelProps {
  learnerEmail: string;
  learnerName: string;
}

export const LearnerPaymentsAndRightsPanel: React.FC<LearnerPaymentsAndRightsPanelProps> = ({
  learnerEmail,
  learnerName,
}) => {
  const [balanceHours, setBalanceHours] = useState(0);
  const [balanceMinutes, setBalanceMinutes] = useState(0);
  const [ledger, setLedger] = useState<CreditLedgerEntry[]>([]);
  const [loadingWallet, setLoadingWallet] = useState(false);

  // BACS transfer notification form
  const [payRef, setPayRef] = useState('');
  const [claimedGbp, setClaimedGbp] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [senderRefUsed, setSenderRefUsed] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [notifyMsg, setNotifyMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Statutory 14-day cancellation form (separate from general Terms)
  const [cancelRef, setCancelRef] = useState('');
  const [cancelReason, setCancelReason] = useState('Requesting statutory 14-day distance-contract cancellation.');
  const [cancelMsg, setCancelMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Complaints / Support form
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpDetails, setCmpDetails] = useState('');
  const [cmpMsg, setCmpMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [busy, setBusy] = useState(false);

  const loadWallet = useCallback(async () => {
    if (!learnerEmail) return;
    setLoadingWallet(true);
    try {
      const res = await fetch(
        getApiUrl(`/api/academy/wallet?email=${encodeURIComponent(learnerEmail)}`)
      );
      if (res.ok) {
        const { data } = await readJsonSafe<{
          balanceMinutes?: number;
          balanceHours?: number;
          entries?: CreditLedgerEntry[];
        }>(res);
        setBalanceMinutes(Number(data?.balanceMinutes) || 0);
        setBalanceHours(Number(data?.balanceHours) || 0);
        setLedger(Array.isArray(data?.entries) ? data.entries : []);
      }
    } catch {
      // keep existing state
    } finally {
      setLoadingWallet(false);
    }
  }, [learnerEmail]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const submitTransferNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRef = payRef.trim().toUpperCase();
    if (!cleanRef) {
      setNotifyMsg({ kind: 'error', text: 'Enter your unique IDA payment reference.' });
      return;
    }
    setBusy(true);
    setNotifyMsg(null);
    try {
      const res = await fetch(
        getApiUrl(`/api/payments/${encodeURIComponent(cleanRef)}/notify`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            learnerEmail,
            claimedAmountPence: claimedGbp ? Math.round(Number(claimedGbp) * 100) : undefined,
            transferDate,
            senderReferenceUsed: senderRefUsed.trim() || cleanRef,
            learnerNote: transferNote.trim(),
          }),
        }
      );
      const parsed = await readJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setNotifyMsg({
          kind: 'error',
          text: extractResponseError(res, parsed.data, parsed.text, 'Could not submit payment notification.'),
        });
        return;
      }
      const data = parsed.data;
      setNotifyMsg({
        kind: 'ok',
        text:
          data?.message ||
          'Thank you — your transfer notification has been received and marked as Awaiting Verification. Your booking will be confirmed once funds arrive in our business bank account.',
      });
      setTransferNote('');
    } finally {
      setBusy(false);
    }
  };

  const submitStatutoryCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setCancelMsg(null);
    try {
      const res = await fetch(getApiUrl('/api/academy/statutory-cancel'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          learnerName,
          learnerEmail,
          bookingId: cancelRef.trim() || undefined,
          bookingRef: cancelRef.trim() || undefined,
          reason: cancelReason.trim(),
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setCancelMsg({
          kind: 'error',
          text: extractResponseError(res, parsed.data, parsed.text, 'Could not submit cancellation request.'),
        });
        return;
      }
      setCancelMsg({
        kind: 'ok',
        text: 'Your statutory 14-day cancellation request has been logged. Our team will calculate any unused-credit refund itemised cleanly.',
      });
      setCancelRef('');
    } finally {
      setBusy(false);
    }
  };

  const submitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmpSubject.trim() || !cmpDetails.trim()) {
      setCmpMsg({ kind: 'error', text: 'Please enter both a subject and details.' });
      return;
    }
    setBusy(true);
    setCmpMsg(null);
    try {
      const res = await fetch(getApiUrl('/api/academy/complaints'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          learnerName,
          learnerEmail,
          subject: cmpSubject.trim(),
          details: cmpDetails.trim(),
        }),
      });
      const parsed = await readJsonSafe<{ message?: string }>(res);
      if (!res.ok) {
        setCmpMsg({
          kind: 'error',
          text: extractResponseError(res, parsed.data, parsed.text, 'Could not submit complaint.'),
        });
        return;
      }
      const data = parsed.data;
      setCmpMsg({
        kind: 'ok',
        text: data?.message || 'Thank you — your message has been logged and acknowledged.',
      });
      setCmpSubject('');
      setCmpDetails('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 mt-6">
      {/* Prepaid Lesson Wallet */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
            <div>
              <h3 className="text-base font-bold text-[#040C2B]">Prepaid Lesson Wallet</h3>
              <p className="text-xs text-slate-600">
                Prepaid hours are added only after payment is verified in our business bank account.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadWallet()}
            disabled={loadingWallet}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingWallet ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="bg-[#040C2B] text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#F2C144] font-semibold">
              Verified Available Balance
            </p>
            <p className="text-2xl font-extrabold mt-0.5">
              {balanceHours} hours{' '}
              <span className="text-sm font-normal text-slate-300">({balanceMinutes} mins)</span>
            </p>
          </div>
          <span className="text-[11px] text-slate-300">
            Integer-minute ledger · Protected against duplicate credits
          </span>
        </div>

        {ledger.length > 0 && (
          <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
            {ledger.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between border border-slate-100 bg-slate-50 rounded-lg px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-slate-900">{e.reason}</span>
                  <p className="text-[11px] text-slate-500">{e.createdAt.slice(0, 10)}</p>
                </div>
                <span
                  className={`font-bold ${
                    e.deltaMinutes >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {e.deltaMinutes >= 0 ? '+' : ''}
                  {e.deltaMinutes} min
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bank Transfer Notification Form */}
      <form
        onSubmit={submitTransferNotification}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <Landmark className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-bold text-[#040C2B]">
              I Have Sent My Faster Payments / Bank Transfer
            </h3>
            <p className="text-xs text-slate-600">
              Submitting this notice does <strong>not</strong> automatically mark your booking paid. We verify every transfer manually against our business bank account before confirming.
            </p>
          </div>
        </div>
        {notifyMsg && (
          <div
            className={`rounded-lg px-3 py-2 text-xs border flex items-center gap-2 ${
              notifyMsg.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notifyMsg.text}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="font-medium text-slate-700">
            Unique Payment Reference (e.g. IDA-2812-AB12)
            <input
              type="text"
              required
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="IDA-XXXX-XXXX"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </label>
          <label className="font-medium text-slate-700">
            Amount Sent (£ GBP)
            <input
              type="number"
              step="0.01"
              min="1"
              value={claimedGbp}
              onChange={(e) => setClaimedGbp(e.target.value)}
              placeholder="e.g. 68.00"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="font-medium text-slate-700">
            Transfer Date
            <input
              type="date"
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="font-medium text-slate-700">
            Reference Entered on Your Bank App
            <input
              type="text"
              value={senderRefUsed}
              onChange={(e) => setSenderRefUsed(e.target.value)}
              placeholder="Exact reference you typed"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="font-medium text-slate-700 sm:col-span-2">
            Optional note
            <input
              type="text"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="e.g. Sent via Monzo / Barclays Faster Payments"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-lg bg-[#040C2B] hover:bg-[#1B43B8] text-white text-xs font-semibold"
        >
          Notify Owner (Mark Awaiting Verification)
        </button>
      </form>

      {/* Separate Statutory 14-Day Distance Contract Cancellation Form */}
      <form
        onSubmit={submitStatutoryCancel}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <Scale className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-bold text-[#040C2B]">
              Statutory 14-Day Cancellation Form
            </h3>
            <p className="text-xs text-slate-600">
              Separate from our 24-hour individual lesson notice rule. Under UK Consumer Contracts Regulations 2013, you may cancel an online booking or prepaid package within 14 days of purchase. Completed lessons already delivered with your express early-start request are deducted fairly.
            </p>
          </div>
        </div>
        {cancelMsg && (
          <div
            className={`rounded-lg px-3 py-2 text-xs border ${
              cancelMsg.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            {cancelMsg.text}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="font-medium text-slate-700">
            Booking or Package Reference
            <input
              type="text"
              value={cancelRef}
              onChange={(e) => setCancelRef(e.target.value)}
              placeholder="e.g. BK-1234ABCD or PKG-..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="font-medium text-slate-700 sm:col-span-2">
            Cancellation statement
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-lg border border-[#040C2B] text-[#040C2B] hover:bg-slate-50 text-xs font-semibold"
        >
          Submit 14-Day Cancellation Notice
        </button>
      </form>

      {/* Complaints / Support Form */}
      <form
        onSubmit={submitComplaint}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <MessageSquareWarning className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-bold text-[#040C2B]">Complaints &amp; Support</h3>
            <p className="text-xs text-slate-600">
              Raise a concern directly with Mohammed Farukh Khan (Owner) trading as Ignite Driving Academy. Every complaint receives a reference number and logged response.
            </p>
          </div>
        </div>
        {cmpMsg && (
          <div
            className={`rounded-lg px-3 py-2 text-xs border ${
              cmpMsg.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            {cmpMsg.text}
          </div>
        )}
        <div className="space-y-2.5 text-xs">
          <label className="block font-medium text-slate-700">
            Subject
            <input
              type="text"
              required
              value={cmpSubject}
              onChange={(e) => setCmpSubject(e.target.value)}
              placeholder="Brief summary of your concern"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="block font-medium text-slate-700">
            Details
            <textarea
              rows={3}
              required
              value={cmpDetails}
              onChange={(e) => setCmpDetails(e.target.value)}
              placeholder="Please include dates, times, or booking reference where helpful…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-lg bg-[#1B43B8] hover:bg-[#153594] text-white text-xs font-semibold"
        >
          Send to Support &amp; Complaints
        </button>
      </form>
    </div>
  );
};

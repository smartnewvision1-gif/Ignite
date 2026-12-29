import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Landmark,
  MessageSquareWarning,
  RefreshCw,
  Scale,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';
import type {
  AcademyRefundRecord,
  AcademySettings,
  BankAccountConfig,
  ComplaintRecord,
  PaymentNotificationRecord,
  PaymentRecord,
  PaymentStatus,
  PolicyVersionRecord,
} from '../types';

interface NotificationTemplateItem {
  id: string;
  key: string;
  title: string;
  subject: string;
  body: string;
  enabled: boolean;
  updatedAt: string;
}

interface BankTransfersPaymentsPanelProps {
  staffToken: string | null;
  onAuthExpired?: () => void;
}

const ALL_PAYMENT_STATUSES: Array<{ value: 'all' | PaymentStatus; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'awaiting_payment', label: 'Awaiting Payment' },
  { value: 'payment_notification_received', label: 'Payment Notification Received' },
  { value: 'awaiting_verification', label: 'Awaiting Verification' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'verified_paid', label: 'Verified and Paid' },
  { value: 'payment_failed', label: 'Payment Failed' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE: Record<PaymentStatus, string> = {
  awaiting_payment: 'bg-slate-100 text-slate-700 border-slate-200',
  payment_notification_received: 'bg-amber-50 text-amber-800 border-amber-200',
  awaiting_verification: 'bg-amber-100 text-amber-900 border-amber-300',
  partially_paid: 'bg-blue-50 text-blue-800 border-blue-200',
  verified_paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  payment_failed: 'bg-rose-50 text-rose-800 border-rose-200',
  refunded: 'bg-purple-50 text-purple-800 border-purple-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

type SubTab = 'transfers' | 'bank_config' | 'cash' | 'stripe_methods' | 'consumer_law' | 'templates_policies';

export const BankTransfersPaymentsPanel: React.FC<BankTransfersPaymentsPanelProps> = ({
  staffToken,
  onAuthExpired,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('transfers');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<PaymentNotificationRecord[]>([]);
  const [bankConfig, setBankConfig] = useState<BankAccountConfig>({
    businessAccountName: '',
    bankName: '',
    accountHolderName: '',
    sortCode: '',
    accountNumber: '',
    paymentInstructions: '',
    referenceInstructions: '',
    updatedAt: '',
    updatedBy: 'owner',
  });
  const [settings, setSettings] = useState<AcademySettings | null>(null);
  const [stripeEnv, setStripeEnv] = useState<{ secretKeyConfigured: boolean; webhookSecretConfigured: boolean }>({
    secretKeyConfigured: false,
    webhookSecretConfigured: false,
  });
  const [refunds, setRefunds] = useState<AcademyRefundRecord[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplateItem[]>([]);
  const [policies, setPolicies] = useState<PolicyVersionRecord[]>([]);
  const [newPolVersion, setNewPolVersion] = useState('');
  const [newPolTitle, setNewPolTitle] = useState('');
  const [newPolSummary, setNewPolSummary] = useState('');
  const [newPolHours, setNewPolHours] = useState(24);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Verify bank transfer modal state
  const [verifyTarget, setVerifyTarget] = useState<PaymentRecord | null>(null);
  const [verifyAmountGbp, setVerifyAmountGbp] = useState('');
  const [verifyDate, setVerifyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [verifyNote, setVerifyNote] = useState('');

  // Cash entry form
  const [cashName, setCashName] = useState('');
  const [cashEmail, setCashEmail] = useState('');
  const [cashAmountGbp, setCashAmountGbp] = useState('68.00');
  const [cashBookingId, setCashBookingId] = useState('');
  const [cashDate, setCashDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cashNote, setCashNote] = useState('Cash received in person');

  // Complaint reply state
  const [replyTextById, setReplyTextById] = useState<Record<string, string>>({});

  // Stripe test message
  const [stripeTestResult, setStripeTestResult] = useState<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (staffToken) h.Authorization = `Bearer ${staffToken}`;
    return h;
  }, [staffToken]);

  const loadAll = useCallback(async () => {
    if (!staffToken) return;
    setLoading(true);
    try {
      const [payRes, bankRes, setRes, refRes, cmpRes, tplRes, polRes] = await Promise.all([
        fetch(getApiUrl('/api/admin/payments'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/bank-config'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/academy/settings'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/refunds'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/complaints'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/notification-templates'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/policies'), { headers: authHeaders() }),
      ]);
      if (payRes.status === 401 || bankRes.status === 401) {
        onAuthExpired?.();
        return;
      }
      const { data: payData } = await readJsonSafe<{ payments?: PaymentRecord[]; notifications?: PaymentNotificationRecord[] }>(payRes);
      setPayments(Array.isArray(payData?.payments) ? payData.payments : []);
      setNotifications(Array.isArray(payData?.notifications) ? payData.notifications : []);

      const { data: bankData } = await readJsonSafe<{ config?: BankAccountConfig }>(bankRes);
      if (bankData?.config) setBankConfig(bankData.config);

      const { data: setData } = await readJsonSafe<{
        settings?: AcademySettings;
        stripeEnv?: { secretKeyConfigured: boolean; webhookSecretConfigured: boolean };
      }>(setRes);
      if (setData?.settings) setSettings(setData.settings);
      if (setData?.stripeEnv) setStripeEnv(setData.stripeEnv);

      const { data: refData } = await readJsonSafe<{ refunds?: AcademyRefundRecord[] }>(refRes);
      setRefunds(Array.isArray(refData?.refunds) ? refData.refunds : []);

      const { data: cmpData } = await readJsonSafe<{ complaints?: ComplaintRecord[] }>(cmpRes);
      setComplaints(Array.isArray(cmpData?.complaints) ? cmpData.complaints : []);

      const { data: tplData } = await readJsonSafe<{ templates?: NotificationTemplateItem[] }>(tplRes);
      setTemplates(Array.isArray(tplData?.templates) ? tplData.templates : []);

      const { data: polData } = await readJsonSafe<{ policies?: PolicyVersionRecord[] }>(polRes);
      setPolicies(Array.isArray(polData?.policies) ? polData.policies : []);
    } catch {
      setNotice({ kind: 'error', text: 'Could not load finance & payment data.' });
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onAuthExpired, staffToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredPayments =
    statusFilter === 'all'
      ? payments
      : payments.filter((p) => p.paymentStatus === statusFilter);

  const openVerify = (p: PaymentRecord) => {
    setVerifyTarget(p);
    const remaining = Math.max(0, p.amountDuePence - p.amountReceivedPence);
    setVerifyAmountGbp((remaining / 100).toFixed(2));
    setVerifyDate(new Date().toISOString().slice(0, 10));
    setVerifyNote(p.privateNote || '');
  };

  const confirmVerify = async () => {
    if (!verifyTarget) return;
    const pence = Math.round(Number(verifyAmountGbp) * 100);
    if (!Number.isFinite(pence) || pence <= 0) {
      setNotice({ kind: 'error', text: 'Enter the actual amount received in GBP (must be greater than £0).' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(
        getApiUrl(`/api/admin/payments/${encodeURIComponent(verifyTarget.id)}/verify`),
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            amountReceivedPence: pence,
            receivedDate: verifyDate,
            privateNote: verifyNote.trim(),
          }),
        }
      );
      const parsed = await readJsonSafe<{ latePaymentFlagged?: boolean; latePaymentFlag?: boolean }>(res);
      if (!res.ok) {
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not verify payment.') });
        return;
      }
      const data = parsed.data;
      const isLate = Boolean(data?.latePaymentFlagged || data?.latePaymentFlag);
      setNotice({
        kind: 'ok',
        text: isLate
          ? `Payment ${verifyTarget.paymentReference} verified, BUT flagged as LATE (received after reservation deadline). Please review for refund or alternative slot.`
          : `Payment ${verifyTarget.paymentReference} verified against bank statement.`,
      });
      setVerifyTarget(null);
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const rejectNotification = async (p: PaymentRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(
        getApiUrl(`/api/admin/payments/${encodeURIComponent(p.id)}/reject`),
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ note: 'No matching funds found in business bank statement yet.' }),
        }
      );
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not reject notification.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Notification for ${p.paymentReference} marked rejected. Status remains unpaid.` });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const saveBankConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/bank-config'), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(bankConfig),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not save bank configuration.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: 'Private business bank details saved securely. They are never shown on public pages.',
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const recordCashPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const pence = Math.round(Number(cashAmountGbp) * 100);
    if (!cashName.trim() || !Number.isFinite(pence) || pence < 100) {
      setNotice({ kind: 'error', text: 'Enter learner name and a cash amount of at least £1.00.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/payments/cash'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          learnerName: cashName.trim(),
          learnerEmail: cashEmail.trim() || 'cash@local',
          amountPence: pence,
          bookingId: cashBookingId.trim() || undefined,
          receivedDate: cashDate,
          privateNote: cashNote.trim(),
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not record cash payment.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Cash payment of £${(pence / 100).toFixed(2)} recorded in the payment ledger.` });
      setCashName('');
      setCashEmail('');
      setCashBookingId('');
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const updatePaymentSettings = async (patch: Partial<AcademySettings>) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/academy/settings'), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not update payment settings.') });
        return;
      }
      setNotice({ kind: 'ok', text: 'Payment provider settings saved.' });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const testStripeConnection = async () => {
    setBusy(true);
    setStripeTestResult(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/stripe/test-connection'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const { data } = await readJsonSafe<{ message?: string; error?: string }>(res);
      setStripeTestResult(data?.message || data?.error || 'Stripe is currently disabled.');
    } finally {
      setBusy(false);
    }
  };

  const updateComplaint = async (id: string, status: ComplaintRecord['status']) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl(`/api/admin/complaints/${encodeURIComponent(id)}`), {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ status, responseText: replyTextById[id] || '' }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not update complaint.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Complaint ${id} updated to ${status}.` });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async (tpl: NotificationTemplateItem) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl(`/api/admin/notification-templates/${encodeURIComponent(tpl.id)}`), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ subject: tpl.subject, body: tpl.body, enabled: tpl.enabled }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not save template.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Saved notification template: ${tpl.title}.` });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const publishPolicyVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPolVersion.trim() || !newPolTitle.trim() || !newPolSummary.trim()) {
      setNotice({ kind: 'error', text: 'Enter version code, title, and summary to publish a new policy version.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/policies'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          versionCode: newPolVersion.trim(),
          title: newPolTitle.trim(),
          summaryText: newPolSummary.trim(),
          cancellationNoticeHours: Number(newPolHours) || 24,
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not publish policy version.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: `Published policy ${newPolVersion.trim()}. Previous versions remain archived for historic bookings.`,
      });
      setNewPolVersion('');
      setNewPolTitle('');
      setNewPolSummary('');
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#040C2B] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-white/10">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#F2C144]">
            Finance · Multi-Method Payments &amp; UK Consumer Rights
          </p>
          <h2 className="text-xl font-bold mt-1">Faster Payments / Bank Transfer, Cash &amp; Stripe-Ready Checkout</h2>
          <p className="text-xs text-slate-300 mt-1">
            A learner transfer notification never marks a payment paid. Always verify incoming funds on your actual business bank statement first.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading || busy}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Finance
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between gap-3 ${
            notice.kind === 'ok'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
        {(
          [
            { id: 'transfers', label: `Bank Transfers (${payments.length})`, icon: Landmark },
            { id: 'bank_config', label: 'Private Bank Details', icon: Building2 },
            { id: 'cash', label: 'Record Cash', icon: Banknote },
            { id: 'stripe_methods', label: 'Stripe & Methods', icon: CreditCard },
            { id: 'consumer_law', label: `Refunds & Complaints (${refunds.length + complaints.length})`, icon: Scale },
            { id: 'templates_policies', label: 'Templates & Policies', icon: ShieldCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap ${
                subTab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Finance → Bank Transfers */}
      {subTab === 'transfers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Finance → Bank Transfers &amp; Payment Ledger</h3>
              <p className="text-xs text-slate-600">
                Track all 8 payment statuses, verify incoming transfers, handle partial or late payments, and view learner notifications.
              </p>
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              {ALL_PAYMENT_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          {filteredPayments.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
              No payment records match the selected status filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Reference</th>
                    <th className="py-2 pr-3 font-semibold">Learner</th>
                    <th className="py-2 pr-3 font-semibold">Method</th>
                    <th className="py-2 pr-3 font-semibold">Due / Received</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 align-top">
                      <td className="py-3 pr-3 font-mono font-semibold text-slate-900">
                        {p.paymentReference}
                        {p.latePaymentFlag && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded font-sans font-bold">
                            <AlertCircle className="w-3 h-3" aria-hidden="true" />
                            LATE
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900">{p.learnerName}</div>
                        <div className="text-slate-500">{p.learnerEmail}</div>
                        {p.privateNote && (
                          <div className="text-[11px] text-slate-500 italic mt-0.5">Note: {p.privateNote}</div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-slate-700 capitalize">
                        {p.method.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">
                          £{(p.amountDuePence / 100).toFixed(2)}
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          / £{(p.amountReceivedPence / 100).toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            STATUS_BADGE[p.paymentStatus] || 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {p.paymentStatus.replace(/_/g, ' ')}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Verification: {p.verificationStatus}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-slate-600 whitespace-nowrap">
                        {p.receivedDate || p.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-3">
                        {p.paymentStatus !== 'verified_paid' && p.method !== 'cash' && (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openVerify(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Confirm Funds
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void rejectNotification(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                            >
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {notifications.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Recent Learner Transfer Notifications (Not Proof of Funds)
              </h4>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {notifications.slice(0, 10).map((n) => (
                  <div key={n.id} className="text-xs bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap justify-between gap-2">
                    <span>
                      <strong>{n.paymentReference}</strong> · {n.learnerEmail} claimed{' '}
                      <strong>£{(n.claimedAmountPence / 100).toFixed(2)}</strong> on {n.transferDate} (ref used:{' '}
                      <code>{n.senderReferenceUsed}</code>)
                    </span>
                    <span className="text-[11px] font-semibold text-amber-800 uppercase">{n.reviewStatus}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Open Banking future-ready notice */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong className="text-slate-900">Future-ready bank reconciliation:</strong> Our payment engine defines a secure authorised bank-feed adapter interface for matching unique <code>IDA-DDMM-XXXX</code> references automatically if you later connect an approved Open Banking / business bank API. We never request banking passwords or scrape online banking sites.
            </div>
          </div>
        </div>
      )}

      {/* Verify Funds Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h4 className="text-lg font-bold text-slate-900">Verify Incoming Bank Transfer</h4>
            <p className="text-xs text-slate-600">
              Only confirm after seeing the cleared funds for <strong>{verifyTarget.paymentReference}</strong> ({verifyTarget.learnerName}) inside your actual business bank account. Partial amounts keep the status as <em>Partially Paid</em>.
            </p>
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Actual amount received (£ GBP)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={verifyAmountGbp}
                  onChange={(e) => setVerifyAmountGbp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Date funds arrived in bank
                <input
                  type="date"
                  value={verifyDate}
                  onChange={(e) => setVerifyDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Private verification note (owner only)
                <input
                  type="text"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="e.g. Verified on business bank statement"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmVerify()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Confirm Verified Funds
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Private Bank Account Configuration */}
      {subTab === 'bank_config' && (
        <form onSubmit={saveBankConfig} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Private Business Bank Account Details (Faster Payments / Bank Transfer)</h3>
            <p className="text-xs text-slate-600">
              Never hardcoded and never exposed on public pages. Shared only inside approved private checkout &amp; payment instructions.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-slate-700">
              Business account name
              <input
                type="text"
                value={bankConfig.businessAccountName}
                onChange={(e) => setBankConfig({ ...bankConfig, businessAccountName: e.target.value })}
                placeholder="Ignite Driving Academy"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Bank name
              <input
                type="text"
                value={bankConfig.bankName}
                onChange={(e) => setBankConfig({ ...bankConfig, bankName: e.target.value })}
                placeholder="e.g. Barclays / Monzo Business / Starling"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Account holder name
              <input
                type="text"
                value={bankConfig.accountHolderName}
                onChange={(e) => setBankConfig({ ...bankConfig, accountHolderName: e.target.value })}
                placeholder="Mohammed Farukh Khan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-700">
                Sort code
                <input
                  type="text"
                  value={bankConfig.sortCode}
                  onChange={(e) => setBankConfig({ ...bankConfig, sortCode: e.target.value })}
                  placeholder="00-00-00"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Account number
                <input
                  type="text"
                  value={bankConfig.accountNumber}
                  onChange={(e) => setBankConfig({ ...bankConfig, accountNumber: e.target.value })}
                  placeholder="8 digits"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </label>
            </div>
            <label className="text-xs font-medium text-slate-700 md:col-span-2">
              Payment instructions
              <textarea
                rows={2}
                value={bankConfig.paymentInstructions}
                onChange={(e) => setBankConfig({ ...bankConfig, paymentInstructions: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 md:col-span-2">
              Payment reference instructions
              <textarea
                rows={2}
                value={bankConfig.referenceInstructions}
                onChange={(e) => setBankConfig({ ...bankConfig, referenceInstructions: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              Bank transfer visibility: <strong>After owner approval</strong> (recommended default)
            </span>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#040C2B] hover:bg-[#1B43B8] text-white text-xs font-semibold"
            >
              Save Private Bank Details
            </button>
          </div>
        </form>
      )}

      {/* Manual Cash Payment Recorder */}
      {subTab === 'cash' && (
        <form onSubmit={recordCashPayment} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Record Cash Payment (Owner Manual Entry)</h3>
            <p className="text-xs text-slate-600">
              Records cash received directly in the shared payment ledger with a full audit trail.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-slate-700">
              Learner full name
              <input
                type="text"
                required
                value={cashName}
                onChange={(e) => setCashName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Learner email
              <input
                type="email"
                value={cashEmail}
                onChange={(e) => setCashEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Amount received (£ GBP)
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={cashAmountGbp}
                onChange={(e) => setCashAmountGbp(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Date received
              <input
                type="date"
                value={cashDate}
                onChange={(e) => setCashDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Associated booking ID (optional)
              <input
                type="text"
                value={cashBookingId}
                onChange={(e) => setCashBookingId(e.target.value)}
                placeholder="e.g. BK-1234ABCD"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Note
              <input
                type="text"
                value={cashNote}
                onChange={(e) => setCashNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Record Cash Payment
          </button>
        </form>
      )}

      {/* Finance → Payment Provider Settings → Stripe & Per-Method Toggles */}
      {subTab === 'stripe_methods' && settings && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              Enabled Payment Methods (Individual Lessons vs. Prepaid Packages)
            </h3>
            <p className="text-xs text-slate-600">
              Enable or disable each method independently. Bank transfer and cash work immediately with zero Stripe dependency.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Payment Method</th>
                    <th className="py-2 pr-4 font-semibold">Single Lessons</th>
                    <th className="py-2 font-semibold">Prepaid Packages</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-100">
                    <td className="py-3 pr-4 font-semibold text-slate-900">Faster Payments / Bank Transfer</td>
                    <td className="py-3 pr-4">
                      <input
                        type="checkbox"
                        checked={settings.bacsEnabledSingle}
                        disabled={busy}
                        onChange={(e) => void updatePaymentSettings({ bacsEnabledSingle: e.target.checked })}
                      />
                    </td>
                    <td className="py-3">
                      <input
                        type="checkbox"
                        checked={settings.bacsEnabledPackage}
                        disabled={busy}
                        onChange={(e) => void updatePaymentSettings({ bacsEnabledPackage: e.target.checked })}
                      />
                    </td>
                  </tr>
                  <tr className="border-b border-slate-100">
                    <td className="py-3 pr-4 font-semibold text-slate-900">Cash (Owner Permitted)</td>
                    <td className="py-3 pr-4">
                      <input
                        type="checkbox"
                        checked={settings.cashEnabledSingle}
                        disabled={busy}
                        onChange={(e) => void updatePaymentSettings({ cashEnabledSingle: e.target.checked })}
                      />
                    </td>
                    <td className="py-3">
                      <input
                        type="checkbox"
                        checked={settings.cashEnabledPackage}
                        disabled={busy}
                        onChange={(e) => void updatePaymentSettings({ cashEnabledPackage: e.target.checked })}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      Debit / Credit Card (Stripe)
                      {!stripeEnv.secretKeyConfigured && (
                        <span className="ml-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Ready · Disabled until connected
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <input
                        type="checkbox"
                        checked={settings.stripeEnabledSingle}
                        disabled={busy || !stripeEnv.secretKeyConfigured || !stripeEnv.webhookSecretConfigured}
                        onChange={(e) => void updatePaymentSettings({ stripeEnabledSingle: e.target.checked })}
                      />
                    </td>
                    <td className="py-3">
                      <input
                        type="checkbox"
                        checked={settings.stripeEnabledPackage}
                        disabled={busy || !stripeEnv.secretKeyConfigured || !stripeEnv.webhookSecretConfigured}
                        onChange={(e) => void updatePaymentSettings({ stripeEnabledPackage: e.target.checked })}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Finance → Payment Provider Settings → Stripe
                </h3>
                <p className="text-xs text-slate-600">
                  Secret keys stay strictly server-side (environment variables / Supabase Secrets). Never entered in frontend code.
                </p>
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                  stripeEnv.secretKeyConfigured && stripeEnv.webhookSecretConfigured
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {stripeEnv.secretKeyConfigured ? 'Server Key Detected' : 'Not Connected Yet (Safe Mode)'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-slate-500">STRIPE_SECRET_KEY</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {stripeEnv.secretKeyConfigured ? 'Configured on server' : 'Not set yet'}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-slate-500">STRIPE_WEBHOOK_SECRET</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {stripeEnv.webhookSecretConfigured ? 'Webhook verified' : 'Awaiting registration'}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-slate-500">Stripe Mode</p>
                <select
                  value={settings.stripeMode}
                  disabled={busy}
                  onChange={(e) =>
                    void updatePaymentSettings({ stripeMode: e.target.value as 'test' | 'live' })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 bg-white text-xs"
                >
                  <option value="test">Test Mode (Sandbox)</option>
                  <option value="live">Live Mode (Requires Verified Keys)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void testStripeConnection()}
                className="px-4 py-2 rounded-lg bg-[#040C2B] hover:bg-[#1B43B8] text-white text-xs font-semibold"
              >
                Test Stripe Connection
              </button>
              {stripeTestResult && <span className="text-xs text-slate-700">{stripeTestResult}</span>}
            </div>
            <p className="text-[11px] text-slate-500">
              Note: Manual bank transfers use standard Faster Payments / Bank Transfer details. We do not advertise Bacs Direct Debit or automated collection unless separately authorised.
            </p>
          </div>
        </div>
      )}

      {/* UK Consumer Law Refunds & Complaints */}
      {subTab === 'consumer_law' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900">
                Statutory 14-Day Cancellations &amp; Refund Ledger ({refunds.length})
              </h3>
            </div>
            {refunds.length === 0 ? (
              <p className="text-xs text-slate-500">No statutory cancellation or refund requests recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {refunds.map((r) => (
                  <div key={r.id} className="border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {r.id} · {r.learnerEmail} ({r.refundType})
                      </span>
                      <span className="font-bold text-[#1B43B8]">
                        Refund £{(r.amountPence / 100).toFixed(2)} · {r.status}
                      </span>
                    </div>
                    <p className="text-slate-600">{r.reason}</p>
                    {r.calculationSummary && (
                      <p className="text-[11px] text-slate-500">{r.calculationSummary}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900">
                Learner Complaints &amp; Support Inbox ({complaints.length})
              </h3>
            </div>
            {complaints.length === 0 ? (
              <p className="text-xs text-slate-500">No complaints logged.</p>
            ) : (
              <div className="space-y-3">
                {complaints.map((c) => (
                  <div key={c.id} className="border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {c.subject} <span className="font-mono font-normal text-slate-500">({c.id})</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      {c.learnerName} · {c.learnerEmail}
                    </p>
                    <p className="text-slate-800">{c.details}</p>
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Write owner response…"
                        value={replyTextById[c.id] ?? c.responseText ?? ''}
                        onChange={(e) =>
                          setReplyTextById((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateComplaint(c.id, 'investigating')}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                      >
                        Mark Investigating
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateComplaint(c.id, 'resolved')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Editable Notification Templates & Immutable Policy Version Manager */}
      {subTab === 'templates_policies' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Editable Notification Templates</h3>
              <p className="text-xs text-slate-600">
                Customise wording sent for registrations, 24-hour holds, verified payments, 14-day cancellations, and complaints. Placeholders such as <code>{'{{learnerName}}'}</code>, <code>{'{{paymentRef}}'}</code>, and <code>{'{{amount}}'}</code> are kept intact.
              </p>
            </div>
            <div className="space-y-4">
              {templates.map((tpl) => (
                <div key={tpl.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{tpl.title}</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tpl.enabled}
                        onChange={(e) =>
                          setTemplates((prev) =>
                            prev.map((item) =>
                              item.id === tpl.id ? { ...item, enabled: e.target.checked } : item
                            )
                          )
                        }
                      />
                      <span>{tpl.enabled ? 'Enabled' : 'Disabled'}</span>
                    </label>
                  </div>
                  <label className="block text-slate-700">
                    Subject
                    <input
                      type="text"
                      value={tpl.subject}
                      onChange={(e) =>
                        setTemplates((prev) =>
                          prev.map((item) =>
                            item.id === tpl.id ? { ...item, subject: e.target.value } : item
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-slate-700">
                    Body
                    <textarea
                      rows={3}
                      value={tpl.body}
                      onChange={(e) =>
                        setTemplates((prev) =>
                          prev.map((item) =>
                            item.id === tpl.id ? { ...item, body: e.target.value } : item
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveTemplate(tpl)}
                      className="px-3 py-1.5 rounded-lg bg-[#040C2B] hover:bg-[#1B43B8] text-white font-semibold"
                    >
                      Save Template
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Immutable Policy Version Manager</h3>
              <p className="text-xs text-slate-600">
                Publishing a new policy version archives all previous versions so historic bookings always remain linked to the exact terms accepted at checkout.
              </p>
            </div>
            <form onSubmit={publishPolicyVersion} className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
              <label className="text-slate-700">
                Version code
                <input
                  type="text"
                  placeholder="e.g. v1.1"
                  value={newPolVersion}
                  onChange={(e) => setNewPolVersion(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                />
              </label>
              <label className="text-slate-700">
                Policy title
                <input
                  type="text"
                  placeholder="Updated Cancellation & Booking Terms"
                  value={newPolTitle}
                  onChange={(e) => setNewPolTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                />
              </label>
              <label className="text-slate-700">
                Lesson notice (hours)
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={newPolHours}
                  onChange={(e) => setNewPolHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                />
              </label>
              <label className="text-slate-700 md:col-span-3">
                Summary shown at checkout
                <textarea
                  rows={2}
                  placeholder="Summarise the key terms learners accept at checkout..."
                  value={newPolSummary}
                  onChange={(e) => setNewPolSummary(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                />
              </label>
              <div className="md:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#1B43B8] hover:bg-[#153594] text-white font-semibold"
                >
                  Publish New Policy Version
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {policies.map((p) => (
                <div key={p.id} className="border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {p.versionCode} — {p.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        p.active ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {p.active ? 'Active' : 'Archived'}
                    </span>
                  </div>
                  <p className="text-slate-600">{p.summaryText}</p>
                  <p className="text-[11px] text-slate-500">
                    ID: <code>{p.id}</code> · Notice: {p.cancellationNoticeHours}h · Statutory cooling-off: {p.statutoryCoolingOffDays} days
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

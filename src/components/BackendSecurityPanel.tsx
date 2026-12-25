import { useEffect, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  CreditCard,
  Database,
  FolderKanban,
  Globe,
  GraduationCap,
  Lock,
  Megaphone,
  Phone,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { getApiUrl } from '../lib/portalConfig';

interface BackendSecurityPanelProps {
  staffToken: string | null;
  onAuthExpired?: () => void;
}

interface AuditEntry {
  id: string;
  action: string;
  actor: string;
  ref: string;
  at: string;
}

interface SecuritySummary {
  bookingsCount: number;
  activeSessionsCount: number;
  processedEventsCount: number;
  auditLogCount: number;
  sessionTtlMinutes: number;
  stripeConfigured: boolean;
  webhookSecretConfigured: boolean;
  promoLive: boolean;
  databasePath?: string;
  recentAudit: AuditEntry[];
}

interface WebhookTestResult {
  ok: boolean;
  status: number;
  scenario: string;
  eventId: string;
  expectedPence: number;
  receivedPence: number;
  message: string;
}

type CrewId = 'receptionist' | 'booking' | 'payments' | 'student_check' | 'marketing' | 'admin';

const AI_CREW_ITEMS: { id: CrewId; name: string; subtitle: string; icon: typeof Phone }[] = [
  { id: 'receptionist', name: 'Receptionist', subtitle: 'Pending bookings, phone & cancellation policy check', icon: Phone },
  { id: 'booking', name: 'Booking', subtitle: 'Diary slot audit & Sunday arrangement check', icon: Calendar },
  { id: 'payments', name: 'Payments', subtitle: 'Outstanding ledger balance & upfront rule audit', icon: CreditCard },
  { id: 'student_check', name: 'Student check', subtitle: 'Promo status & unverified block bookings audit', icon: GraduationCap },
  { id: 'marketing', name: 'Marketing', subtitle: 'Published reviews, rating & SEO URL sync check', icon: Megaphone },
  { id: 'admin', name: 'Admin', subtitle: 'DVLA reminder queue & instructor payroll audit', icon: FolderKanban },
];

const PIPELINE_STEPS = [
  { num: '1', title: 'Browser', detail: 'No card inputs, no client prices' },
  { num: '2', title: '/api/checkout', detail: 'Zod checks, SQLite & server price' },
  { num: '3', title: 'Stripe Checkout', detail: 'Hosted card, Apple Pay, Google Pay' },
  { num: '4', title: 'Signed webhook', detail: 'HMAC check, once per event' },
  { num: '5', title: 'SQLite database', detail: 'Persistent records & audit trail' },
];

const API_ROUTES = [
  { method: 'GET', path: '/api/public/bootstrap', desc: 'Public · returns settings, promo state, reviews & public instructor profiles only' },
  { method: 'POST', path: '/api/checkout', desc: 'Public · strict Zod schema · server price + SQLite · Stripe Checkout session · 20/min' },
  { method: 'POST', path: '/api/webhooks/stripe', desc: 'Stripe only · raw body · HMAC signature + timestamp · SQLite idempotency · amount match' },
  { method: 'POST', path: '/api/enquiry', desc: 'Public · zero-retention · Zod validation · honeypot · 15 per minute' },
  { method: 'POST', path: '/api/staff/unlock', desc: 'Owner · salted scrypt hash in SQLite · 5 tries / 15 min lockout · 30-min hashed session' },
  { method: 'GET', path: '/api/admin/workspace', desc: 'Owner · loads full academy collections & bookings from SQLite' },
  { method: 'PUT', path: '/api/admin/workspace/:collection', desc: 'Owner · saves validated collections directly into SQLite' },
  { method: 'PATCH', path: '/api/admin/bookings/:id', desc: 'Owner · status allow-list · "paid" is webhook-only' },
  { method: 'POST', path: '/api/admin/bookings/:id/verify-student', desc: 'Owner · applies 10% student block discount & updates ledger' },
];

export function BackendSecurityPanel({ staffToken, onAuthExpired }: BackendSecurityPanelProps) {
  const [summary, setSummary] = useState<SecuritySummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [testLoading, setTestLoading] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<WebhookTestResult | null>(null);
  const [lastEventId, setLastEventId] = useState<string | null>(null);

  const [crewEnabled, setCrewEnabled] = useState<Record<CrewId, boolean>>({
    receptionist: true,
    booking: true,
    payments: true,
    student_check: true,
    marketing: true,
    admin: true,
  });
  const [crewRunning, setCrewRunning] = useState<string | null>(null);
  const [crewLog, setCrewLog] = useState<string[]>([]);

  async function refreshSummary() {
    if (!staffToken) return;
    setLoadingSummary(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/audit-log'), {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as SecuritySummary;
        setSummary(data);
      }
    } finally {
      setLoadingSummary(false);
    }
  }

  useEffect(() => {
    void refreshSummary();
  }, [staffToken]);

  async function runWebhookSelfTest(scenario: 'valid' | 'tampered' | 'wrong_secret' | 'replay') {
    if (!staffToken) return;
    setTestLoading(scenario);
    try {
      const res = await fetch(getApiUrl('/api/admin/webhook-self-test'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ scenario, replayEventId: lastEventId || undefined }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as WebhookTestResult;
      setTestResult({ ...data, status: res.status });
      if (data.eventId && scenario !== 'replay') {
        setLastEventId(data.eventId);
      }
      void refreshSummary();
    } catch {
      setTestResult({
        ok: false,
        status: 500,
        scenario,
        eventId: 'n/a',
        expectedPence: 3400,
        receivedPence: 0,
        message: 'Could not reach server webhook self-test endpoint.',
      });
    } finally {
      setTestLoading(null);
    }
  }

  async function runCrew(ids: CrewId[]) {
    if (!staffToken || ids.length === 0) return;
    const key = ids.length > 1 ? 'all' : ids[0];
    setCrewRunning(key);
    try {
      const res = await fetch(getApiUrl('/api/admin/ai-crew/run'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ agents: ids }),
      });
      if (res.ok) {
        const data = (await res.json()) as { outputs: string[] };
        setCrewLog((prev) => [...data.outputs, ...prev].slice(0, 12));
        void refreshSummary();
      }
    } finally {
      setCrewRunning(null);
    }
  }

  const securityChecks = [
    { label: 'No card or bank data collected, stored, or logged', active: true },
    {
      label: summary?.stripeConfigured
        ? 'Hosted Stripe Checkout connected'
        : 'Hosted Stripe Checkout ready (set STRIPE_SECRET_KEY)',
      active: Boolean(summary?.stripeConfigured),
    },
    { label: 'Webhook HMAC signature & timestamp check (±5 min)', active: true },
    { label: 'Event IDs persisted in SQLite (replay protection)', active: true },
    { label: 'Prices computed strictly on the server', active: true },
    { label: 'Zod schemas on every backend input', active: true },
    { label: 'Zero-retention enquiry route (no PII stored on disk)', active: true },
    { label: 'Salted scrypt owner PIN + 5-try / 15-min lockout', active: true },
    { label: 'SHA-256 hashed 30-min sessions persisted in SQLite', active: true },
    { label: 'Server-side owner session check on every admin route', active: true },
    { label: 'Secrets isolated in server environment variables', active: true },
    { label: 'CSP, HSTS, CORS allow-list, no-store & rate limits', active: true },
  ];

  const tables = [
    {
      name: 'bookings',
      schema: 'id, name, phone, email, package_id, lesson_date, student, student_verified, amount_pence, status, stripe_session',
      count: summary ? `${summary.bookingsCount} in SQLite` : 'SQLite',
    },
    {
      name: 'staff_sessions',
      schema: 'token_hash (SHA-256), expires_at (30 min persistent session table)',
      count: summary ? `${summary.activeSessionsCount} active` : 'SQLite',
    },
    {
      name: 'processed_events',
      schema: 'event_id (primary key = persistent webhook replay protection)',
      count: summary ? `${summary.processedEventsCount} seen` : 'SQLite',
    },
    {
      name: 'audit_log',
      schema: 'action, actor, ref, at (timestamped SQLite audit trail)',
      count: summary ? `${summary.auditLogCount} events` : 'SQLite',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. How the backend works */}
      <div className="rounded-2xl bg-gradient-to-b from-[#07143A] via-[#0B1E5B] to-[#081540] text-white border border-[#1B43B8]/50 p-6 sm:p-8 space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F5C542]">
            Secure Backend Architecture
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold italic tracking-tight">
            How the backend works
          </h2>
          <p className="text-xs sm:text-sm text-blue-100/85">
            All bookings, staff sessions, and academy operations persist in parameterized SQLite ({summary?.databasePath || 'ignite.db'}). Card details stay exclusively on Stripe Checkout.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {PIPELINE_STEPS.map((step) => (
            <div
              key={step.num}
              className="rounded-xl border border-white/15 bg-white/[0.06] p-4 text-center space-y-1.5"
            >
              <p className="text-base font-extrabold text-[#F5C542]">{step.num}</p>
              <p className="text-sm font-bold text-[#F5C542] break-words">{step.title}</p>
              <p className="text-xs text-blue-100/80 leading-snug">{step.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Security Checklist */}
      <div className="rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold tracking-tight inline-flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
            Security checklist
          </h3>
          <button
            type="button"
            onClick={() => void refreshSummary()}
            disabled={loadingSummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-100 border border-white/20 rounded-lg hover:bg-white/10"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh live state
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
          {securityChecks.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-2.5 rounded-xl bg-white/[0.05] border border-white/10 px-3.5 py-2.5"
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${item.active ? 'text-emerald-400' : 'text-amber-300'}`}
                aria-hidden="true"
              />
              <span className="text-slate-100">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Live Server-Side HMAC Webhook Verification Self-Test */}
      <div className="rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-4">
        <div>
          <h3 className="text-lg font-bold tracking-tight">Webhook signature &amp; replay self-test</h3>
          <p className="text-xs sm:text-sm text-blue-100/80 mt-1">
            Runs real HMAC-SHA256 signature verification on the Node server and stores event IDs in SQLite{' '}
            <code className="text-amber-200">processed_events</code>. Expected package value:{' '}
            <strong className="text-white">£36.00 (1-Hour Single Lesson)</strong>.
          </p>
        </div>

        <div
          className={`rounded-xl px-4 py-3 text-xs font-mono border ${
            !testResult
              ? 'bg-slate-950/40 border-white/10 text-blue-200/75'
              : testResult.ok
              ? 'bg-emerald-950/60 border-emerald-400/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-400/40 text-rose-200'
          }`}
        >
          {!testResult ? (
            'Select a verification test below to exercise HMAC signing, amount enforcement, and SQLite replay protection.'
          ) : (
            <div className="flex items-start gap-2">
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-0.5">
                <p className="font-semibold">
                  HTTP {testResult.status} · {testResult.message}
                </p>
                <p className="text-[11px] opacity-85">
                  event_id: {testResult.eventId} · expected: £{(testResult.expectedPence / 100).toFixed(2)} · received: £{(testResult.receivedPence / 100).toFixed(2)}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          {[
            { id: 'valid' as const, label: 'Valid signed webhook' },
            { id: 'tampered' as const, label: 'Tampered amount (£1)' },
            { id: 'wrong_secret' as const, label: 'Wrong secret' },
            { id: 'replay' as const, label: 'Replay last event' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={testLoading !== null || (btn.id === 'replay' && !lastEventId)}
              onClick={() => void runWebhookSelfTest(btn.id)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#2554DC] disabled:opacity-50 rounded-xl border border-white/15 transition-colors"
            >
              {testLoading === btn.id ? 'Checking…' : btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4. API Routes & SQLite Stores */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-3">
          <h3 className="text-lg font-bold tracking-tight inline-flex items-center gap-2">
            <Server className="w-5 h-5 text-[#F5C542]" aria-hidden="true" />
            API routes
          </h3>
          <div className="space-y-2.5">
            {API_ROUTES.map((route) => (
              <div
                key={`${route.method}-${route.path}`}
                className="rounded-xl bg-white/[0.06] border border-white/10 px-4 py-3"
              >
                <p className="font-mono text-xs sm:text-sm font-bold text-[#F5C542] break-all">
                  {route.method} {route.path}
                </p>
                <p className="text-xs text-blue-100/80 mt-0.5">{route.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-3">
            <h3 className="text-lg font-bold tracking-tight inline-flex items-center gap-2">
              <Database className="w-5 h-5 text-[#F5C542]" aria-hidden="true" />
              SQLite database tables
            </h3>
            <div className="space-y-2.5">
              {tables.map((tbl) => (
                <div
                  key={tbl.name}
                  className="rounded-xl bg-white/[0.06] border border-white/10 px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-sm font-bold text-[#F5C542]">{tbl.name}</p>
                    <span className="text-[11px] font-mono text-blue-200">{tbl.count}</span>
                  </div>
                  <p className="text-xs text-blue-100/80 mt-0.5 leading-relaxed">{tbl.schema}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-3 text-xs sm:text-sm">
            <h3 className="text-lg font-bold tracking-tight">Where each part lives</h3>
            <div className="space-y-2.5 text-blue-100/90 leading-relaxed">
              <p className="flex items-start gap-2.5">
                <Globe className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white">Public website:</strong> visitors only see pricing, reviews, pass gallery, enquiry, and legal pages — zero diary, admin, or learner balances are exposed.
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#F5C542] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white">Admin &amp; staff area:</strong> hidden behind the footer Staff Login PIN gate, unlocked strictly by a server-verified 30-minute hashed session token held only in memory.
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <Server className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-white">API (Node + SQLite):</strong> enforces Zod input validation, server-only pricing, signed HMAC webhooks, SQLite persistence, and owner authentication.
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Live Operational Crew Checks */}
      <div className="rounded-2xl bg-[#0A1B4D] text-white border border-[#1B43B8]/40 p-6 space-y-4">
        <div>
          <h3 className="text-lg font-bold tracking-tight inline-flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#F5C542]" aria-hidden="true" />
            Operational audit crew
          </h3>
          <p className="text-xs text-blue-100/75 mt-0.5">
            Live server checks querying real bookings, balances, diary slots, and DVLA records persisted in SQLite.
          </p>
        </div>

        <div className="divide-y divide-white/10">
          {AI_CREW_ITEMS.map((agent) => {
            const Icon = agent.icon;
            const enabled = crewEnabled[agent.id];
            return (
              <div key={agent.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[#F5C542]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{agent.name}</p>
                    <p className="text-xs text-blue-100/75 truncate">{agent.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={!enabled || crewRunning !== null}
                    onClick={() => void runCrew([agent.id])}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#1B43B8] hover:bg-[#2554DC] disabled:opacity-40 rounded-lg border border-white/15"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    {crewRunning === agent.id ? 'Checking…' : 'Run'}
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`Toggle ${agent.name} check`}
                    onClick={() => setCrewEnabled((prev) => ({ ...prev, [agent.id]: !prev[agent.id] }))}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center ${
                      enabled ? 'bg-[#F5C542] justify-end' : 'bg-white/20 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={crewRunning !== null}
          onClick={() =>
            void runCrew(
              AI_CREW_ITEMS.filter((a) => crewEnabled[a.id]).map((a) => a.id)
            )
          }
          className="px-5 py-2.5 text-sm font-bold text-[#0A1B4D] bg-[#F5C542] hover:bg-amber-300 disabled:opacity-50 rounded-xl transition-colors"
        >
          {crewRunning === 'all' ? 'Running enabled checks…' : 'Run all enabled'}
        </button>

        {crewLog.length > 0 && (
          <div className="rounded-xl bg-slate-950/45 border border-white/10 p-3.5 space-y-1 text-xs font-mono text-blue-100">
            {crewLog.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        )}
      </div>

      {/* 6. Recent Server Audit Log */}
      {summary && summary.recentAudit.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Recent Server Audit Log ({summary.auditLogCount})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              SQLite persisted · {summary.databasePath || 'ignite.db'}
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs font-mono">
            {summary.recentAudit.slice(0, 10).map((entry) => (
              <div key={entry.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#0F276F]">{entry.action}</span>
                <span className="text-slate-600">{entry.ref}</span>
                <span className="text-slate-400">
                  {entry.actor} · {new Date(entry.at).toLocaleTimeString('en-GB')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

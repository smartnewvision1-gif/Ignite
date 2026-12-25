import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  ExternalLink,
  FileClock,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type {
  AuthUser,
  BackupSnapshotRecord,
  CmsRevisionRecord,
  Instructor,
  RefundRequestRecord,
  SiteSettings,
  UserRole,
} from '../types';
import {
  getApiUrl,
  PORTAL_DOMAINS,
  PORTAL_METADATA,
  PRIVATE_INSTRUCTOR_ACCESS_PATH,
  PRIVATE_OWNER_ACCESS_PATH,
  type PortalTarget,
} from '../lib/portalConfig';

interface EnterpriseGovPanelProps {
  staffToken: string | null;
  onAuthExpired?: () => void;
  settings: SiteSettings;
  instructors: Instructor[];
  onAppliedSettings: (settings: SiteSettings) => void;
}

const PORTAL_KEYS: PortalTarget[] = ['www', 'book', 'staff', 'diary', 'operations', 'admin'];

export function EnterpriseGovPanel({
  staffToken,
  onAuthExpired,
  settings,
  instructors,
  onAppliedSettings,
}: EnterpriseGovPanelProps) {
  const [cmsDraftInfo, setCmsDraftInfo] = useState<{
    publishedVersion: number;
    publishedAt: string | null;
    hasUnpublishedChanges: boolean;
    revisions: CmsRevisionRecord[];
  } | null>(null);
  const [publishNote, setPublishNote] = useState('Website copy & SEO update');
  const [cmsStatus, setCmsStatus] = useState<string | null>(null);

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [ownerBootstrapRequired, setOwnerBootstrapRequired] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState('mfkhan2019@gmail.com');
  const [ownerName, setOwnerName] = useState('Mohammed Farukh Khan');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerUserToken, setOwnerUserToken] = useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaUri, setMfaUri] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);

  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('instructor');
  const [newUserInstructorId, setNewUserInstructorId] = useState(instructors[0]?.id || 'inst-1');

  const [refunds, setRefunds] = useState<RefundRequestRecord[]>([]);
  const [backups, setBackups] = useState<BackupSnapshotRecord[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const loadGovernanceState = useCallback(async () => {
    if (!staffToken) return;
    setPanelError(null);
    const headers = { Authorization: `Bearer ${staffToken}` };
    try {
      const [meRes, cmsRes, usersRes, refundsRes, backupsRes] = await Promise.all([
        fetch(getApiUrl('/api/auth/me'), { headers }),
        fetch(getApiUrl('/api/cms/draft'), { headers }),
        fetch(getApiUrl('/api/admin/users'), { headers }),
        fetch(getApiUrl('/api/admin/refunds'), { headers }),
        fetch(getApiUrl('/api/admin/backups'), { headers }),
      ]);

      if ([meRes, cmsRes, usersRes, refundsRes, backupsRes].some((r) => r.status === 401)) {
        onAuthExpired?.();
        return;
      }
      if (meRes.ok) {
        const me = (await meRes.json()) as { ownerBootstrapRequired?: boolean };
        setOwnerBootstrapRequired(Boolean(me.ownerBootstrapRequired));
      }
      if (cmsRes.ok) {
        const cms = (await cmsRes.json()) as {
          publishedVersion: number;
          publishedAt: string | null;
          hasUnpublishedChanges: boolean;
          revisions: CmsRevisionRecord[];
        };
        setCmsDraftInfo(cms);
      }
      if (usersRes.ok) {
        const uData = (await usersRes.json()) as { users: AuthUser[] };
        setUsers(uData.users || []);
      }
      if (refundsRes.ok) {
        const rData = (await refundsRes.json()) as { requests: RefundRequestRecord[] };
        setRefunds(rData.requests || []);
      }
      if (backupsRes.ok) {
        const bData = (await backupsRes.json()) as { backups: BackupSnapshotRecord[] };
        setBackups(bData.backups || []);
      }
    } catch {
      setPanelError('Could not load enterprise governance status from server.');
    }
  }, [staffToken, onAuthExpired]);

  useEffect(() => {
    void loadGovernanceState();
  }, [loadGovernanceState]);

  async function handleSaveDraft() {
    if (!staffToken) return;
    setCmsStatus(null);
    const res = await fetch(getApiUrl('/api/cms/draft'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ draft: settings }),
    });
    if (res.status === 401) {
      onAuthExpired?.();
      return;
    }
    if (res.status === 404) {
      setCmsStatus('CMS draft staging is only available on the local Node server.');
      return;
    }
    if (res.ok) {
      setCmsStatus('Saved settings to CMS Draft without modifying the live public site.');
      await loadGovernanceState();
    }
  }

  async function handlePublishDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken) return;
    setCmsStatus(null);
    const res = await fetch(getApiUrl('/api/cms/publish'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ note: publishNote, draft: settings }),
    });
    if (res.status === 401) {
      onAuthExpired?.();
      return;
    }
    if (res.status === 404) {
      setCmsStatus('CMS publish versioning is only available on the local Node server.');
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (data.published) onAppliedSettings(data.published as SiteSettings);
      setCmsStatus(`Published live as CMS v${data.version}.`);
      await loadGovernanceState();
    } else {
      setCmsStatus(data.error || 'Publish failed.');
    }
  }

  async function handleRollback(version: number) {
    if (!staffToken) return;
    setCmsStatus(null);
    const res = await fetch(getApiUrl('/api/cms/rollback'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ version }),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.published) onAppliedSettings(data.published as SiteSettings);
      setCmsStatus(`Rolled back live website to v${version} (recorded as v${data.version}).`);
      await loadGovernanceState();
    }
  }

  async function handleBootstrapOwner(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken) return;
    setAuthFeedback(null);
    const res = await fetch(getApiUrl('/api/auth/bootstrap-owner'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        email: ownerEmail,
        fullName: ownerName,
        password: ownerPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthFeedback(data.error || 'Could not create owner account.');
      return;
    }
    setOwnerPassword('');
    setOwnerUserToken(data.token);
    setOwnerBootstrapRequired(false);
    setAuthFeedback('Owner individual account created. Enroll TOTP 2FA below to harden Owner sign-ins.');
    await loadGovernanceState();
  }

  async function handleStartOwnerMfa() {
    const token = ownerUserToken || staffToken;
    if (!token) return;
    setAuthFeedback(null);
    const res = await fetch(getApiUrl('/api/auth/mfa/enroll'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthFeedback(data.error || 'Unable to start TOTP enrollment.');
      return;
    }
    setMfaSecret(data.secret);
    setMfaUri(data.otpauthUri);
  }

  async function handleVerifyOwnerMfa(e: React.FormEvent) {
    e.preventDefault();
    const token = ownerUserToken || staffToken;
    if (!token) return;
    const res = await fetch(getApiUrl('/api/auth/mfa/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code: mfaCode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthFeedback(data.error || 'Invalid 6-digit code.');
      return;
    }
    setMfaSecret(null);
    setMfaUri(null);
    setMfaCode('');
    setAuthFeedback('TOTP 2FA verified and enabled for your Owner account.');
    await loadGovernanceState();
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken) return;
    setAuthFeedback(null);
    const res = await fetch(getApiUrl('/api/admin/users'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        email: newUserEmail,
        fullName: newUserName,
        password: newUserPassword,
        role: newUserRole,
        instructorId: newUserRole === 'instructor' ? newUserInstructorId : null,
      }),
    });
    if (res.status === 401) {
      onAuthExpired?.();
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAuthFeedback(data.error || 'Could not create user.');
      return;
    }
    setNewUserEmail('');
    setNewUserName('');
    setNewUserPassword('');
    setAuthFeedback(`Provisioned ${data.user.role} account for ${data.user.email}.`);
    await loadGovernanceState();
  }

  async function handleRefundDecision(id: string, status: 'approved_refund' | 'approved_credit' | 'declined') {
    if (!staffToken) return;
    const res = await fetch(getApiUrl(`/api/admin/refunds/${encodeURIComponent(id)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await loadGovernanceState();
    }
  }

  async function handleRunBackup() {
    if (!staffToken) return;
    setBackupBusy(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/backups'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      if (res.ok) {
        await loadGovernanceState();
      }
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {panelError && (
        <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
          {panelError}
        </div>
      )}

      {/* 1. Multi-Portal Subdomain Switcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Separate Hostinger Applications &amp; Central API Architecture
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Independently deployable subdomain builds connected to one central server API and database model.
            </p>
          </div>
          <a
            href="/staging"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0A1B4D] bg-[#EEF2FC] border border-[#1B43B8]/30 rounded-lg hover:bg-[#E0E7FA] whitespace-nowrap"
          >
            Open Staging Review Hub
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        <div className="p-4 rounded-xl bg-[#F7F8FB] border border-slate-200 text-xs space-y-1.5">
          <p className="font-semibold text-slate-900">
            Hidden Login Links (Removed from Public Website Footer)
          </p>
          <p className="text-slate-600">
            Bookmark these private URLs directly — no owner or instructor login links appear on the public footer:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
            <p className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 select-all break-all">
              Owner Gate: {PRIVATE_OWNER_ACCESS_PATH} (or admin.ignitedrivingacademy.com)
            </p>
            <p className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 select-all break-all">
              Instructor Gate: {PRIVATE_INSTRUCTOR_ACCESS_PATH} (or staff.ignitedrivingacademy.com)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {PORTAL_KEYS.map((key) => {
            const meta = PORTAL_METADATA[key];
            const prodUrl = PORTAL_DOMAINS[key];
            const localUrl =
              key === 'admin'
                ? PRIVATE_OWNER_ACCESS_PATH
                : key === 'staff'
                  ? PRIVATE_INSTRUCTOR_ACCESS_PATH
                  : key === 'www'
                    ? '/'
                    : `/staging/${key}/`;
            return (
              <div key={key} className="p-4 rounded-xl border border-slate-200 bg-[#F7F8FB] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0A1B4D]">{meta.badge}</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {meta.noindex ? 'noindex' : 'indexed'}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-700 break-all">{prodUrl}</p>
                <div className="pt-1 flex items-center justify-between gap-2">
                  <a
                    href={localUrl}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B43B8] hover:underline"
                  >
                    Open Portal
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. CMS Draft / Publish / Revision Rollback */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <FileClock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
              CMS Draft, Publish &amp; Immutable Revision History
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Live site version:{' '}
              <span className="font-mono font-semibold text-slate-900">
                v{cmsDraftInfo?.publishedVersion ?? 1}
              </span>
              {cmsDraftInfo?.hasUnpublishedChanges ? ' · Unpublished draft changes pending' : ' · Draft in sync'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Save Settings as Draft
          </button>
        </div>

        <form onSubmit={handlePublishDraft} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={publishNote}
            onChange={(e) => setPublishNote(e.target.value)}
            placeholder="Release note (e.g. Updated Coventry pricing banner)"
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
          >
            Publish Live Snapshot
          </button>
        </form>

        {cmsStatus && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {cmsStatus}
          </p>
        )}

        <div className="divide-y divide-slate-200 text-xs">
          {(cmsDraftInfo?.revisions || []).slice(0, 6).map((rev) => (
            <div key={rev.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-[#1B43B8]">v{rev.version}</span> · {rev.note}
                </p>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {rev.publishedBy} · {rev.publishedAt.slice(0, 19).replace('T', ' ')} UTC
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRollback(rev.version)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Rollback
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Owner Account, TOTP 2FA & RBAC Provisioning */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
            Individual Accounts, TOTP 2FA MFA &amp; Role Access (RBAC)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Create role-scoped accounts (`owner`, `admin`, `instructor`, `customer`) and enforce TOTP two-factor codes.
          </p>
        </div>

        {ownerBootstrapRequired && (
          <form onSubmit={handleBootstrapOwner} className="p-4 rounded-xl bg-[#EEF2FC] border border-[#1B43B8]/30 space-y-3">
            <p className="text-xs font-bold text-[#0A1B4D] inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              Link Individual Owner Login (Required Before Enrolling Owner TOTP 2FA)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Full name"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="Owner email"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={8}
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="Strong password (min 8 chars)"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-lg"
            >
              Create Owner Account
            </button>
          </form>
        )}

        {ownerUserToken && (
          <div className="p-4 rounded-xl bg-[#F7F8FB] border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-900">
                Owner Authenticator 2FA Enrollment
              </p>
              {!mfaSecret && (
                <button
                  type="button"
                  onClick={() => void handleStartOwnerMfa()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] rounded-lg"
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Generate TOTP Secret
                </button>
              )}
            </div>
            {mfaSecret && (
              <div className="space-y-2">
                <p className="font-mono text-xs bg-white p-2.5 rounded border border-slate-200 select-all">
                  Secret: {mfaSecret}
                </p>
                {mfaUri && <p className="font-mono text-[11px] text-slate-500 break-all">{mfaUri}</p>}
                <form onSubmit={handleVerifyOwnerMfa} className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit authenticator code"
                    className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg"
                  >
                    Verify &amp; Activate
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {authFeedback && <p className="text-xs font-medium text-[#1B43B8]">{authFeedback}</p>}

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="text"
            required
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="Staff or learner name"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            required
            value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
            placeholder="Account email"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newUserPassword}
            onChange={(e) => setNewUserPassword(e.target.value)}
            placeholder="Temp password (min 8)"
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex gap-1.5">
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserRole)}
              className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="instructor">instructor</option>
              <option value="admin">admin</option>
              <option value="customer">customer</option>
            </select>
            {newUserRole === 'instructor' && (
              <select
                value={newUserInstructorId}
                onChange={(e) => setNewUserInstructorId(e.target.value)}
                className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {instructors.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            Add User
          </button>
        </form>

        {users.length > 0 && (
          <div className="divide-y divide-slate-200 text-xs">
            {users.map((u) => (
              <div key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{u.fullName}</span>{' '}
                  <span className="font-mono text-slate-500">({u.email})</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-[#1B43B8] font-semibold">{u.role}</span>
                  {u.instructorId && <span className="text-slate-500">scope:{u.instructorId}</span>}
                  <span className={u.mfaEnabled ? 'text-emerald-700' : 'text-slate-400'}>
                    {u.mfaEnabled ? 'MFA:ON' : 'MFA:OFF'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. 14-Day Refunds & 24h Cancellations Queue */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            14-Day Refund &amp; 24-Hour Cancellation Queue ({refunds.length})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Consumer-rights refund requests submitted by learners from book.ignitedrivingacademy.com.
          </p>
        </div>

        {refunds.length === 0 ? (
          <p className="text-xs text-slate-500">No pending refund or notice cancellation requests.</p>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {refunds.map((r) => (
              <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono">{r.bookingId}</span> · {r.userEmail} · {r.requestType}
                  </p>
                  <p className="text-slate-600">{r.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-700">{r.status}</span>
                  {r.status === 'pending_review' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRefundDecision(r.id, 'approved_refund')}
                        className="px-2.5 py-1 text-xs font-medium text-emerald-800 border border-emerald-300 rounded hover:bg-emerald-50"
                      >
                        Approve Refund
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRefundDecision(r.id, 'approved_credit')}
                        className="px-2.5 py-1 text-xs font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded hover:bg-[#EEF2FC]"
                      >
                        Issue Credit
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Online Database Backups & Integrity Verification */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
              Verified SQLite Online Snapshots ({backups.length})
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Creates consistent point-in-time `VACUUM INTO` snapshot, computes SHA-256 hash, and executes `PRAGMA integrity_check`.
            </p>
          </div>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleRunBackup()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            {backupBusy ? 'Snapshotting…' : 'Create & Verify Backup Now'}
          </button>
        </div>

        {backups.length === 0 ? (
          <p className="text-xs text-slate-500">
            No manual backup snapshots generated yet. Click above to verify live database backup integrity.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {backups.map((b) => (
              <div key={b.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                <div>
                  <span className="font-semibold text-slate-900">{b.fileName}</span>{' '}
                  <span className="text-slate-500">({(b.bytes / 1024).toFixed(1)} KB)</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">sha256:{b.sha256.slice(0, 14)}…</span>
                  <span
                    className={
                      b.integrityStatus === 'verified'
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-700 font-semibold'
                    }
                  >
                    {b.integrityStatus}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  PORTAL_METADATA,
  PRIVATE_INSTRUCTOR_ACCESS_PATH,
  PRIVATE_OWNER_ACCESS_PATH,
  type PortalTarget,
} from '../lib/portalConfig';
import { getApiUrl } from '../lib/portalConfig';

interface StagingPortalEntry {
  target: PortalTarget;
  built: boolean;
  reviewPath: string;
  stagingOrigin: string;
  prodOrigin: string;
  hasIndexHtml: boolean;
  hasHtaccess: boolean;
  hasRobotsDisallow: boolean;
  noindexVerified: boolean;
  assetBundles: number;
  totalBytes: number;
  builtAt: string | null;
}

interface StagingManifestResponse {
  stage: string;
  allBuilt: boolean;
  generatedAt: string | null;
  portals: StagingPortalEntry[];
}

interface SmokeResult {
  httpOk: boolean;
  stagingTitleOk: boolean;
  noindexHeaderOk: boolean;
}

interface StagingReviewPortalProps {
  onNavigatePublic: () => void;
}

export function StagingReviewPortal({ onNavigatePublic }: StagingReviewPortalProps) {
  const [manifest, setManifest] = useState<StagingManifestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [smokeResults, setSmokeResults] = useState<Record<string, SmokeResult>>({});
  const [runningSmoke, setRunningSmoke] = useState(false);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/staging/manifest'));
      if (!res.ok) return;
      const data = (await res.json()) as StagingManifestResponse;
      setManifest(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  async function handleRunSmokeChecks() {
    if (!manifest) return;
    setRunningSmoke(true);
    const next: Record<string, SmokeResult> = {};
    try {
      await Promise.all(
        manifest.portals.map(async (p) => {
          if (!p.built) {
            next[p.target] = { httpOk: false, stagingTitleOk: false, noindexHeaderOk: false };
            return;
          }
          const res = await fetch(p.reviewPath);
          const html = await res.text();
          const xRobots = res.headers.get('x-robots-tag') || '';
          next[p.target] = {
            httpOk: res.ok,
            stagingTitleOk: html.includes('[STAGING]'),
            noindexHeaderOk: /noindex/i.test(xRobots) && /noindex/i.test(html),
          };
        })
      );
      setSmokeResults(next);
    } finally {
      setRunningSmoke(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FB] text-slate-900">
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Layers className="w-5 h-5 text-[#1B43B8] shrink-0" aria-hidden="true" />
          <span className="font-display text-base font-bold tracking-tight text-[#0A1B4D] truncate">
            Staging Build Review Hub (All 6 Subdomains)
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadManifest()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onNavigatePublic}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Main App
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#AD7508]">
              Pre-Production Verification Gate · Search Engines Blocked (noindex)
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Staging Subdomain Bundles Ready for Review
            </h1>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Each card launches the compiled static Vite bundle from <code className="font-mono">dist-staging/&lt;portal&gt;/</code> wired to the live staging backend. Inspect every portal cleanly before publishing to production Hostinger DNS.
            </p>
          </div>

          <button
            type="button"
            disabled={loading || runningSmoke || !manifest?.allBuilt}
            onClick={() => void handleRunSmokeChecks()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {runningSmoke ? 'Verifying 6 Portals…' : 'Verify All 6 Staging URLs'}
          </button>
        </section>

        {manifest?.generatedAt && (
          <p className="text-xs font-mono text-slate-500 tabular-nums">
            Last staging build completed: {manifest.generatedAt.slice(0, 19).replace('T', ' ')} UTC ·{' '}
            {manifest.portals.filter((p) => p.built).length}/6 portals verified on disk
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(manifest?.portals || []).map((entry) => {
            const meta = PORTAL_METADATA[entry.target];
            const smoke = smokeResults[entry.target];
            return (
              <div
                key={entry.target}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#0A1B4D]">{meta.badge}</h2>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        entry.built ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {entry.built ? 'BUILT' : 'NOT BUILT'}
                    </span>
                  </div>

                  <p className="text-xs font-mono text-slate-700 break-all">{entry.stagingOrigin}</p>
                  <p className="text-xs text-slate-500 leading-relaxed">{meta.description}</p>

                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                    <span>Size: {(entry.totalBytes / 1024).toFixed(0)} KB</span>
                    <span>Bundles: {entry.assetBundles}</span>
                    <span>.htaccess: {entry.hasHtaccess ? 'YES' : 'NO'}</span>
                    <span>noindex: {entry.noindexVerified ? 'LOCKED' : 'CHECK'}</span>
                  </div>

                  {smoke && (
                    <div className="pt-2 border-t border-slate-100 text-[11px] font-medium space-y-1">
                      <p className={smoke.httpOk && smoke.stagingTitleOk && smoke.noindexHeaderOk ? 'text-emerald-700' : 'text-rose-700'}>
                        <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
                        HTTP {smoke.httpOk ? '200 OK' : 'FAIL'} · Staging Tag {smoke.stagingTitleOk ? 'OK' : 'MISSING'} · noindex Header {smoke.noindexHeaderOk ? 'OK' : 'MISSING'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                  <a
                    href={entry.reviewPath}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-lg whitespace-nowrap"
                  >
                    Review Built Portal
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <span className="text-[11px] font-mono text-slate-400 truncate">
                    → {entry.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-2.5">
          <p className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
            Private Staff &amp; Owner Access Links (Removed from Public Website Footer)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
            <p className="bg-[#F7F8FB] border border-slate-200 rounded-lg px-3 py-2 select-all break-all">
              Owner Login: {PRIVATE_OWNER_ACCESS_PATH}
            </p>
            <p className="bg-[#F7F8FB] border border-slate-200 rounded-lg px-3 py-2 select-all break-all">
              Instructor Login: {PRIVATE_INSTRUCTOR_ACCESS_PATH}
            </p>
          </div>
          <p>
            Once you approve these 6 staging portals here or on Hostinger staging subdomains (`staging.ignitedrivingacademy.com`, `staging-book.`, `staging-staff.`, `staging-diary.`, `staging-operations.`, `staging-admin.`), promote to production using <code className="font-mono">npm run build:portals</code>. Your Hostinger AI Builder site remains untouched.
          </p>
        </section>
      </main>
    </div>
  );
}

import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ACADEMY_ASSETS } from '../lib/assets';

type FaultModeId = 'overview' | 'driving' | 'serious' | 'dangerous' | 'checks';

const FAULT_MODES: Array<{
  id: FaultModeId;
  label: string;
  ruleBadge: string;
  headline: string;
  detail: string;
  examples: string[];
}> = [
  {
    id: 'overview',
    label: 'How Scoring Works',
    ruleBadge: 'Max 15 Minor · 0 Serious / Dangerous',
    headline: 'Inside the UK DVSA Practical Driving Test Report (Form DL25)',
    detail:
      'Every examiner in Coventry uses Form DL25 (digitally on their iPad and printed/emailed on completion). You pass automatically if you complete the 40-minute drive with zero Serious faults, zero Dangerous faults, and 15 or fewer total Driving (minor) faults.',
    examples: [
      'Driving Fault (Minor): A minor slip that is not potentially dangerous — up to 15 allowed overall.',
      'Repeated Minor Faults: Making the same minor fault 3+ times (e.g. missing blind-spot checks repeatedly) shows a habit and upgrades to a Serious fault.',
      'Show Me / Tell Me + Eyesight: Must read a number plate from 20m cleanly; incorrect safety questions only record 1 driving fault (unless loss of control occurs during Show Me).',
      '1 Manoeuvre + Possible Emergency Stop: One parking/reversing manoeuvre (Parallel, Reverse Bay, Forward Bay, or Pull Up on the Right) plus a 1-in-3 chance of an Emergency Stop.',
    ],
  },
  {
    id: 'driving',
    label: 'Driving Faults (Minor)',
    ruleBadge: 'Pass Limit: Up to 15 Total',
    headline: 'When a Mistake Counts Only as a Minor Fault',
    detail:
      'A single Driving Fault means you made a slight error in observation, judgement, or positioning, yet no other road user was forced to slow down, swerve, or stop because of it.',
    examples: [
      'Control / Clutch: Stalling once safely at traffic lights and recovering calmly with handbrake & check.',
      'Steering / Positioning: Touching the kerb lightly during a slow reverse bay manoeuvre without mounting the pavement.',
      'Move Off / Gears: Selecting 3rd instead of 1st briefly or hesitating a couple of seconds on a quiet junction.',
      'Mirrors / Signals: Forgetting a signal on an empty side street when no other pedestrian or driver was affected.',
    ],
  },
  {
    id: 'serious',
    label: 'Serious Faults (Fail)',
    ruleBadge: 'Immediate Fail (1 = Unsuccessful)',
    headline: 'Potentially Dangerous Habits or Critical Mistakes',
    detail:
      'A Serious Fault (Marked "S" on Form DL25) happens when an action becomes potentially dangerous OR when you repeat the exact same Driving Fault habitually (usually 3–4+ times) during the test.',
    examples: [
      'Observation at Junctions / Roundabouts: Emerging without checking right adequately when oncoming cars have priority.',
      'Speed & Compliance: Exceeding a 30mph / 20mph speed limit clearly, or misreading red traffic lights.',
      'Repeated Mirror / Signal Habit: Failing to check left/right mirrors before lane changes around Longford Island repeatedly.',
      'Undue Hesitation: Sitting stationary at empty roundabouts or mini-roundabouts when safe gaps are clearly open.',
    ],
  },
  {
    id: 'dangerous',
    label: 'Dangerous Faults (Fail)',
    ruleBadge: 'Examiner Intervention (Immediate Fail)',
    headline: 'Actual Danger to You, Examiner, or Public',
    detail:
      'A Dangerous Fault (Marked "D" on Form DL25) occurs when an actual danger arises to people or property, or when the examiner has to grab the steering wheel, apply dual-control pedals, or intervene verbally.',
    examples: [
      'Dual-Control Intervention: Failing to brake at a pedestrian crossing or pulling into the path of fast A444 traffic.',
      'Kerb Mounting at Speed: Driving onto a pavement where pedestrians could be struck.',
      'Opposite Carriageway: Turning into a one-way street or sweeping onto the wrong side around blind bends.',
      'Severe Door / Blind Spot Hazard: Moving off or opening a lane without checking an overtaking cyclist.',
    ],
  },
  {
    id: 'checks',
    label: 'Core Assessment Sections',
    ruleBadge: '27 DVSA Competencies Assessed',
    headline: 'Key Boxes Checked by Examiners at Bayton Road (CV7 9EJ)',
    detail:
      'Rather than memorising a script, examiners grade consistent real-world anticipation across these core DL25 boxes throughout Bayton Road Industrial Estate, Exhall, Bedworth, and the A444.',
    examples: [
      'Junctions (Approach Speed, Observation, Turning Right/Left, Cutting Corners).',
      'Judgement (Overtaking, Meeting Traffic in Narrow Parked Streets, Crossing Traffic).',
      'Control (Accelerator, Clutch, Gears, Footbrake, Parking Brake, Steering).',
      '20-Minute Independent Driving (Following Sat-Nav or Road Signs without turn-by-turn prompts).',
    ],
  },
];

export const ExaminerMarkingSheetSection: React.FC = () => {
  const [activeMode, setActiveMode] = useState<FaultModeId>('overview');
  const selected = FAULT_MODES.find((m) => m.id === activeMode) || FAULT_MODES[0];

  return (
    <section
      id="examiner-sheet"
      aria-labelledby="examiner-sheet-heading"
      className="py-20 bg-white border-t border-slate-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-10">
          <div className="max-w-3xl">
            <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#1B43B8]">
              Official DVSA Practical Test Guide · Form DL25
            </p>
            <h2
              id="examiner-sheet-heading"
              className="mt-2 text-3xl sm:text-4xl font-extrabold text-[#040C2B] tracking-tight"
            >
              Examiner’s Marking Sheet &amp; How Scoring Works.
            </h2>
            <p className="mt-3 text-slate-600 text-base leading-[1.5]">
              Know exactly what your examiner writes down during your practical test at{' '}
              <strong className="text-slate-900">Coventry (Bayton Road, CV7 9EJ)</strong>. Understanding the
              difference between Driving Faults, Serious Faults, and repeated minor habits takes the mystery out of
              test day.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Max 15 Driving Faults
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-amber-700">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" /> 0 Serious Faults
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-red-700">
              <ShieldAlert className="w-4 h-4" aria-hidden="true" /> 0 Dangerous Faults
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: High-Contrast Examiner Marking Sheet Photo & Quick Key */}
          <div className="lg:col-span-5 space-y-4">
            <figure className="rounded-3xl overflow-hidden border border-slate-200 bg-slate-50 shadow-sm">
              <div className="relative bg-slate-100">
                <img
                  src={ACADEMY_ASSETS.examinerMarkingSheet}
                  alt="UK DVSA Practical Driving Test Examiner Marking Sheet Form DL25 on clipboard"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover"
                />
              </div>
              <figcaption className="p-4 sm:p-5 bg-white border-t border-slate-200 leading-[1.5]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#0B2A9E]">
                    DVSA Practical Test Report (Form DL25)
                  </span>
                  <span className="text-[13px] font-semibold text-slate-600">40-Min Assessment</span>
                </div>
                <p className="mt-2 text-base text-slate-600 leading-[1.5]">
                  Examiners tally boxes digitally on their iPad and email an identical DL25 breakdown showing exact
                  Driving (/), Serious (S), and Dangerous (D) marks immediately after the test.
                </p>
              </figcaption>
            </figure>

            {/* 3-Box Pass/Fail Score Threshold Summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-center leading-[1.5]">
                <p className="text-xl font-extrabold text-emerald-800 tabular-nums">0–15</p>
                <p className="text-[13px] font-bold text-emerald-900 mt-0.5">Driving Faults</p>
                <p className="text-[13px] text-emerald-800">Allowed to Pass</p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-center leading-[1.5]">
                <p className="text-xl font-extrabold text-amber-800 tabular-nums">0</p>
                <p className="text-[13px] font-bold text-amber-900 mt-0.5">Serious Faults</p>
                <p className="text-[13px] text-amber-800">1+ Causes Fail</p>
              </div>
              <div className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5 text-center leading-[1.5]">
                <p className="text-xl font-extrabold text-red-800 tabular-nums">0</p>
                <p className="text-[13px] font-bold text-red-900 mt-0.5">Dangerous</p>
                <p className="text-[13px] text-red-800">Dual Control / Risk</p>
              </div>
            </div>
          </div>

          {/* Right: Interactive DL25 Explainer Panel */}
          <div className="lg:col-span-7 bg-[#F8FAFC] border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm leading-[1.5]">
            <div className="flex flex-wrap gap-2 pb-5 border-b border-slate-200" role="tablist">
              {FAULT_MODES.map((mode) => {
                const isActive = mode.id === activeMode;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveMode(mode.id)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-base font-bold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#040C2B] text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-[#2250E8] hover:text-[#2250E8]'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#1B43B8]">
                  <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                  {selected.ruleBadge}
                </span>
                <a
                  href="https://www.gov.uk/government/publications/national-standard-for-driver-and-rider-training"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 text-base font-semibold text-slate-600 hover:text-[#1B43B8] underline"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" /> GOV.UK National Standard
                </a>
              </div>

              <div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-[#040C2B]">{selected.headline}</h3>
                <p className="mt-2.5 text-base text-slate-700 leading-[1.5]">{selected.detail}</p>
              </div>

              <div className="space-y-2.5 pt-2">
                {selected.examples.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 p-4 rounded-2xl bg-white border border-slate-200 leading-[1.5]"
                  >
                    {selected.id === 'dangerous' ? (
                      <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : selected.id === 'serious' ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-[#2250E8] shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <p className="text-base text-slate-700 leading-[1.5]">{item}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-[#040C2B] text-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 leading-[1.5]">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5 text-[#F2C144]" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#FAE392]">
                      Mock Tests Before Your Real Date
                    </p>
                    <p className="text-base text-slate-200 mt-1">
                      At Ignite Driving Academy we mark full 40-minute mock drives using real DL25 criteria around
                      Bayton Road so there are no surprises on test morning.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[13px] font-bold text-[#FAE392]">
                  <Eye className="w-4 h-4" aria-hidden="true" /> Practiced Every 14 Days
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

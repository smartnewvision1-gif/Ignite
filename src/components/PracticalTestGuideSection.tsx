import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  HelpCircle,
  MessageSquareQuote,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  EXAMINER_WORDINGS,
  PRACTICAL_MANOEUVRES,
  PRACTICAL_TEST_KEY_FACTS,
  PRACTICAL_TEST_STAGES,
  SHOW_ME_TELL_ME_QUESTIONS,
} from '../data/practicalTestData';

type WalkthroughTab = 'timeline' | 'manoeuvres' | 'wordings';
type SafetyFilter = 'all' | 'Tell Me' | 'Show Me';

export function PracticalTestGuideSection() {
  const [walkthroughTab, setWalkthroughTab] = useState<WalkthroughTab>('timeline');
  const [selectedStageIdx, setSelectedStageIdx] = useState<number>(0);

  // Show Me / Tell Me interactive state
  const [safetyFilter, setSafetyFilter] = useState<SafetyFilter>('all');
  const [query, setQuery] = useState('');
  const [quizMode, setQuizMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});

  const activeStage = PRACTICAL_TEST_STAGES[selectedStageIdx] ?? PRACTICAL_TEST_STAGES[0];

  const tellMeCount = useMemo(
    () => SHOW_ME_TELL_ME_QUESTIONS.filter((q) => q.type === 'Tell Me').length,
    []
  );
  const showMeCount = useMemo(
    () => SHOW_ME_TELL_ME_QUESTIONS.filter((q) => q.type === 'Show Me').length,
    []
  );

  const visibleSafetyQuestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHOW_ME_TELL_ME_QUESTIONS.filter((item) => {
      if (safetyFilter !== 'all' && item.type !== safetyFilter) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [safetyFilter, query]);

  const masteredCount = useMemo(
    () => SHOW_ME_TELL_ME_QUESTIONS.filter((item) => Boolean(masteredIds[item.id])).length,
    [masteredIds]
  );

  function toggleReveal(id: string) {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleMastered(id: string) {
    setMasteredIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function resetTrainer() {
    setRevealedIds({});
    setMasteredIds({});
    setQuery('');
    setSafetyFilter('all');
  }

  return (
    <section
      id="practical-test-guide"
      className="py-20 md:py-26 border-t border-slate-200 bg-[#F6F7FB]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Section Header + Key Test Numbers */}
        <div className="space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-2.5">
              <p className="eyebrow-luxury text-[#1B43B8]">
                UK DVSA Category B Practical Driving Test · Step-by-Step Learner Guide
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
                How the Practical Driving Test Works &amp; Show Me, Tell Me Questions.
              </h2>
              <p className="text-base text-slate-600 leading-[1.5] pt-1">
                Know every stage before you reach Bayton Road Test Centre: how long the drive lasts,
                what the examiner asks, exact verbatim examiner wordings, all 4 possible reversing
                manoeuvres, the 1-in-3 Emergency Stop, and all 21 official DVSA safety checks.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="#show-me-tell-me"
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-bold text-[#061133] bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                Jump to 21 Show Me / Tell Me Q&amp;As
              </a>
              <a
                href="#examiner-sheet"
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-bold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-xl transition-colors whitespace-nowrap"
              >
                View Form DL25 Marking Sheet
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* 5 At-a-Glance Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {PRACTICAL_TEST_KEY_FACTS.map((fact, idx) => (
              <div
                key={fact.label}
                className="gold-rule-top bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-2 shadow-xs leading-[1.5]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-mono font-semibold uppercase tracking-[0.05em] text-slate-600">
                    {fact.label}
                  </span>
                  <span className="font-mono text-[13px] font-bold text-[#AD7508]">
                    0{idx + 1}
                  </span>
                </div>
                <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#061133]">
                  {fact.value}
                </p>
                <p className="text-sm text-slate-600 leading-[1.5]">{fact.note}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Interactive Practical Test Walkthrough Deck */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-6 py-4 bg-gradient-to-r from-[#061133] via-[#0F276F] to-[#081745] text-white border-b border-[#F2C144]/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[13px] uppercase tracking-[0.05em] text-[#FAE392]">
                Inside the ~40 Minute Assessment
              </p>
              <h3 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
                Practical Test Structure, Manoeuvres, Emergency Stop &amp; Examiner Wordings
              </h3>
            </div>
            <div
              role="tablist"
              aria-label="Practical driving test guide views"
              className="inline-flex flex-wrap gap-1.5 p-1 bg-white/10 border border-white/15 rounded-xl self-start md:self-auto"
            >
              {(
                [
                  { id: 'timeline', label: 'Test Timeline (6 Stages)' },
                  { id: 'manoeuvres', label: 'Manoeuvres (1 of 4) & E-Stop' },
                  { id: 'wordings', label: 'Exact Examiner Wordings' },
                ] as const
              ).map((tab) => {
                const active = walkthroughTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setWalkthroughTab(tab.id)}
                    className={`min-h-[44px] px-3.5 py-2 text-base font-bold rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F2C144] text-[#050D26]'
                        : 'text-slate-200 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {walkthroughTab === 'timeline' && (
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Stage Stepper */}
              <div className="lg:col-span-5 divide-y divide-slate-200 border-b lg:border-b-0 lg:border-r border-slate-200 bg-[#F9FAFD]">
                {PRACTICAL_TEST_STAGES.map((stage, idx) => {
                  const selected = idx === selectedStageIdx;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => setSelectedStageIdx(idx)}
                      className={`min-h-[44px] w-full text-left p-4 sm:p-5 flex items-start justify-between gap-3 transition-colors leading-[1.5] ${
                        selected
                          ? 'bg-white ring-1 ring-inset ring-[#1B43B8]/30'
                          : 'hover:bg-white/70'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`font-mono text-[13px] font-extrabold px-2.5 py-1 rounded-md shrink-0 tabular-nums ${
                            selected
                              ? 'bg-[#1B43B8] text-white'
                              : 'bg-slate-200/80 text-slate-700'
                          }`}
                        >
                          {stage.stepNumber}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-base font-bold ${
                              selected ? 'text-[#061133]' : 'text-slate-800'
                            }`}
                          >
                            {stage.title}
                          </p>
                          <p className="text-[13px] font-mono text-[#AD7508] mt-0.5 tabular-nums">
                            {stage.durationLabel}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        className={`w-4 h-4 shrink-0 mt-1 transition-transform ${
                          selected ? 'text-[#1B43B8] translate-x-0.5' : 'text-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {/* Active Stage Inspector */}
              <div className="lg:col-span-7 p-6 sm:p-8 space-y-6 flex flex-col justify-between leading-[1.5]">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                    <div>
                      <p className="font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#1B43B8]">
                        Stage {activeStage.stepNumber} · {activeStage.durationLabel}
                      </p>
                      <h4 className="text-xl sm:text-2xl font-extrabold text-[#061133] mt-1">
                        {activeStage.title}
                      </h4>
                    </div>
                  </div>

                  <p className="text-base text-slate-700 leading-[1.5]">
                    {activeStage.summary}
                  </p>

                  <div className="space-y-2.5">
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-slate-600">
                      What you actually do in this stage
                    </p>
                    <ul className="space-y-2.5">
                      {activeStage.whatYouDo.map((point) => (
                        <li key={point} className="flex items-start gap-2.5 text-base text-slate-700">
                          <CheckCircle2
                            className="w-4 h-4 text-[#1B43B8] shrink-0 mt-1"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl bg-[#061133] text-white p-5 space-y-2 border border-[#F2C144]/35">
                    <p className="inline-flex items-center gap-1.5 text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#FAE392]">
                      <MessageSquareQuote className="w-4 h-4" aria-hidden="true" />
                      Typical Exact Examiner Wording
                    </p>
                    <p className="text-base text-slate-200 italic leading-[1.5]">
                      {activeStage.examinerWording}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200/80 text-base text-amber-950 flex items-start gap-2.5">
                  <ShieldCheck
                    className="w-5 h-5 text-[#AD7508] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-bold">Ignite Instructor Tip: </span>
                    {activeStage.passTip}
                  </div>
                </div>
              </div>
            </div>
          )}

          {walkthroughTab === 'manoeuvres' && (
            <div className="p-6 sm:p-8 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h4 className="text-xl font-extrabold text-[#061133]">
                    The 4 Reversing Manoeuvres (You Perform 1 on Your Test)
                  </h4>
                  <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                    Your DVSA examiner chooses <strong>one</strong> of the four manoeuvres below,
                    plus an optional <strong>Emergency Stop (asked on ~1 in 3 tests)</strong>.
                  </p>
                </div>
                <span className="font-mono text-[13px] font-bold text-[#1B43B8] bg-[#EEF2FC] px-3 py-1.5 rounded-lg border border-[#1B43B8]/20 shrink-0">
                  Slow speed + 360° blind spots = Pass
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {PRACTICAL_MANOEUVRES.map((m) => (
                  <article
                    key={m.id}
                    className="gold-rule-top bg-[#F8F9FD] border border-slate-200 rounded-2xl p-6 space-y-4 flex flex-col justify-between leading-[1.5]"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[13px] font-bold text-[#1B43B8]">
                          Option {m.number} of 4
                        </span>
                        <span className="text-[13px] font-medium text-slate-600">
                          {m.frequencyNote}
                        </span>
                      </div>
                      <h5 className="text-lg font-extrabold text-[#061133]">{m.title}</h5>
                      <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 italic leading-[1.5]">
                        <span className="not-italic font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#AD7508] block mb-1">
                          Examiner Says:
                        </span>
                        {m.examinerWording}
                      </div>
                      <ul className="space-y-2 text-base text-slate-700">
                        {m.whatExaminerChecks.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Compass
                              className="w-4 h-4 text-[#1B43B8] shrink-0 mt-1"
                              aria-hidden="true"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-sm font-medium text-[#061133] bg-amber-50 border border-amber-200/80 rounded-lg p-3 leading-[1.5]">
                      <strong className="text-[#AD7508]">Key Tip: </strong>
                      {m.keyTip}
                    </p>
                  </article>
                ))}
              </div>

              {/* Dedicated 1-in-3 Emergency Stop Briefing */}
              <div className="bg-[#061133] text-white rounded-2xl p-6 sm:p-7 border border-[#F2C144]/40 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center leading-[1.5]">
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center gap-2 text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#FAE392]">
                    <AlertTriangle className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                    Emergency Stop · Asked in Roughly 1 Out of 3 Driving Tests
                  </div>
                  <h4 className="text-xl sm:text-2xl font-extrabold">
                    How the Controlled Emergency Stop Works
                  </h4>
                  <p className="text-base text-slate-200 leading-[1.5]">
                    Examiners pull you up first and brief you calmly before setting off — it is
                    never a surprise attack. Once moving along a straight safe stretch, they check
                    all mirrors for you, raise their left/right hand clearly, and call{' '}
                    <strong className="text-white">“STOP!”</strong>.
                  </p>
                  <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 text-sm text-slate-200 italic leading-[1.5]">
                    “Shortly I shall ask you to carry out an emergency stop. When I give this signal —
                    [raises hand] — and say ‘Stop’, I want you to stop as quickly and safely as
                    possible. Before I give the signal I will make sure it is safe to do so.”
                  </div>
                </div>
                <div className="lg:col-span-5 bg-white/5 border border-white/12 rounded-xl p-5 space-y-2.5 text-base">
                  <p className="font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#FAE392]">
                    Exact Winning Routine
                  </p>
                  <ul className="space-y-2 text-slate-200">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#F2C144] shrink-0 mt-1" aria-hidden="true" />
                      <span>
                        Keep both hands firmly on the wheel and hit the footbrake decisively (do{' '}
                        <strong>not</strong> waste time checking mirrors before braking).
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#F2C144] shrink-0 mt-1" aria-hidden="true" />
                      <span>
                        In a manual car, press the clutch all the way down just before halting so the
                        engine doesn’t stall.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#F2C144] shrink-0 mt-1" aria-hidden="true" />
                      <span>
                        Apply handbrake, select 1st gear, and perform a full{' '}
                        <strong>360-degree blind-spot check (left shoulder + right shoulder)</strong>{' '}
                        before driving on!
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {walkthroughTab === 'wordings' && (
            <div className="p-6 sm:p-8 space-y-6">
              <div className="pb-4 border-b border-slate-200">
                <h4 className="text-xl font-extrabold text-[#061133]">
                  Exact DVSA Examiner Wordings &amp; What They Mean
                </h4>
                <p className="text-base text-slate-600 mt-1 leading-[1.5]">
                  DVSA examiners follow standardised neutral wording on every Coventry test so
                  instructions stay fair and clear. Learning these phrases beforehand removes nerves.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {EXAMINER_WORDINGS.map((phrase) => (
                  <div
                    key={phrase.id}
                    className="bg-[#F8F9FD] border border-slate-200 rounded-2xl p-5 space-y-3 leading-[1.5]"
                  >
                    <p className="font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#1B43B8]">
                      {phrase.situation}
                    </p>
                    <blockquote className="p-3.5 rounded-xl bg-white border border-slate-200 text-base font-medium text-[#061133] italic leading-[1.5]">
                      {phrase.examinerSays}
                    </blockquote>
                    <p className="text-base text-slate-600 leading-[1.5]">
                      <strong className="text-slate-900">What to do: </strong>
                      {phrase.whatItMeans}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Official DVSA Show Me, Tell Me Interactive Trainer (#show-me-tell-me) */}
        <div
          id="show-me-tell-me"
          className="gold-rule-top bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
        >
          <div className="p-6 sm:p-8 border-b border-slate-200 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="max-w-2xl space-y-2">
                <p className="eyebrow-luxury text-[#1B43B8]">
                  Official DVSA Vehicle Safety Checks · {SHOW_ME_TELL_ME_QUESTIONS.length} Questions
                </p>
                <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#061133]">
                  &ldquo;Show Me, Tell Me&rdquo; Interactive Questions &amp; Answers.
                </h3>
                <p className="text-base text-slate-600 leading-[1.5]">
                  On your test, you get asked <strong>1 &ldquo;Tell Me&rdquo; question</strong>{' '}
                  (from the {tellMeCount} below) before setting off, and{' '}
                  <strong>1 &ldquo;Show Me&rdquo; question</strong> (from the {showMeCount} below)
                  while driving. Getting one wrong is only 1 Driving Fault — unless you lose control
                  of the car while operating a switch!
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="min-h-[44px] inline-flex items-center px-3.5 py-2 rounded-xl bg-[#F6F7FB] border border-slate-200 text-[13px] font-mono font-bold tabular-nums text-[#061133]">
                  Revised: {masteredCount} / {SHOW_ME_TELL_ME_QUESTIONS.length}
                </div>
                <button
                  type="button"
                  onClick={() => setQuizMode((v) => !v)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-bold rounded-xl border transition-colors whitespace-nowrap ${
                    quizMode
                      ? 'bg-[#061133] text-[#FAE392] border-[#F2C144]/50'
                      : 'bg-[#1B43B8] text-white border-[#1B43B8]'
                  }`}
                >
                  {quizMode ? (
                    <>
                      <Eye className="w-4 h-4" aria-hidden="true" />
                      Self-Test Quiz Mode: ON
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                      Switch to Self-Test Mode
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={resetTrainer}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>

            {/* Filter Tabs + Live Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label="Filter Show Me Tell Me questions"
                className="inline-flex flex-wrap gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl self-start"
              >
                {(
                  [
                    {
                      id: 'all',
                      label: `All Questions (${SHOW_ME_TELL_ME_QUESTIONS.length})`,
                    },
                    {
                      id: 'Tell Me',
                      label: `Tell Me (${tellMeCount} · Before Driving)`,
                    },
                    {
                      id: 'Show Me',
                      label: `Show Me (${showMeCount} · While Driving)`,
                    },
                  ] as const
                ).map((tab) => {
                  const active = safetyFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSafetyFilter(tab.id)}
                      className={`min-h-[44px] px-4 py-2 text-base font-bold rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1B43B8] text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-80">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search e.g. brakes, tyre, oil, demister, horn..."
                  aria-label="Search Show Me Tell Me questions"
                  className="w-full min-h-[44px] pl-9 pr-3.5 py-2 text-base bg-[#F8F9FD] border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-[#1B43B8]"
                />
              </div>
            </div>
          </div>

          {/* Question Cards Grid */}
          <div className="p-6 sm:p-8 bg-[#F8F9FD]">
            {visibleSafetyQuestions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-base text-slate-600">
                No Show Me or Tell Me questions matched &ldquo;{query}&rdquo;. Clear the search box
                to see all {SHOW_ME_TELL_ME_QUESTIONS.length} questions.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {visibleSafetyQuestions.map((item) => {
                  const showAnswer = !quizMode || Boolean(revealedIds[item.id]);
                  const isMastered = Boolean(masteredIds[item.id]);
                  return (
                    <article
                      key={item.id}
                      className={`bg-white border rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors leading-[1.5] ${
                        isMastered
                          ? 'border-emerald-300 ring-1 ring-emerald-200/70'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[13px]">
                          <div className="flex items-center gap-2 font-mono font-bold">
                            <span
                              className={
                                item.type === 'Show Me' ? 'text-[#AD7508]' : 'text-[#1B43B8]'
                              }
                            >
                              {item.code}
                            </span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-700">{item.type}</span>
                            <span className="text-slate-400" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-sans font-medium text-slate-600">
                              {item.category}
                            </span>
                          </div>
                          {item.type === 'Show Me' ? (
                            <Car className="w-4 h-4 text-[#AD7508] shrink-0" aria-hidden="true" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#1B43B8] shrink-0" aria-hidden="true" />
                          )}
                        </div>

                        <h4 className="text-base font-bold text-[#061133] leading-[1.5]">
                          {item.question}
                        </h4>

                        {showAnswer ? (
                          <div className="space-y-2.5 pt-1">
                            <div className="p-3.5 rounded-xl bg-[#F6F8FD] border border-slate-200/80 text-base text-slate-800 leading-[1.5]">
                              <span className="font-bold text-[#061133]">Official Answer: </span>
                              {item.answer}
                            </div>
                            <p className="text-sm text-[#AD7508] font-medium leading-[1.5]">
                              <strong>Coventry Tip:</strong> {item.instructorTip}
                            </p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleReveal(item.id)}
                            className="min-h-[44px] w-full py-2.5 px-4 text-base font-bold text-[#1B43B8] bg-[#EEF2FC] hover:bg-[#dfe7fa] border border-[#1B43B8]/25 rounded-xl transition-colors"
                          >
                            Reveal Official Answer &amp; Tip
                          </button>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                        <span className="text-[13px] font-medium text-slate-600">
                          {item.type === 'Tell Me'
                            ? 'Asked before moving off'
                            : 'Asked on the move while driving'}
                        </span>
                        <div className="flex items-center gap-2">
                          {quizMode && showAnswer && (
                            <button
                              type="button"
                              onClick={() => toggleReveal(item.id)}
                              className="min-h-[44px] px-3 text-base font-semibold text-slate-600 hover:text-slate-900"
                            >
                              Hide
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleMastered(item.id)}
                            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-bold rounded-lg border transition-colors ${
                              isMastered
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-[#1B43B8] hover:text-[#1B43B8]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            {isMastered ? 'Confident' : 'Mark Practised'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

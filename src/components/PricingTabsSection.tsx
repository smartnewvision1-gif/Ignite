import { useState } from 'react';
import { ArrowRight, Check, Info } from 'lucide-react';
import type { LessonPackage, SiteSettings, TransmissionType } from '../types';
import {
  INTENSIVE_PACKAGES,
  MANUAL_LESSON_PACKAGES,
  getPackagePrice,
} from '../data/seedData';

export type PricingTabKey = 'manual' | 'intensive';

interface PricingTabsSectionProps {
  settings: SiteSettings;
  defaultTab?: PricingTabKey;
  compact?: boolean;
  onSelectPackage: (pkg: LessonPackage, transmission: TransmissionType) => void;
}

function formatWholeOrPence(amount: number): string {
  return Number.isInteger(amount)
    ? `£${amount.toLocaleString('en-GB')}`
    : `£${amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPerHour(price: number, hours: number): string {
  const rate = price / hours;
  return Number.isInteger(rate) ? `£${rate}/hr` : `£${rate.toFixed(2)}/hr`;
}

export function PricingTabsSection({
  settings,
  defaultTab = 'manual',
  compact = false,
  onSelectPackage,
}: PricingTabsSectionProps) {
  const [activeTab, setActiveTab] = useState<PricingTabKey>(defaultTab);
  const showIntensive = settings.intensiveCoursesEnabled !== false;
  const effectiveTab: PricingTabKey = showIntensive ? activeTab : 'manual';

  return (
    <div className="space-y-6">
      {/* Clean Sky-Blue Tabs: Manual Lessons & Intensive Courses */}
      <div
        role="tablist"
        aria-label="Lesson pricing categories"
        className="inline-flex flex-wrap gap-2 p-1.5 bg-sky-50 border border-sky-200 rounded-xl w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={effectiveTab === 'manual'}
          onClick={() => setActiveTab('manual')}
          className={`flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 text-sm sm:text-base font-bold rounded-lg transition-colors whitespace-nowrap ${
            effectiveTab === 'manual'
              ? 'bg-[#1B43B8] text-white shadow-xs'
              : 'text-[#0A1B4D] hover:bg-sky-100'
          }`}
        >
          Manual Lessons
        </button>
        {showIntensive && (
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'intensive'}
            onClick={() => setActiveTab('intensive')}
            className={`flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 text-sm sm:text-base font-bold rounded-lg transition-colors whitespace-nowrap ${
              effectiveTab === 'intensive'
                ? 'bg-[#1B43B8] text-white shadow-xs'
                : 'text-[#0A1B4D] hover:bg-sky-100'
            }`}
          >
            Intensive Courses
          </button>
        )}
      </div>

      {/* Tab 1: Manual Driving Lessons */}
      {effectiveTab === 'manual' && (
        <div role="tabpanel" aria-label="Manual Driving Lessons" className="space-y-4">
          <div
            className={`grid grid-cols-1 gap-4 ${
              compact ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {MANUAL_LESSON_PACKAGES.map((pkg) => {
              const price = getPackagePrice(pkg, settings);
              const perHr = formatPerHour(price, pkg.hours);
              const isPopular = pkg.id === 'block10';
              const isRecommended = pkg.id === 'single2';
              const headingLabel =
                pkg.hours === 1 ? '1 Hour Lesson' : `${pkg.hours} Hours`;

              return (
                <article
                  key={pkg.id}
                  className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors min-w-0 ${
                    isPopular || isRecommended
                      ? 'bg-sky-50/75 border-sky-300 shadow-sm'
                      : 'bg-white border-sky-200/80'
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                          Manual · {pkg.hours} {pkg.hours === 1 ? 'Hour' : 'Hours'}
                        </p>
                        <h3 className="text-lg font-bold text-[#061133] leading-snug mt-0.5">
                          {headingLabel}
                        </h3>
                      </div>
                      {(isRecommended || isPopular) && (
                        <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#1B43B8] text-white whitespace-nowrap">
                          {isPopular ? 'Most Popular' : 'Recommended'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-sky-200/70">
                      <span className="text-3xl font-extrabold font-mono tabular-nums text-[#061133]">
                        {formatWholeOrPence(price)}
                      </span>
                      <span className="text-sm font-mono font-semibold text-[#1B43B8] tabular-nums whitespace-nowrap">
                        ({perHr})
                      </span>
                    </div>

                    {!compact && (
                      <ul className="space-y-1.5 text-sm text-slate-700 leading-[1.45]">
                        {pkg.highlights.slice(0, 2).map((line) => (
                          <li key={line} className="flex items-start gap-2">
                            <Check className="w-4 h-4 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2 mt-auto">
                    <button
                      type="button"
                      onClick={() => onSelectPackage(pkg, 'Manual')}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm sm:text-base font-bold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-xl transition-colors"
                    >
                      <span>
                        Book {pkg.hours} {pkg.hours === 1 ? 'Hour' : 'Hours'} ({formatWholeOrPence(price)})
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                    <p className="text-[12px] text-slate-600 text-center leading-snug">
                      Full payment upfront · Bank Transfer accepted
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="text-sm text-slate-700 bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 leading-[1.5]">
            <strong className="text-[#061133]">Payment:</strong> Full payment upfront via Manual Bank Transfer
            or card. Pick-up covers Coventry CV1–CV6 only. Free cancellation with 24+ hours&rsquo; notice.
          </p>
        </div>
      )}

      {/* Tab 2: Intensive Driving Courses (Manual - 1-to-1) */}
      {effectiveTab === 'intensive' && showIntensive && (
        <div role="tabpanel" aria-label="Intensive Driving Courses" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {INTENSIVE_PACKAGES.map((pkg) => {
              const price = getPackagePrice(pkg, settings);
              const perHr = formatPerHour(price, pkg.hours);
              const isMostBooked = pkg.id === 'intensive20';

              return (
                <article
                  key={pkg.id}
                  className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors min-w-0 ${
                    isMostBooked
                      ? 'bg-sky-50/75 border-sky-300 shadow-sm'
                      : 'bg-white border-sky-200/80'
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                          Manual · 1-to-1 Intensive
                        </p>
                        <h3 className="text-lg font-bold text-[#061133] leading-snug mt-0.5">
                          {pkg.hours} Hours Intensive
                        </h3>
                      </div>
                      {isMostBooked && (
                        <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#1B43B8] text-white whitespace-nowrap">
                          Most Booked
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-sky-200/70">
                      <span className="text-3xl font-extrabold font-mono tabular-nums text-[#061133]">
                        {formatWholeOrPence(price)}
                      </span>
                      <span className="text-sm font-mono font-semibold text-[#1B43B8] tabular-nums whitespace-nowrap">
                        ({perHr})
                      </span>
                    </div>

                    {!compact && (
                      <p className="text-sm text-slate-600 leading-[1.45]">{pkg.audience}</p>
                    )}

                    <ul className="space-y-1.5 text-sm text-slate-700 leading-[1.45]">
                      {pkg.highlights.slice(0, 3).map((line) => (
                        <li key={line} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2 mt-auto">
                    <button
                      type="button"
                      onClick={() => onSelectPackage(pkg, 'Intensive')}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm sm:text-base font-bold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-xl transition-colors"
                    >
                      <span>
                        Book {pkg.hours} Hours ({formatWholeOrPence(price)})
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                    <p className="text-[12px] text-slate-600 text-center leading-snug">
                      Practical test fee is not included.
                    </p>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex items-start gap-2.5 text-sm text-sky-950 bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 leading-[1.5]">
            <Info className="w-4 h-4 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              <strong>Practical test fee is not included.</strong> All intensive courses are delivered
              1-to-1 in a manual dual-control car starting in Coventry (CV1–CV6 pick-up only).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

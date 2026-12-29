import { useMemo, useState } from 'react';
import { Calendar, CalendarOff, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { Instructor, LessonSlot, Student } from '../types';

export type DiaryCalendarViewMode = 'day' | 'week' | 'month';

interface DiaryCalendarGridProps {
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  selectedDate: string;
  selectedInstructorId: string;
  activeLessonId: string;
  onSelectDate: (date: string) => void;
  onSelectInstructor: (instructorId: string) => void;
  onSelectLesson: (lesson: LessonSlot) => void;
  onBlockCalendar: (date: string, instructorId: string) => void;
  onCreateAtSlot: (date: string, time: string, instructorId: string) => void;
  hideInstructorSwitcher?: boolean;
  hideBlockButton?: boolean;
  useDiaryStatusColors?: boolean;
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DEFAULT_START_HOUR = 7;
const DEFAULT_END_HOUR = 19; // exclusive end label rendered at bottom = 7pm

export function getTodayLondonIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    const fallback = getTodayLondonIso().split('-').map(Number);
    return { y: fallback[0], m: fallback[1], d: fallback[2] };
  }
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function toIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, delta: number): string {
  const { y, m, d } = parseIsoParts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIsoDate(dt);
}

export function addMonthsIso(iso: string, delta: number): string {
  const { y, m, d } = parseIsoParts(iso);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const maxDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, maxDay));
  return toIsoDate(target);
}

export function getWeekStartMonday(iso: string): string {
  const { y, m, d } = parseIsoParts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = jsDay === 0 ? -6 : 1 - jsDay;
  dt.setUTCDate(dt.getUTCDate() + offsetFromMonday);
  return toIsoDate(dt);
}

function getWeekdayIndexMon(iso: string): number {
  const { y, m, d } = parseIsoParts(iso);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return '12am';
  if (hour < 12) return `${hour}am`;
  if (hour === 12) return '12pm';
  return `${hour - 12}pm`;
}

function parseTimeMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h)) return 9 * 60;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
}

function formatMinutesCompact(totalMins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMins)));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function formatTimeRange(startTime: string, durationHours: number): string {
  const startMins = parseTimeMinutes(startTime);
  const endMins = startMins + Math.round((Number(durationHours) || 1) * 60);
  return `${formatMinutesCompact(startMins)} – ${formatMinutesCompact(endMins)}`;
}

function formatColumnDateHeader(iso: string): string {
  const { m, d } = parseIsoParts(iso);
  const wd = WEEKDAY_SHORT[getWeekdayIndexMon(iso)];
  return `${wd} ${d}/${m}`;
}

function formatRangeHeading(selectedDate: string, viewMode: DiaryCalendarViewMode): string {
  if (viewMode === 'day') {
    const { y, m, d } = parseIsoParts(selectedDate);
    const wd = WEEKDAY_SHORT[getWeekdayIndexMon(selectedDate)];
    return `${wd} ${d} ${MONTH_SHORT[m - 1]} ${y}`;
  }
  if (viewMode === 'month') {
    const { y, m } = parseIsoParts(selectedDate);
    return `${MONTH_LONG[m - 1]} ${y}`;
  }
  const monday = getWeekStartMonday(selectedDate);
  const sunday = addDaysIso(monday, 6);
  const a = parseIsoParts(monday);
  const b = parseIsoParts(sunday);
  return `${MONTH_SHORT[a.m - 1]} ${a.d} ${a.y} — ${MONTH_SHORT[b.m - 1]} ${b.d} ${b.y}`;
}

function formatShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function getMonthGridDays(selectedDate: string): { iso: string; inCurrentMonth: boolean }[] {
  const { y, m } = parseIsoParts(selectedDate);
  const firstOfMonth = toIsoDate(new Date(Date.UTC(y, m - 1, 1)));
  const gridStart = getWeekStartMonday(firstOfMonth);
  const lastOfMonth = new Date(Date.UTC(y, m, 0));
  const lastIso = toIsoDate(lastOfMonth);
  const lastWeekday = getWeekdayIndexMon(lastIso);
  const trailing = lastWeekday === 6 ? 0 : 6 - lastWeekday;
  const gridEnd = addDaysIso(lastIso, trailing);

  const cells: { iso: string; inCurrentMonth: boolean }[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd && cells.length < 42) {
    const parts = parseIsoParts(cursor);
    cells.push({
      iso: cursor,
      inCurrentMonth: parts.m === m && parts.y === y,
    });
    cursor = addDaysIso(cursor, 1);
  }
  return cells;
}

interface PositionedEvent {
  lesson: LessonSlot;
  startMins: number;
  endMins: number;
  col: number;
  totalCols: number;
}

/** Groups overlapping lessons into connected clusters and assigns side-by-side columns. */
function layoutOverlappingLessons(dayLessons: LessonSlot[]): PositionedEvent[] {
  if (dayLessons.length === 0) return [];
  const items = dayLessons
    .map((lesson) => {
      const startMins = parseTimeMinutes(lesson.time);
      const durationMins = Math.max(30, Math.round((Number(lesson.durationHours) || 1) * 60));
      return { lesson, startMins, endMins: startMins + durationMins };
    })
    .sort((a, b) => (a.startMins !== b.startMins ? a.startMins - b.startMins : b.endMins - a.endMins));

  const clusters: (typeof items)[] = [];
  let currentCluster: typeof items = [];
  let clusterEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMins < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMins);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMins;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedEvent[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: { item: (typeof items)[number]; col: number }[] = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMins);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMins);
      } else {
        colEnds[col] = item.endMins;
      }
      assigned.push({ item, col });
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const { item, col } of assigned) {
      positioned.push({
        lesson: item.lesson,
        startMins: item.startMins,
        endMins: item.endMins,
        col,
        totalCols,
      });
    }
  }
  return positioned;
}

function getLessonBlockClasses(
  lesson: LessonSlot,
  isSelected: boolean,
  useDiaryStatusColors?: boolean
): string {
  const isBreakOrBlock = lesson.entryType === 'block' || lesson.entryType === 'break';
  const ring = isSelected ? ' ring-2 ring-sky-700 ring-offset-1 z-20' : ' z-10';
  if (lesson.status === 'Cancelled') {
    return `bg-rose-50/90 border border-dashed border-rose-300 text-rose-900/75 line-through hover:bg-rose-100/90${ring}`;
  }
  if (isBreakOrBlock) {
    return `bg-amber-100 border border-amber-400 border-l-4 border-l-amber-600 text-amber-950 hover:bg-amber-200/90${ring}`;
  }
  if (useDiaryStatusColors) {
    if (lesson.status === 'Completed') {
      return `bg-emerald-100 border border-emerald-500 border-l-4 border-l-emerald-700 text-emerald-950 hover:bg-emerald-200/90${ring}`;
    }
    if (lesson.focusTopic === '__NO_SHOW__') {
      return `bg-amber-100 border border-amber-400 border-l-4 border-l-amber-600 text-amber-950 hover:bg-amber-200/90${ring}`;
    }
    return `bg-sky-100 border border-sky-400 border-l-4 border-l-sky-600 text-sky-950 hover:bg-sky-200/90${ring}`;
  }
  if (lesson.status === 'En Route') {
    return `bg-sky-100 border border-sky-400 border-l-4 border-l-sky-600 text-sky-950 hover:bg-sky-200/90${ring}`;
  }
  if (lesson.status === 'Completed') {
    return `bg-teal-100 border border-teal-400 border-l-4 border-l-teal-700 text-teal-950 hover:bg-teal-200/80${ring}`;
  }
  return `bg-emerald-100 border border-emerald-500 border-l-4 border-l-emerald-700 text-emerald-950 hover:bg-emerald-200/90${ring}`;
}

export function DiaryCalendarGrid({
  instructors,
  students,
  lessons,
  selectedDate,
  selectedInstructorId,
  activeLessonId,
  onSelectDate,
  onSelectInstructor,
  onSelectLesson,
  onBlockCalendar,
  onCreateAtSlot,
  hideInstructorSwitcher = false,
  hideBlockButton = false,
  useDiaryStatusColors = false,
}: DiaryCalendarGridProps) {
  const [viewMode, setViewMode] = useState<DiaryCalendarViewMode>('week');
  const todayIso = useMemo(() => getTodayLondonIso(), []);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const instructorMap = useMemo(() => new Map(instructors.map((i) => [i.id, i])), [instructors]);

  const filteredLessons = useMemo(
    () =>
      lessons.filter((l) =>
        selectedInstructorId === 'all' ? true : l.instructorId === selectedInstructorId
      ),
    [lessons, selectedInstructorId]
  );

  const selectedInstructor =
    selectedInstructorId === 'all' ? undefined : instructorMap.get(selectedInstructorId);
  const diaryTitle = selectedInstructor
    ? `${selectedInstructor.name}'s Diary`
    : "All Instructors' Diary";

  const weekDays = useMemo(() => {
    const start = getWeekStartMonday(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
  }, [selectedDate]);

  const activeDays = viewMode === 'day' ? [selectedDate] : weekDays;

  const { startHour, endHour } = useMemo(() => {
    let minH = DEFAULT_START_HOUR;
    let maxH = DEFAULT_END_HOUR;
    const daySet = new Set(activeDays);
    for (const lesson of filteredLessons) {
      if (!daySet.has(lesson.date)) continue;
      if ((lesson.entryType === 'block' || lesson.entryType === 'break') && lesson.durationHours >= 6) {
        continue;
      }
      const startMins = parseTimeMinutes(lesson.time);
      const endMins = startMins + Math.round((Number(lesson.durationHours) || 1) * 60);
      minH = Math.min(minH, Math.floor(startMins / 60));
      maxH = Math.max(maxH, Math.ceil(endMins / 60));
    }
    return { startHour: Math.max(0, minH), endHour: Math.min(24, Math.max(minH + 4, maxH)) };
  }, [activeDays, filteredLessons]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const lessonsByDate = useMemo(() => {
    const map = new Map<string, LessonSlot[]>();
    for (const l of filteredLessons) {
      const list = map.get(l.date) || [];
      list.push(l);
      map.set(l.date, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => a.time.localeCompare(b.time));
      map.set(k, list);
    }
    return map;
  }, [filteredLessons]);

  const monthCells = useMemo(
    () => (viewMode === 'month' ? getMonthGridDays(selectedDate) : []),
    [viewMode, selectedDate]
  );

  function handleStep(direction: -1 | 1) {
    if (viewMode === 'day') onSelectDate(addDaysIso(selectedDate, direction));
    else if (viewMode === 'week') onSelectDate(addDaysIso(selectedDate, direction * 7));
    else onSelectDate(addMonthsIso(selectedDate, direction));
  }

  const pxPerHour = viewMode === 'day' ? 68 : 56;
  const gridHeightPx = hours.length * pxPerHour;
  const windowStartMins = startHour * 60;
  const targetInstructorForCreate =
    selectedInstructorId === 'all' ? instructors[0]?.id || 'inst-1' : selectedInstructorId;

  function renderLessonLabel(lesson: LessonSlot): string {
    if (lesson.entryType === 'break') return 'Instructor Break';
    if (lesson.entryType === 'block') return 'Blocked Unavailable';
    return studentMap.get(lesson.studentId)?.name || 'Learner';
  }

  return (
    <section
      aria-label="Instructor calendar diary"
      className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Top Row: Instructor Switcher + Title + Block Calendar */}
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 space-y-3 bg-slate-50/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {!hideInstructorSwitcher && (
              <select
                aria-label="Switch instructor diary"
                value={selectedInstructorId}
                onChange={(e) => onSelectInstructor(e.target.value)}
                className="min-w-[210px] px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              >
                <option value="all">All instructors ({lessons.length} slots)</option>
                {instructors.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}{inst.vehicleReg ? ` (${inst.vehicleReg})` : ''}
                  </option>
                ))}
              </select>
            )}
            <div className="flex items-center gap-2 text-[#0A1B4D]">
              <Calendar className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
              <span className="text-sm sm:text-base font-bold">{diaryTitle}</span>
            </div>
          </div>

          {!hideBlockButton && (
            <button
              type="button"
              onClick={() => onBlockCalendar(selectedDate, targetInstructorForCreate)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
            >
              <CalendarOff className="w-4 h-4" aria-hidden="true" />
              Block Calendar
            </button>
          )}
        </div>

        {/* Navigation Row: Date Range Heading + < > + Today + Day/Week/Month */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatRangeHeading(selectedDate, viewMode)}
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                aria-label={`Previous ${viewMode}`}
                onClick={() => handleStep(-1)}
                className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 border-r border-slate-200 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Next ${viewMode}`}
                onClick={() => handleStep(1)}
                className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectDate(todayIso)}
              className="px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
            >
              today
            </button>

            <div
              role="group"
              aria-label="Calendar view mode"
              className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden"
            >
              {(['day', 'week', 'month'] as const).map((mode, idx) => {
                const active = viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(mode)}
                    className={`px-3 py-1.5 text-xs sm:text-sm font-semibold capitalize transition-colors ${
                      idx > 0 ? 'border-l border-slate-200' : ''
                    } ${
                      active
                        ? 'bg-[#0A1B4D] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Status Colour Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 pt-0.5">
          {useDiaryStatusColors ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 border border-sky-600" aria-hidden="true" />
                Booked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 border border-emerald-700" aria-hidden="true" />
                Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-300 border border-amber-600" aria-hidden="true" />
                No Show / Block
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-dashed border-rose-400" aria-hidden="true" />
                Cancelled
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 border border-emerald-700" aria-hidden="true" />
                Scheduled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 border border-sky-600" aria-hidden="true" />
                En Route
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-400 border border-teal-700" aria-hidden="true" />
                Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-300 border border-amber-600" aria-hidden="true" />
                Break / Block
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-dashed border-rose-400" aria-hidden="true" />
                Cancelled
              </span>
            </>
          )}
          <span className="text-slate-500 ml-auto hidden md:inline">
            Click any block for details &amp; recap · Click an empty hour to add a slot
          </span>
        </div>
      </div>

      {/* Day & Week Hourly Calendar Grid */}
      {(viewMode === 'week' || viewMode === 'day') && (
        <div className="overflow-x-auto">
          <div className={viewMode === 'week' ? 'min-w-[740px]' : 'min-w-[340px]'}>
            {/* Sticky Day Headers */}
            <div
              className="grid border-b border-slate-200 bg-white"
              style={{
                gridTemplateColumns:
                  viewMode === 'day' ? '64px minmax(0, 1fr)' : '64px repeat(7, minmax(0, 1fr))',
              }}
            >
              <div className="px-2 py-2.5 text-[11px] font-medium text-slate-500 text-right border-r border-slate-200">
                &nbsp;
              </div>
              {activeDays.map((iso) => {
                const isToday = iso === todayIso;
                const isSelectedDay = iso === selectedDate;
                const count = (lessonsByDate.get(iso) || []).filter(
                  (l) => l.status !== 'Cancelled' && l.entryType !== 'block' && l.entryType !== 'break'
                ).length;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onSelectDate(iso)}
                    className={`px-2 py-2 text-center border-r last:border-r-0 border-slate-200 transition-colors ${
                      isToday
                        ? 'bg-amber-50 text-[#0A1B4D] font-bold'
                        : isSelectedDay
                          ? 'bg-[#EEF2FC] text-[#0A1B4D] font-bold'
                          : 'text-slate-800 hover:bg-slate-50 font-semibold'
                    }`}
                  >
                    <div className="text-xs sm:text-sm whitespace-nowrap tabular-nums">
                      {formatColumnDateHeader(iso)}
                    </div>
                    {count > 0 && (
                      <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                        {count} {count === 1 ? 'lesson' : 'lessons'}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* All-Day Row */}
            <div
              className="grid border-b-2 border-slate-200 bg-slate-50/40"
              style={{
                gridTemplateColumns:
                  viewMode === 'day' ? '64px minmax(0, 1fr)' : '64px repeat(7, minmax(0, 1fr))',
              }}
            >
              <div className="px-2 py-1.5 text-[11px] font-medium text-slate-500 text-right border-r border-slate-200">
                all-day
              </div>
              {activeDays.map((iso) => {
                const allDayBlocks = (lessonsByDate.get(iso) || []).filter(
                  (l) =>
                    (l.entryType === 'block' || l.entryType === 'break') && l.durationHours >= 6
                );
                const isToday = iso === todayIso;
                return (
                  <div
                    key={iso}
                    className={`px-1 py-1 min-h-[28px] border-r last:border-r-0 border-slate-200 space-y-1 ${
                      isToday ? 'bg-amber-50/70' : ''
                    }`}
                  >
                    {allDayBlocks.map((block) => (
                      <button
                        key={block.id}
                        type="button"
                        onClick={() => onSelectLesson(block)}
                        className="w-full text-left px-1.5 py-0.5 text-[11px] font-semibold bg-amber-200 text-amber-950 border border-amber-400 rounded truncate"
                      >
                        {block.focusTopic || 'Blocked all day'}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>

            {/* Time Gutter + Day Columns */}
            <div
              className="grid relative"
              style={{
                gridTemplateColumns:
                  viewMode === 'day' ? '64px minmax(0, 1fr)' : '64px repeat(7, minmax(0, 1fr))',
              }}
            >
              {/* Left Hour Labels */}
              <div className="border-r border-slate-200 bg-white select-none" style={{ height: gridHeightPx }}>
                {hours.map((hour) => (
                  <div
                    key={hour}
                    style={{ height: pxPerHour }}
                    className="px-2 pt-0.5 text-right text-[11px] font-medium text-slate-500 border-b border-slate-200 tabular-nums"
                  >
                    {formatHourLabel(hour)}
                  </div>
                ))}
              </div>

              {/* Day Columns */}
              {activeDays.map((iso) => {
                const isToday = iso === todayIso;
                const timedLessons = (lessonsByDate.get(iso) || []).filter(
                  (l) =>
                    !((l.entryType === 'block' || l.entryType === 'break') && l.durationHours >= 6)
                );
                const positioned = layoutOverlappingLessons(timedLessons);

                return (
                  <div
                    key={iso}
                    data-diary-day={iso}
                    className={`relative border-r last:border-r-0 border-slate-200 ${
                      isToday ? 'bg-amber-50/65' : 'bg-white'
                    }`}
                    style={{ height: gridHeightPx }}
                  >
                    {/* Clickable Hour & Half-Hour Gridlines */}
                    {hours.map((hour) => {
                      const timeStr = `${String(hour).padStart(2, '0')}:00`;
                      return (
                        <button
                          key={hour}
                          type="button"
                          aria-label={`Add lesson on ${iso} at ${timeStr}`}
                          onClick={() => onCreateAtSlot(iso, timeStr, targetInstructorForCreate)}
                          style={{ height: pxPerHour }}
                          className="group w-full block border-b border-slate-200 relative text-left hover:bg-[#EEF2FC]/45 transition-colors focus:outline-none focus:bg-[#EEF2FC]/70"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute left-0 right-0 top-1/2 border-t border-dotted border-slate-200/90 pointer-events-none"
                          />
                          <span className="opacity-0 group-hover:opacity-100 absolute right-1.5 top-1 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1B43B8] pointer-events-none">
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            {timeStr}
                          </span>
                        </button>
                      );
                    })}

                    {/* Positioned Lesson Blocks */}
                    {positioned.map(({ lesson, startMins, endMins, col, totalCols }) => {
                      const topPx = Math.max(0, ((startMins - windowStartMins) / 60) * pxPerHour);
                      const heightPx = Math.max(
                        28,
                        ((endMins - startMins) / 60) * pxPerHour - 2
                      );
                      const leftPct = (col / totalCols) * 100;
                      const widthPct = (1 / totalCols) * 100;
                      const isSelected = lesson.id === activeLessonId;
                      const instructor = instructorMap.get(lesson.instructorId);
                      const isBreakOrBlock =
                        lesson.entryType === 'block' || lesson.entryType === 'break';
                      const label = renderLessonLabel(lesson);
                      const shortInstructor =
                        selectedInstructorId === 'all' && instructor
                          ? formatShortName(instructor.name)
                          : '';

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectLesson(lesson);
                          }}
                          style={{
                            top: `${topPx + 1}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          title={`${formatTimeRange(lesson.time, lesson.durationHours)} · ${label}${
                            instructor ? ` (${instructor.name})` : ''
                          } · ${lesson.postcode}`}
                          className={`absolute rounded-md px-1.5 py-1 text-left overflow-hidden shadow-xs transition-all focus:outline-none ${getLessonBlockClasses(
                            lesson,
                            isSelected,
                            useDiaryStatusColors
                          )}`}
                        >
                          <div className="text-[10px] font-semibold leading-tight tabular-nums opacity-90 truncate">
                            {formatTimeRange(lesson.time, lesson.durationHours)}
                            {shortInstructor ? ` · ${shortInstructor}` : ''}
                          </div>
                          <div
                            className={`font-bold leading-tight mt-0.5 ${
                              viewMode === 'day'
                                ? 'text-xs sm:text-sm'
                                : 'text-[11px] sm:text-xs'
                            } ${heightPx < 44 ? 'truncate' : 'line-clamp-2'}`}
                          >
                            {label}
                          </div>
                          {(viewMode === 'day' || heightPx >= 68) && (
                            <div className="text-[10px] leading-tight mt-0.5 opacity-80 truncate">
                              {isBreakOrBlock
                                ? lesson.focusTopic
                                : lesson.focusTopic === '__NO_SHOW__'
                                  ? `${lesson.postcode} · No Show`
                                  : `${lesson.postcode}${lesson.focusTopic ? ` · ${lesson.focusTopic}` : ''}`}
                            </div>
                          )}
                          {viewMode === 'day' && !isBreakOrBlock && heightPx >= 52 && (
                            <div className="text-[10px] font-medium mt-0.5 opacity-75 truncate">
                              {lesson.pickupAddress} · {lesson.transmission} · {lesson.status}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Month Calendar Grid */}
      {viewMode === 'month' && (
        <div>
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
            {WEEKDAY_SHORT.map((dayName) => (
              <div
                key={dayName}
                className="px-2 py-2 text-center text-xs font-semibold text-slate-600 border-r last:border-r-0 border-slate-200"
              >
                {dayName}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map(({ iso, inCurrentMonth }) => {
              const dayLessons = lessonsByDate.get(iso) || [];
              const dayNum = parseIsoParts(iso).d;
              const isToday = iso === todayIso;
              const isSelected = iso === selectedDate;
              const maxShow = 3;
              const shown = dayLessons.slice(0, maxShow);
              const extraCount = dayLessons.length - shown.length;

              return (
                <div
                  key={iso}
                  onClick={() => {
                    onSelectDate(iso);
                    setViewMode('day');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDate(iso);
                      setViewMode('day');
                    }
                  }}
                  className={`min-h-[96px] sm:min-h-[112px] p-1.5 border-r border-b border-slate-200 text-left cursor-pointer transition-colors ${
                    !inCurrentMonth
                      ? 'bg-slate-50/80 text-slate-400'
                      : isToday
                        ? 'bg-amber-50/75 hover:bg-amber-50'
                        : isSelected
                          ? 'bg-[#EEF2FC]/60 hover:bg-[#EEF2FC]'
                          : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 text-xs font-semibold rounded-full tabular-nums ${
                        isToday
                          ? 'bg-[#0A1B4D] text-white'
                          : inCurrentMonth
                            ? 'text-slate-900'
                            : 'text-slate-400'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {dayLessons.length > 0 && (
                      <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                        {dayLessons.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {shown.map((lesson) => {
                      const label = renderLessonLabel(lesson);
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectLesson(lesson);
                          }}
                          className={`w-full text-left px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold rounded truncate block ${getLessonBlockClasses(
                            lesson,
                            lesson.id === activeLessonId,
                            useDiaryStatusColors
                          )}`}
                        >
                          <span className="tabular-nums">{lesson.time}</span> {label}
                        </button>
                      );
                    })}
                    {extraCount > 0 && (
                      <p className="text-[10px] font-semibold text-[#1B43B8] px-1">
                        +{extraCount} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

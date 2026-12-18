import { useMemo, useState } from 'react';
import { Calendar, Download, Plus, Search, UserCheck, Users } from 'lucide-react';
import type { FinancialEntry, Instructor, Student } from '../types';
import { getStudentBilling } from '../data/dvsaSkillsData';
import { downloadCsv, sanitizeInput } from '../lib/sanitize';

interface FinanceRevenueModuleProps {
  finances: FinancialEntry[];
  instructors: Instructor[];
  students: Student[];
  onAddFinance: (entry: Omit<FinancialEntry, 'id'>) => void;
  onToggleFinanceStatus: (id: string) => void;
  onRecordStudentPayment: (opts: {
    studentId: string;
    instructorId: string;
    amount: number;
    hours: number;
    date: string;
    time: string;
    description: string;
    status: 'Paid' | 'Outstanding';
  }) => void;
}

function getEntryYear(dateStr: string): string {
  const match = /^(\d{4})/.exec(dateStr);
  return match ? match[1] : String(new Date().getFullYear());
}

function formatDateTimeYear(dateStr: string, timeStr?: string): string {
  const year = getEntryYear(dateStr);
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    const day = Number(parts[2]);
    return `${day} ${months[mIdx]} ${year} · ${timeStr || '09:00'}`;
  }
  return `${dateStr} · ${timeStr || '09:00'}`;
}

export function FinanceRevenueModule({
  finances,
  instructors,
  students,
  onAddFinance,
  onToggleFinanceStatus,
  onRecordStudentPayment,
}: FinanceRevenueModuleProps) {
  const [finFilter, setFinFilter] = useState<'All' | 'Income' | 'Expense' | 'Outstanding'>('All');
  const [yearFilter, setYearFilter] = useState<string>('All');
  const [instructorFilter, setInstructorFilter] = useState<string>('All');
  const [learnerQuery, setLearnerQuery] = useState('');
  const [showAddFin, setShowAddFin] = useState(false);

  const now = new Date();
  const [newDate, setNewDate] = useState(now.toISOString().slice(0, 10));
  const [newTime, setNewTime] = useState(now.toTimeString().slice(0, 5));
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState<FinancialEntry['category']>('Lesson Income');
  const [newType, setNewType] = useState<FinancialEntry['type']>('Income');
  const [newStatus, setNewStatus] = useState<FinancialEntry['status']>('Paid');
  const [newAmount, setNewAmount] = useState('');
  const [newHours, setNewHours] = useState('2');
  const [newInstId, setNewInstId] = useState<string>(instructors[0]?.id || '');
  const [newStuId, setNewStuId] = useState<string>('');

  const years = useMemo(() => {
    const set = new Set<string>(finances.map((f) => getEntryYear(f.date)));
    set.add(String(new Date().getFullYear()));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [finances]);

  const instructorMap = useMemo(
    () => new Map(instructors.map((i) => [i.id, i])),
    [instructors]
  );
  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  // Scoped entries for year/instructor/search
  const scopedEntries = useMemo(() => {
    const q = learnerQuery.trim().toLowerCase();
    return finances.filter((f) => {
      if (yearFilter !== 'All' && getEntryYear(f.date) !== yearFilter) return false;
      if (instructorFilter !== 'All' && f.instructorId !== instructorFilter) return false;
      if (q) {
        const stuName = (f.studentName || '').toLowerCase();
        const instName = (f.instructorName || '').toLowerCase();
        const desc = f.description.toLowerCase();
        if (!stuName.includes(q) && !instName.includes(q) && !desc.includes(q)) return false;
      }
      return true;
    });
  }, [finances, yearFilter, instructorFilter, learnerQuery]);

  const filteredFinances = useMemo(() => {
    return scopedEntries.filter((f) => {
      if (finFilter === 'All') return true;
      if (finFilter === 'Outstanding') return f.status === 'Outstanding';
      return f.type === finFilter;
    });
  }, [scopedEntries, finFilter]);

  const totalIncome = scopedEntries
    .filter((f) => f.type === 'Income')
    .reduce((sum, f) => sum + f.amount, 0);
  const totalExpenses = scopedEntries
    .filter((f) => f.type === 'Expense')
    .reduce((sum, f) => sum + f.amount, 0);
  const studentOutstandingTotal = students
    .filter((s) => instructorFilter === 'All' || s.instructorId === instructorFilter)
    .reduce((sum, s) => sum + getStudentBilling(s).outstandingBalance, 0);
  const netMargin = totalIncome - totalExpenses;

  // Revenue earned by each instructor (with latest Date, Time & Year)
  const instructorRevenueRows = useMemo(() => {
    const yearScoped = finances.filter(
      (f) => f.type === 'Income' && (yearFilter === 'All' || getEntryYear(f.date) === yearFilter)
    );
    return instructors.map((inst) => {
      const rows = yearScoped
        .filter((f) => f.instructorId === inst.id)
        .sort((a, b) => `${b.date} ${b.time || '00:00'}`.localeCompare(`${a.date} ${a.time || '00:00'}`));
      const paidTotal = rows.filter((r) => r.status === 'Paid').reduce((s, r) => s + r.amount, 0);
      const pendingTotal = rows.filter((r) => r.status === 'Outstanding').reduce((s, r) => s + r.amount, 0);
      const totalEarned = paidTotal + pendingTotal;
      const totalHours = rows.reduce((s, r) => s + (r.hours || 0), 0);
      const learnerNames = Array.from(
        new Set(rows.map((r) => r.studentName).filter((n): n is string => Boolean(n)))
      );
      const latest = rows[0];
      return {
        inst,
        totalEarned,
        paidTotal,
        pendingTotal,
        txCount: rows.length,
        totalHours,
        learnerNames,
        latestLabel: latest ? formatDateTimeYear(latest.date, latest.time) : 'No payments yet',
        latestYear: latest ? getEntryYear(latest.date) : '—',
      };
    });
  }, [finances, instructors, yearFilter]);

  // Revenue & payment status from each learner (with latest Date, Time & Year)
  const learnerRevenueRows = useMemo(() => {
    const q = learnerQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (instructorFilter !== 'All' && s.instructorId !== instructorFilter) return false;
        if (q && !s.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .map((stu) => {
        const billing = getStudentBilling(stu);
        const rows = finances
          .filter(
            (f) =>
              f.type === 'Income' &&
              (yearFilter === 'All' || getEntryYear(f.date) === yearFilter) &&
              (f.studentId === stu.id || f.studentName?.toLowerCase() === stu.name.toLowerCase())
          )
          .sort((a, b) => `${b.date} ${b.time || '00:00'}`.localeCompare(`${a.date} ${a.time || '00:00'}`));
        const periodPaid = rows.reduce((s, r) => s + r.amount, 0);
        const latest = rows[0];
        return {
          stu,
          instructorName: instructorMap.get(stu.instructorId)?.name || 'Unassigned',
          billing,
          periodPaid,
          txCount: rows.length,
          latestLabel: latest ? formatDateTimeYear(latest.date, latest.time) : 'Not logged',
        };
      });
  }, [students, finances, instructorFilter, yearFilter, learnerQuery, instructorMap]);

  function handleCreateEntry(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(newAmount);
    const hours = Number(newHours) || 0;
    const description = sanitizeInput(newDesc, 140).trim();
    if (!Number.isFinite(amount) || amount <= 0) return;

    const inst = instructorMap.get(newInstId);
    const stu = studentMap.get(newStuId);

    if (newType === 'Income' && stu) {
      onRecordStudentPayment({
        studentId: stu.id,
        instructorId: inst?.id || stu.instructorId,
        amount: Number(amount.toFixed(2)),
        hours,
        date: newDate || new Date().toISOString().slice(0, 10),
        time: newTime || new Date().toTimeString().slice(0, 5),
        description: description || `Lesson payment — ${stu.name} (${hours}h)`,
        status: newStatus,
      });
    } else {
      if (!description) return;
      onAddFinance({
        date: newDate || new Date().toISOString().slice(0, 10),
        time: newTime || new Date().toTimeString().slice(0, 5),
        instructorId: inst?.id || undefined,
        instructorName: inst?.name || undefined,
        hours: hours > 0 ? hours : undefined,
        description,
        category: newCat,
        type: newType,
        amount: Number(amount.toFixed(2)),
        status: newStatus,
        reference: `${newType === 'Income' ? 'INV' : 'BILL'}-${getEntryYear(newDate)}-${Date.now().toString().slice(-4)}`,
      });
    }

    setNewDesc('');
    setNewAmount('');
    setShowAddFin(false);
  }

  function exportLedgerCsv() {
    downloadCsv(
      `ignite-finance-revenue-${yearFilter.toLowerCase()}.csv`,
      [
        'Date',
        'Time',
        'Year',
        'Instructor',
        'Learner',
        'Hours',
        'Reference',
        'Description',
        'Category',
        'Type',
        'Amount (£)',
        'Status',
      ],
      filteredFinances.map((f) => [
        f.date,
        f.time || '09:00',
        getEntryYear(f.date),
        f.instructorName || '',
        f.studentName || '',
        f.hours ?? '',
        f.reference,
        f.description,
        f.category,
        f.type,
        f.amount.toFixed(2),
        f.status,
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Financial Tracking &amp; Instructor Revenue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Total revenue earned by each instructor and each learner with exact date, time, and year timestamps.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={exportLedgerCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddFin((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Record Payment / Entry
          </button>
        </div>
      </div>

      {/* Year, Instructor & Learner Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-slate-400" aria-hidden="true" />
          <select
            aria-label="Filter revenue by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium bg-[#F7F8FB] border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="All">All Years</option>
            {years.map((yr) => (
              <option key={yr} value={yr}>
                Year {yr}
              </option>
            ))}
          </select>
        </div>

        <select
          aria-label="Filter revenue by instructor"
          value={instructorFilter}
          onChange={(e) => setInstructorFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs font-medium bg-[#F7F8FB] border border-slate-300 rounded-lg text-slate-800"
        >
          <option value="All">All Instructors</option>
          {instructors.map((inst) => (
            <option key={inst.id} value={inst.id}>
              {inst.name}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={learnerQuery}
            onChange={(e) => setLearnerQuery(e.target.value)}
            placeholder="Filter by learner or note…"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F8FB] border border-slate-300 rounded-lg"
          />
        </div>

        {(yearFilter !== 'All' || instructorFilter !== 'All' || learnerQuery) && (
          <button
            type="button"
            onClick={() => {
              setYearFilter('All');
              setInstructorFilter('All');
              setLearnerQuery('');
            }}
            className="text-xs font-medium text-[#1B43B8] hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Top Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
        {[
          { label: `Total revenue (${yearFilter === 'All' ? 'all years' : yearFilter})`, value: `£${totalIncome.toFixed(2)}`, tone: 'text-emerald-700' },
          { label: 'Fleet & vendor bills', value: `£${totalExpenses.toFixed(2)}`, tone: 'text-slate-900' },
          { label: 'Outstanding learner balance', value: `£${studentOutstandingTotal.toFixed(2)}`, tone: studentOutstandingTotal > 0 ? 'text-rose-700' : 'text-emerald-700' },
          {
            label: 'Net balance',
            value: `${netMargin >= 0 ? '£' : '−£'}${Math.abs(netMargin).toFixed(2)}`,
            tone: netMargin >= 0 ? 'text-slate-900' : 'text-red-700',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white p-4 sm:p-5">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${kpi.tone}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Add Payment / Financial Entry Form */}
      {showAddFin && (
        <form
          onSubmit={handleCreateEntry}
          className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as FinancialEntry['type'])}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="Income">Income (Lesson Payment)</option>
              <option value="Expense">Expense (Bill / Fuel)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Date &amp; Year</label>
            <input
              type="date"
              required
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Time</label>
            <input
              type="time"
              required
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Amount (£)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="e.g. 65.00"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Instructor</label>
            <select
              value={newInstId}
              onChange={(e) => setNewInstId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="">General / Academy</option>
              {instructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Learner (syncs paid total)</label>
            <select
              value={newStuId}
              onChange={(e) => {
                setNewStuId(e.target.value);
                const found = studentMap.get(e.target.value);
                if (found) setNewInstId(found.instructorId);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="">None / General</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hours covered</label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={newHours}
              onChange={(e) => setNewHours(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category &amp; Status</label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as FinancialEntry['category'])}
                className="px-2 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option>Lesson Income</option>
                <option>Fleet &amp; Fuel</option>
                <option>Insurance</option>
                <option>DVLA Fee</option>
                <option>Marketing</option>
                <option>Payroll</option>
              </select>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as FinancialEntry['status'])}
                className="px-2 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option value="Paid">Paid</option>
                <option value="Outstanding">Outstanding</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            placeholder={newStuId ? 'Description (optional — auto-fills learner & hours)' : 'Description'}
            required={!newStuId}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            className="sm:col-span-2 lg:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddFin(false)}
              className="px-3 py-2 text-sm text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
            >
              Save Entry
            </button>
          </div>
        </form>
      )}

      {/* Revenue Earned by Each Instructor */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
            Total Revenue Earned by Instructor ({yearFilter === 'All' ? 'All Years' : yearFilter})
          </h2>
          <span className="text-xs text-slate-500">Click an instructor to filter ledger</span>
        </div>
        <table className="w-full text-left text-sm min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 bg-[#F7F8FB]">
              <th className="py-2.5 px-4 font-medium">Instructor</th>
              <th className="py-2.5 px-4 font-medium">Learners Paid</th>
              <th className="py-2.5 px-4 font-medium text-right">Payments</th>
              <th className="py-2.5 px-4 font-medium text-right">Hours</th>
              <th className="py-2.5 px-4 font-medium">Latest Date, Time &amp; Year</th>
              <th className="py-2.5 px-4 font-medium text-right">Total Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {instructorRevenueRows.map((row) => {
              const selected = instructorFilter === row.inst.id;
              return (
                <tr
                  key={row.inst.id}
                  onClick={() =>
                    setInstructorFilter(selected ? 'All' : row.inst.id)
                  }
                  className={`cursor-pointer transition-colors ${
                    selected ? 'bg-[#EEF2FC]/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{row.inst.name}</p>
                    <p className="text-[11px] text-slate-500">{row.inst.grade} · {row.inst.adiBadge}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-[220px] truncate">
                    {row.learnerNames.length > 0 ? row.learnerNames.join(', ') : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                    {row.txCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                    {row.totalHours}h
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                    {row.latestLabel}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-emerald-700">
                    £{row.totalEarned.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Revenue from Each Learner */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D98A00]" aria-hidden="true" />
            Revenue &amp; Balance by Learner
          </h2>
        </div>
        <table className="w-full text-left text-sm min-w-[780px]">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500 bg-[#F7F8FB]">
              <th className="py-2.5 px-4 font-medium">Learner</th>
              <th className="py-2.5 px-4 font-medium">Instructor</th>
              <th className="py-2.5 px-4 font-medium text-right">Hours (Paid / Booked)</th>
              <th className="py-2.5 px-4 font-medium text-right">Total Paid</th>
              <th className="py-2.5 px-4 font-medium text-right">Outstanding</th>
              <th className="py-2.5 px-4 font-medium">Last Payment (Date, Time &amp; Year)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {learnerRevenueRows.map(({ stu, instructorName, billing, latestLabel }) => (
              <tr key={stu.id} className="hover:bg-slate-50/80">
                <td className="py-3 px-4">
                  <p className="font-medium text-slate-900">{stu.name}</p>
                  <p className="text-[11px] font-mono text-slate-500">{stu.postcode} · £{billing.rate}/hr</p>
                </td>
                <td className="py-3 px-4 text-xs text-slate-700">{instructorName}</td>
                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                  {billing.paidHours}h / {stu.hoursBooked}h
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                  £{billing.amountPaid.toFixed(2)}
                </td>
                <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                  {billing.outstandingBalance > 0 ? (
                    <span className="text-rose-700">£{billing.outstandingBalance.toFixed(2)} due</span>
                  ) : billing.overpaidCredit > 0 ? (
                    <span className="text-[#1B43B8]">+£{billing.overpaidCredit.toFixed(2)} credit</span>
                  ) : (
                    <span className="text-emerald-700">£0.00</span>
                  )}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                  {latestLabel}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Full Itemized Ledger */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          {(['All', 'Income', 'Expense', 'Outstanding'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFinFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                finFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[840px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">Date, Time &amp; Year</th>
                <th className="py-3 px-4 font-medium">Instructor</th>
                <th className="py-3 px-4 font-medium">Learner</th>
                <th className="py-3 px-4 font-medium">Description</th>
                <th className="py-3 px-4 font-medium text-right">Hours</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredFinances.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredFinances.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateTimeYear(entry.date, entry.time)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {entry.instructorName || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {entry.studentName || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 text-xs sm:text-sm">{entry.description}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {entry.reference} · {entry.category}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      {entry.hours ? `${entry.hours}h` : '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        entry.type === 'Income' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {entry.type === 'Income' ? '+' : '−'}£{entry.amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleFinanceStatus(entry.id)}
                        className={`text-xs font-medium hover:underline whitespace-nowrap ${
                          entry.status === 'Paid' ? 'text-emerald-700' : 'text-[#B47100]'
                        }`}
                      >
                        {entry.status === 'Paid' ? 'Paid' : 'Mark paid'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

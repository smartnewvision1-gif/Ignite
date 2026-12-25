import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Car,
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  PoundSterling,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { FinancialEntry, Instructor, LessonSlot, Student } from '../types';
import { getApiUrl } from '../lib/portalConfig';

interface InstructorEnterpriseDashboardProps {
  staffToken: string;
  onAuthExpired?: () => void;
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  finances: FinancialEntry[];
  onUpdateInstructors: (next: Instructor[]) => void;
  onAddFinance?: (entry: FinancialEntry) => void;
}

export const InstructorEnterpriseDashboard: React.FC<InstructorEnterpriseDashboardProps> = ({
  staffToken,
  onAuthExpired,
  instructors,
  students,
  lessons,
  finances,
  onUpdateInstructors,
  onAddFinance,
}) => {
  const [selectedId, setSelectedId] = useState<string>(instructors[0]?.id || '');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Paused' | 'Due'>('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingInst, setEditingInst] = useState<Instructor | null>(null);
  const [paymentModalInst, setPaymentModalInst] = useState<Instructor | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('135');
  const [paymentNote, setPaymentNote] = useState('Weekly ADI franchise settlement');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [newForm, setNewForm] = useState({
    name: '',
    adiBadge: '',
    grade: 'DVSA Approved ADI (Grade A)',
    zones: 'CV1, CV2, CV3, CV6',
    transmission: 'Manual',
    vehicle: '',
    vehicleReg: '',
    hourlyRate: '34',
    email: '',
    phone: '',
    franchiseModel: 'Weekly Flat' as 'Weekly Flat' | 'Percentage Split' | 'Independent',
    franchiseFeeWeekly: '135',
    commissionPct: '20',
    weeksBilled: '4',
    carOwnership: 'Academy Dual-Control' as 'Academy Dual-Control' | 'Instructor Owned',
    adiExpiryDate: '2028-12-31',
  });

  const rows = useMemo(() => {
    return instructors.map((inst) => {
      const assignedLearners = students.filter((s) => s.instructorId === inst.id);
      const instLessons = lessons.filter((l) => l.instructorId === inst.id);
      const instFinances = finances.filter((f) => f.instructorId === inst.id);
      const tuitionRows = instFinances.filter(
        (f) => f.type === 'Income' && !f.reference.startsWith('FRN-')
      );
      const recordedTuition = tuitionRows.reduce((s, f) => s + Number(f.amount || 0), 0);
      const paidTuition = tuitionRows
        .filter((f) => f.status === 'Paid')
        .reduce((s, f) => s + Number(f.amount || 0), 0);
      const estimatedRevenue =
        recordedTuition > 0 ? recordedTuition : inst.hoursThisMonth * inst.hourlyRate;

      const model = inst.franchiseModel || (inst.id === 'inst-1' ? 'Independent' : 'Weekly Flat');
      const weeks = inst.weeksBilled ?? 4;
      const weeklyFee = inst.franchiseFeeWeekly ?? 0;
      const pct = inst.commissionPct ?? 0;

      const franchiseDue =
        model === 'Independent'
          ? 0
          : model === 'Percentage Split'
            ? Number(((estimatedRevenue * pct) / 100).toFixed(2))
            : Number((weeks * weeklyFee).toFixed(2));
      const franchisePaid = Number((inst.franchisePaidGbp ?? 0).toFixed(2));
      const franchiseOutstanding = Number(Math.max(0, franchiseDue - franchisePaid).toFixed(2));
      const netInstructorTakeHome = Number(Math.max(0, estimatedRevenue - franchiseDue).toFixed(2));

      const derivedFranchiseStatus: Instructor['franchiseStatus'] =
        model === 'Independent'
          ? 'Exempt (Owner)'
          : franchiseOutstanding === 0
            ? 'Paid'
            : 'Due';

      return {
        inst,
        assignedLearners,
        instLessons,
        estimatedRevenue: Number(estimatedRevenue.toFixed(2)),
        paidTuition: Number(paidTuition.toFixed(2)),
        model,
        weeks,
        weeklyFee,
        pct,
        franchiseDue,
        franchisePaid,
        franchiseOutstanding,
        netInstructorTakeHome,
        derivedFranchiseStatus,
      };
    });
  }, [instructors, students, lessons, finances]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        fleetCount: acc.fleetCount + 1,
        activeCount: acc.activeCount + ((r.inst.status || 'Active') === 'Active' ? 1 : 0),
        monthlyHours: acc.monthlyHours + r.inst.hoursThisMonth,
        grossRevenue: Number((acc.grossRevenue + r.estimatedRevenue).toFixed(2)),
        franchiseDue: Number((acc.franchiseDue + r.franchiseDue).toFixed(2)),
        franchisePaid: Number((acc.franchisePaid + r.franchisePaid).toFixed(2)),
        franchiseOutstanding: Number((acc.franchiseOutstanding + r.franchiseOutstanding).toFixed(2)),
      }),
      {
        fleetCount: 0,
        activeCount: 0,
        monthlyHours: 0,
        grossRevenue: 0,
        franchiseDue: 0,
        franchisePaid: 0,
        franchiseOutstanding: 0,
      }
    );
  }, [rows]);

  const filteredRows = rows.filter((r) => {
    if (statusFilter === 'All') return true;
    if (statusFilter === 'Due') return r.franchiseOutstanding > 0;
    return (r.inst.status || 'Active') === statusFilter;
  });

  const activeDetail = rows.find((r) => r.inst.id === selectedId) || rows[0];

  const handleAddInstructor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/instructors'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          name: newForm.name.trim(),
          adiBadge: newForm.adiBadge.trim(),
          grade: newForm.grade.trim(),
          zones: newForm.zones.trim(),
          transmission: newForm.transmission,
          vehicle: newForm.vehicle.trim(),
          vehicleReg: newForm.vehicleReg.trim().toUpperCase(),
          hourlyRate: Number(newForm.hourlyRate) || 34,
          email: newForm.email.trim() || undefined,
          phone: newForm.phone.trim() || undefined,
          franchiseModel: newForm.franchiseModel,
          franchiseFeeWeekly: Number(newForm.franchiseFeeWeekly) || 0,
          commissionPct: Number(newForm.commissionPct) || 0,
          weeksBilled: Number(newForm.weeksBilled) || 4,
          carOwnership: newForm.carOwnership,
          adiExpiryDate: newForm.adiExpiryDate,
          dbsChecked: true,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        instructor?: Instructor;
        instructors?: Instructor[];
        error?: string;
      };
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      if (!res.ok) throw new Error(json.error || 'Could not add instructor.');
      if (json.instructors) onUpdateInstructors(json.instructors);
      if (json.instructor) setSelectedId(json.instructor.id);
      setShowAddModal(false);
      setNewForm((f) => ({ ...f, name: '', adiBadge: '', vehicle: '', vehicleReg: '', email: '', phone: '' }));
      setFeedback(`Added ADI instructor ${json.instructor?.name || ''}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save instructor.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInst) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(getApiUrl(`/api/admin/instructors/${encodeURIComponent(editingInst.id)}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          hourlyRate: Number(editingInst.hourlyRate),
          zones: editingInst.zones,
          transmission: editingInst.transmission,
          vehicle: editingInst.vehicle,
          vehicleReg: editingInst.vehicleReg,
          status: editingInst.status,
          payrollStatus: editingInst.payrollStatus,
          franchiseModel: editingInst.franchiseModel,
          franchiseFeeWeekly: Number(editingInst.franchiseFeeWeekly || 0),
          commissionPct: Number(editingInst.commissionPct || 0),
          weeksBilled: Number(editingInst.weeksBilled || 4),
          carOwnership: editingInst.carOwnership,
          adiExpiryDate: editingInst.adiExpiryDate,
          dbsChecked: Boolean(editingInst.dbsChecked),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        instructors?: Instructor[];
        error?: string;
      };
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      if (!res.ok) throw new Error(json.error || 'Could not update instructor.');
      if (json.instructors) onUpdateInstructors(json.instructors);
      setFeedback(`Updated franchise & profile terms for ${editingInst.name}.`);
      setEditingInst(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordFranchisePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInst) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const amountGbp = Number(paymentAmount);
      if (!Number.isFinite(amountGbp) || amountGbp <= 0) {
        throw new Error('Enter a valid franchise fee payment amount in GBP.');
      }
      const res = await fetch(getApiUrl(`/api/admin/instructors/${encodeURIComponent(paymentModalInst.id)}/franchise-payment`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({
            amountGbp,
            note: paymentNote.trim() || `ADI Franchise Fee — ${paymentModalInst.name}`,
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        instructors?: Instructor[];
        financeEntry?: FinancialEntry;
        error?: string;
      };
      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error('Your staff session expired. Please unlock the portal again.');
      }
      if (!res.ok) throw new Error(json.error || 'Could not record franchise payment.');
      if (json.instructors) onUpdateInstructors(json.instructors);
      if (json.financeEntry && onAddFinance) onAddFinance(json.financeEntry);
      setFeedback(
        `Recorded £${amountGbp.toFixed(2)} franchise payment for ${paymentModalInst.name} into Financial Ledger.`
      );
      setPaymentModalInst(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Franchise payment failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Instructor',
      'ADI Badge',
      'Status',
      'Model',
      'Hourly Rate (GBP)',
      'Hours This Month',
      'Gross Revenue (GBP)',
      'Franchise Due (GBP)',
      'Franchise Paid (GBP)',
      'Franchise Balance (GBP)',
      'Net Instructor Earnings (GBP)',
      'Pass Rate %',
    ];
    const csvRows = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${r.inst.name.replace(/"/g, '""')}"`,
          `"${r.inst.adiBadge}"`,
          r.inst.status || 'Active',
          `"${r.model}"`,
          r.inst.hourlyRate,
          r.inst.hoursThisMonth,
          r.estimatedRevenue.toFixed(2),
          r.franchiseDue.toFixed(2),
          r.franchisePaid.toFixed(2),
          r.franchiseOutstanding.toFixed(2),
          r.netInstructorTakeHome.toFixed(2),
          r.inst.passRate,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ignite-instructors-franchise-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h3 className="text-xl font-extrabold text-[#040C2B]">
            Enterprise Multi-Instructor &amp; Franchise Ledger
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Track ADI fleet revenue, weekly franchise fees, commission splits, vehicle allocation, and DVSA
            compliance across Coventry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2250E8] hover:bg-[#0B2A9E] text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Onboard New ADI Instructor
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active ADI Fleet</p>
          <p className="mt-1 text-2xl font-extrabold text-[#040C2B] tabular-nums">
            {totals.activeCount} / {totals.fleetCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {totals.monthlyHours} teaching hrs this month
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Gross Fleet Revenue
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#040C2B] tabular-nums">
            £{totals.grossRevenue.toLocaleString('en-GB', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Tuition across all assigned ADIs</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Franchise Fees Collected
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
            £{totals.franchisePaid.toLocaleString('en-GB', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-emerald-700 mt-0.5 tabular-nums">
            Out of £{totals.franchiseDue.toLocaleString('en-GB', { minimumFractionDigits: 2 })} billed
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Franchise Balance Due
          </p>
          <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
            £{totals.franchiseOutstanding.toLocaleString('en-GB', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-amber-700 mt-0.5">Pending settlement from fleet ADIs</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(['All', 'Active', 'Due', 'Paused'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              statusFilter === tab
                ? 'bg-[#040C2B] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {tab === 'Due' ? 'Franchise Balance Due' : `${tab} Instructors`}
          </button>
        ))}
      </div>

      {/* Main Fleet Table + Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Instructor &amp; Badge</th>
                <th className="py-3 px-3">Vehicle &amp; Zones</th>
                <th className="py-3 px-3">Franchise Terms</th>
                <th className="py-3 px-3 text-right">Tuition Rev</th>
                <th className="py-3 px-3 text-right">Franchise Paid / Due</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.map((row) => {
                const isSelected = activeDetail?.inst.id === row.inst.id;
                return (
                  <tr
                    key={row.inst.id}
                    onClick={() => setSelectedId(row.inst.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-slate-900">{row.inst.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.inst.adiBadge} · {row.inst.status || 'Active'}
                      </p>
                      <p className="text-[11px] text-[#2250E8] font-semibold mt-0.5 tabular-nums">
                        {row.assignedLearners.length} learners · {row.inst.passRate}% pass · {row.inst.rating.toFixed(1)}★
                      </p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-semibold text-slate-800">{row.inst.vehicle}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.inst.vehicleReg} · {row.inst.transmission}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate max-w-[190px]">{row.inst.zones}</p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="font-semibold text-slate-800">{row.model}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {row.model === 'Independent'
                          ? 'Principal Owner (Exempt)'
                          : row.model === 'Percentage Split'
                            ? `${row.pct}% academy split`
                            : `£${row.weeklyFee}/wk × ${row.weeks} wks`}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums">
                      <p className="font-bold text-slate-900">£{row.estimatedRevenue.toFixed(2)}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.inst.hoursThisMonth}h @ £{row.inst.hourlyRate}/hr
                      </p>
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums">
                      {row.model === 'Independent' ? (
                        <span className="text-[11px] font-bold text-slate-500">Exempt</span>
                      ) : (
                        <div>
                          <p className="font-bold text-emerald-700">£{row.franchisePaid.toFixed(2)} paid</p>
                          <p
                            className={`text-[11px] font-semibold ${
                              row.franchiseOutstanding > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {row.franchiseOutstanding > 0
                              ? `£${row.franchiseOutstanding.toFixed(2)} due`
                              : 'Settled'}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.model !== 'Independent' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPaymentModalInst(row.inst);
                              setPaymentAmount(String(row.franchiseOutstanding || row.weeklyFee || 135));
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Record Fee
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingInst({ ...row.inst });
                          }}
                          aria-label={`Edit ${row.inst.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#2250E8] hover:border-[#2250E8] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Right Breakdown Panel */}
        {activeDetail && (
          <div className="xl:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2250E8]">
                  ADI Statement · Monthly Summary
                </p>
                <h4 className="text-lg font-extrabold text-[#040C2B] mt-0.5">{activeDetail.inst.name}</h4>
                <p className="text-xs text-slate-500">
                  {activeDetail.inst.grade} · {activeDetail.inst.adiBadge}
                </p>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                {activeDetail.inst.payrollStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 text-[11px]">Gross Tuition Earned</p>
                <p className="font-extrabold text-slate-900 text-base mt-0.5 tabular-nums">
                  £{activeDetail.estimatedRevenue.toFixed(2)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 text-[11px]">Net Instructor Take-Home</p>
                <p className="font-extrabold text-[#0B2A9E] text-base mt-0.5 tabular-nums">
                  £{activeDetail.netInstructorTakeHome.toFixed(2)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 text-[11px]">Assigned Pupils</p>
                <p className="font-extrabold text-slate-900 text-base mt-0.5 tabular-nums">
                  {activeDetail.assignedLearners.length} active
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 text-[11px]">Diary Lessons</p>
                <p className="font-extrabold text-slate-900 text-base mt-0.5 tabular-nums">
                  {activeDetail.instLessons.length} booked
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-1.5">
                  <Car className="w-3.5 h-3.5" /> Vehicle Ownership
                </span>
                <span className="font-semibold text-slate-800">
                  {activeDetail.inst.carOwnership || 'Academy Dual-Control'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" /> ADI Badge Expiry
                </span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {activeDetail.inst.adiExpiryDate || '2028-09-30'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-1.5">
                  <BadgeCheck className="w-3.5 h-3.5" /> Enhanced DBS Check
                </span>
                <span className="font-semibold text-emerald-700">
                  {activeDetail.inst.dbsChecked !== false ? 'Verified Clear' : 'Pending Review'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Franchise Balance
                </span>
                <span className="font-bold text-slate-900 tabular-nums">
                  £{activeDetail.franchiseOutstanding.toFixed(2)} due
                </span>
              </div>
            </div>

            {activeDetail.assignedLearners.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Assigned Learners
                </p>
                <div className="space-y-1.5">
                  {activeDetail.assignedLearners.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50"
                    >
                      <span className="font-semibold text-slate-800">{s.name}</span>
                      <span className="text-slate-500 tabular-nums">
                        {s.hoursCompleted}/{s.hoursBooked}h · {s.postcode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Instructor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h4 className="text-lg font-extrabold text-[#040C2B] flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#2250E8]" /> Onboard New Franchise / Academy ADI
              </h4>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddInstructor} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Full Name *</label>
                <input
                  required
                  value={newForm.name}
                  onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Tariq Mahmood"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">DVSA ADI Badge # *</label>
                <input
                  required
                  value={newForm.adiBadge}
                  onChange={(e) => setNewForm((f) => ({ ...f, adiBadge: e.target.value }))}
                  placeholder="ADI #712490"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Vehicle Make &amp; Model *</label>
                <input
                  required
                  value={newForm.vehicle}
                  onChange={(e) => setNewForm((f) => ({ ...f, vehicle: e.target.value }))}
                  placeholder="Vauxhall Corsa (Dual Control)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Vehicle Reg *</label>
                <input
                  required
                  value={newForm.vehicleReg}
                  onChange={(e) => setNewForm((f) => ({ ...f, vehicleReg: e.target.value }))}
                  placeholder="BV74 ABC"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl uppercase"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Coventry Zones *</label>
                <input
                  required
                  value={newForm.zones}
                  onChange={(e) => setNewForm((f) => ({ ...f, zones: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Hourly Tuition Rate (£)</label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={newForm.hourlyRate}
                  onChange={(e) => setNewForm((f) => ({ ...f, hourlyRate: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Franchise Model</label>
                <select
                  value={newForm.franchiseModel}
                  onChange={(e) =>
                    setNewForm((f) => ({
                      ...f,
                      franchiseModel: e.target.value as 'Weekly Flat' | 'Percentage Split' | 'Independent',
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="Weekly Flat">Weekly Flat Franchise Fee</option>
                  <option value="Percentage Split">Percentage Revenue Split (%)</option>
                  <option value="Independent">Independent / Principal Owner</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {newForm.franchiseModel === 'Percentage Split'
                    ? 'Academy Commission (%)'
                    : 'Weekly Franchise Fee (£)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={
                    newForm.franchiseModel === 'Percentage Split'
                      ? newForm.commissionPct
                      : newForm.franchiseFeeWeekly
                  }
                  onChange={(e) =>
                    setNewForm((f) =>
                      f.franchiseModel === 'Percentage Split'
                        ? { ...f, commissionPct: e.target.value }
                        : { ...f, franchiseFeeWeekly: e.target.value }
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#2250E8] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Instructor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Instructor / Franchise Drawer Modal */}
      {editingInst && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h4 className="text-lg font-extrabold text-[#040C2B]">Edit ADI &amp; Franchise Terms</h4>
              <button type="button" onClick={() => setEditingInst(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Status</label>
                <select
                  value={editingInst.status || 'Active'}
                  onChange={(e) =>
                    setEditingInst((i) =>
                      i ? { ...i, status: e.target.value as Instructor['status'] } : i
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                  <option value="Onboarding">Onboarding</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Payroll Status</label>
                <select
                  value={editingInst.payrollStatus}
                  onChange={(e) =>
                    setEditingInst((i) =>
                      i ? { ...i, payrollStatus: e.target.value as Instructor['payrollStatus'] } : i
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="Pending">Pending</option>
                  <option value="Approved">Approved</option>
                  <option value="Paid">Paid</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Franchise Model</label>
                <select
                  value={editingInst.franchiseModel || 'Weekly Flat'}
                  onChange={(e) =>
                    setEditingInst((i) =>
                      i ? { ...i, franchiseModel: e.target.value as Instructor['franchiseModel'] } : i
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="Weekly Flat">Weekly Flat</option>
                  <option value="Percentage Split">Percentage Split</option>
                  <option value="Independent">Independent (Exempt)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Weekly Fee (£) / Weeks Billed</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={editingInst.franchiseFeeWeekly ?? 0}
                    onChange={(e) =>
                      setEditingInst((i) =>
                        i ? { ...i, franchiseFeeWeekly: Number(e.target.value) } : i
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                  <input
                    type="number"
                    min={0}
                    max={52}
                    value={editingInst.weeksBilled ?? 4}
                    onChange={(e) =>
                      setEditingInst((i) => (i ? { ...i, weeksBilled: Number(e.target.value) } : i))
                    }
                    className="w-20 px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">Zones Covered</label>
                <input
                  value={editingInst.zones}
                  onChange={(e) => setEditingInst((i) => (i ? { ...i, zones: e.target.value } : i))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInst(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#040C2B] text-white font-bold cursor-pointer"
                >
                  {saving ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Franchise Payment Modal */}
      {paymentModalInst && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h4 className="text-base font-extrabold text-[#040C2B] flex items-center gap-2">
                <PoundSterling className="w-4 h-4 text-emerald-600" /> Record Franchise Fee Payment
              </h4>
              <button
                type="button"
                onClick={() => setPaymentModalInst(null)}
                className="text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordFranchisePayment} className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600">
                Instructor: <strong className="text-slate-900">{paymentModalInst.name}</strong>
              </p>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Amount Received (£) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl tabular-nums font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Reference / Note</label>
                <input
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalInst(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
                >
                  {saving ? 'Recording...' : 'Confirm & Post to Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

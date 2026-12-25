import { useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  AlertTriangle,
  Banknote,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  IdCard,
  Mail,
  MessageCircle,
  Plus,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  DeviceSubscription,
  DvlaCandidate,
  FinancialEntry,
  Instructor,
  LessonSlot,
  NotificationItem,
  NotificationRule,
  OperationsTab,
  PushCategory,
  PushPlatform,
  ServerBooking,
  SiteSettings,
  Student,
  TransmissionType,
  WorkspaceView,
} from '../types';
import type { BrowserPushPermission } from '../lib/push';
import {
  STRIPE_FEE_LABEL,
  calculatePaymentBreakdown,
  formatAdminCopyText,
  formatMoneyGbp,
} from '../lib/stripeFees';
import { StripeFeeCalculatorCard } from './StripeFeeCalculatorCard';
import {
  calculateUkPayroll,
  downloadCsv,
  isValidEmail,
  sanitizeEmail,
  sanitizeInput,
} from '../lib/sanitize';
import { calculateDvsaProgress, getStudentBilling } from '../data/dvsaSkillsData';
import { DvsaSkillsTracker } from './DvsaSkillsTracker';
import { FinanceRevenueModule } from './FinanceRevenueModule';
import { WorkspaceShell } from './WorkspaceShell';

interface OperationsDashboardProps {
  activeTab: OperationsTab;
  onChangeTab: (tab: OperationsTab) => void;
  onNavigate: (view: WorkspaceView) => void;
  onLockStaff: () => void;
  unreadCount: number;
  onOpenNotifications: () => void;
  students: Student[];
  onAddStudent: (student: Omit<Student, 'id'>) => void;
  onUpdateStudent: (id: string, patch: Partial<Student>) => void;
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
  onSendPaymentReminder: (student: Student) => void;
  onSendSkillsFeedback: (student: Student, message: string, masteryPct: number) => void;
  onBalanceMismatchAlert: (student: Student, outstanding: number, unpaidHours: number) => void;
  instructors: Instructor[];
  onUpdateInstructor: (id: string, patch: Partial<Instructor>) => void;
  finances: FinancialEntry[];
  onAddFinance: (entry: Omit<FinancialEntry, 'id'>) => void;
  onToggleFinanceStatus: (id: string) => void;
  dvlaCandidates: DvlaCandidate[];
  onAddDvlaCandidate: (candidate: Omit<DvlaCandidate, 'id'>) => void;
  onUpdateDvlaCandidate: (id: string, patch: Partial<DvlaCandidate>) => void;
  onSendDvlaReminder: (candidate: DvlaCandidate) => void;
  settings: SiteSettings;
  onUpdateSettings: (patch: Partial<SiteSettings>) => void;
  lessons: LessonSlot[];
  pushPermission: BrowserPushPermission;
  onEnableWebPush: () => void;
  notificationRules: NotificationRule[];
  onUpdateRule: (id: string, patch: Partial<NotificationRule>) => void;
  devices: DeviceSubscription[];
  onToggleDevice: (id: string) => void;
  notifications: NotificationItem[];
  onSendTestPush: (rule: NotificationRule) => void;
  onScanDueAlerts: () => number;
  serverBookings?: ServerBooking[];
  onUpdateBookingStatus?: (
    id: string,
    status: 'pending' | 'confirmed' | 'cancelled' | 'completed'
  ) => Promise<{ sent?: boolean; message?: string } | void> | void;
  onSendBankDetails?: (id: string) => Promise<{ sent?: boolean; message?: string } | void> | void;
  onVerifyBookingStudent?: (id: string) => Promise<void> | void;
  onRefreshWorkspace?: () => Promise<void> | void;
}

const MODULE_ITEMS: Array<{ id: OperationsTab; label: string; icon: typeof Users }> = [
  { id: 'students', label: 'Students & Balances', icon: Users },
  { id: 'skills', label: 'DVSA 27 Skills (AI)', icon: ClipboardCheck },
  { id: 'payroll', label: 'Payroll (PAYE / NI)', icon: Wallet },
  { id: 'finance', label: 'Finances & Revenue', icon: Banknote },
  { id: 'dvla', label: 'DVLA Candidates', icon: IdCard },
  { id: 'reports', label: 'Reports & Exports', icon: FileSpreadsheet },
  { id: 'notifications', label: 'Push Notifications', icon: BellRing },
  { id: 'settings', label: 'Interface Settings', icon: Settings },
];

export function OperationsDashboard(props: OperationsDashboardProps) {
  const {
    activeTab,
    onChangeTab,
    onNavigate,
    onLockStaff,
    unreadCount,
    onOpenNotifications,
    students,
    onAddStudent,
    onUpdateStudent,
    onRecordStudentPayment,
    onSendPaymentReminder,
    onSendSkillsFeedback,
    onBalanceMismatchAlert,
    instructors,
    onUpdateInstructor,
    finances,
    onAddFinance,
    onToggleFinanceStatus,
    dvlaCandidates,
    onAddDvlaCandidate,
    onUpdateDvlaCandidate,
    onSendDvlaReminder,
    settings,
    onUpdateSettings,
    pushPermission,
    onEnableWebPush,
    notificationRules,
    onUpdateRule,
    devices,
    onToggleDevice,
    notifications,
    onSendTestPush,
    onScanDueAlerts,
    serverBookings = [],
    onUpdateBookingStatus,
    onSendBankDetails,
    onVerifyBookingStudent,
    onRefreshWorkspace,
  } = props;
  const [bankEmailNotice, setBankEmailNotice] = useState<{ sent: boolean; text: string } | null>(null);
  const [sendingBankId, setSendingBankId] = useState<string | null>(null);

  // Student filters, billing & add form
  const [studentQuery, setStudentQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Due' | Student['status']>('All');
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newStuName, setNewStuName] = useState('');
  const [newStuEmail, setNewStuEmail] = useState('');
  const [newStuPhone, setNewStuPhone] = useState('');
  const [newStuPostcode, setNewStuPostcode] = useState('');
  const [newStuTrans, setNewStuTrans] = useState<TransmissionType>('Manual');
  const [newStuInst, setNewStuInst] = useState(instructors[0]?.id || 'inst-1');
  const [newStuHoursBooked, setNewStuHoursBooked] = useState('10');
  const [newStuRate, setNewStuRate] = useState('31');
  const [newStuAmountPaid, setNewStuAmountPaid] = useState('310');
  const [stuError, setStuError] = useState<string | null>(null);
  const [bulkRemindedNote, setBulkRemindedNote] = useState<string | null>(null);
  const [lastRegisteredTerms, setLastRegisteredTerms] = useState<{
    name: string;
    email: string;
    phone: string;
  } | null>(null);
  const [copiedTermsLink, setCopiedTermsLink] = useState(false);
  const [copiedBookingId, setCopiedBookingId] = useState<string | null>(null);

  // Inline payment recorder for a student row
  const [payingStudentId, setPayingStudentId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payHours, setPayHours] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payTime, setPayTime] = useState(new Date().toTimeString().slice(0, 5));
  const [payNote, setPayNote] = useState('');

  // Selected student in DVSA 27 Skills tracker
  const [skillsStudentId, setSkillsStudentId] = useState<string>(students[0]?.id || '');

  // DVLA add form
  const [showAddDvla, setShowAddDvla] = useState(false);
  const [newDvlaName, setNewDvlaName] = useState('');
  const [newDvlaLicence, setNewDvlaLicence] = useState('');
  const [newDvlaDate, setNewDvlaDate] = useState('2027-01-18');
  const [newDvlaCentre, setNewDvlaCentre] = useState('Coventry DTC (Bayton Road)');

  // Push notifications filter & scan status
  const [pushFilter, setPushFilter] = useState<'all' | PushCategory>('all');
  const [scanSummary, setScanSummary] = useState<string | null>(null);

  const activeLabel = MODULE_ITEMS.find((m) => m.id === activeTab)?.label || 'Operations';

  const instructorMap = new Map(instructors.map((i) => [i.id, i]));

  const flaggedStudents = students.filter((s) => getStudentBilling(s).hasMismatch);
  const totalStudentPaid = students.reduce((sum, s) => sum + getStudentBilling(s).amountPaid, 0);
  const totalStudentExpected = students.reduce((sum, s) => sum + getStudentBilling(s).expectedTotal, 0);
  const totalStudentOutstanding = students.reduce(
    (sum, s) => sum + getStudentBilling(s).outstandingBalance,
    0
  );

  const filteredStudents = students.filter((s) => {
    const matchesQuery =
      !studentQuery.trim() ||
      s.name.toLowerCase().includes(studentQuery.toLowerCase()) ||
      s.postcode.toLowerCase().includes(studentQuery.toLowerCase());
    if (!matchesQuery) return false;
    if (statusFilter === 'All') return true;
    if (statusFilter === 'Due') return getStudentBilling(s).hasMismatch;
    return s.status === statusFilter;
  });

  const payrollRows = instructors.map((inst) => ({
    inst,
    calc: calculateUkPayroll(inst.hourlyRate * inst.hoursThisMonth),
  }));
  const payrollTotals = payrollRows.reduce(
    (acc, r) => ({
      gross: acc.gross + r.calc.gross,
      tax: acc.tax + r.calc.payeTax,
      ni: acc.ni + r.calc.nationalInsurance,
      net: acc.net + r.calc.netPay,
    }),
    { gross: 0, tax: 0, ni: 0, net: 0 }
  );

  function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    const name = sanitizeInput(newStuName, 80).trim();
    const email = sanitizeEmail(newStuEmail);
    if (name.length < 2) {
      setStuError('Enter learner full name.');
      return;
    }
    if (!isValidEmail(email)) {
      setStuError('Enter a valid email address.');
      return;
    }
    const hoursBooked = Math.max(0.5, Number(newStuHoursBooked) || 10);
    const hourlyRate = Math.max(1, Number(newStuRate) || settings.defaultHourlyRate);
    const amountPaid = Math.max(0, Number(newStuAmountPaid) || 0);
    setStuError(null);
    const cleanPhone = sanitizeInput(newStuPhone, 24) || '07700 900100';
    onAddStudent({
      name,
      email,
      phone: cleanPhone,
      postcode: sanitizeInput(newStuPostcode, 12).toUpperCase() || 'CV1 2GT',
      transmission: newStuTrans,
      instructorId: newStuInst,
      nextSlot: '2026-12-14 10:00',
      hoursCompleted: 0,
      hoursBooked,
      hourlyRate,
      amountPaid,
      attendanceRate: 100,
      syllabusProgress: 0,
      readinessScore: 10,
      status: 'Active',
    });
    setLastRegisteredTerms({ name, email, phone: cleanPhone });
    if (amountPaid > 0) {
      const inst = instructorMap.get(newStuInst);
      const now = new Date();
      onAddFinance({
        date: now.toISOString().slice(0, 10),
        time: now.toTimeString().slice(0, 5),
        instructorId: inst?.id || newStuInst,
        instructorName: inst?.name || settings.leadInstructorName,
        studentName: name,
        hours: Number((amountPaid / hourlyRate).toFixed(1)),
        description: `Initial lesson payment — ${name} (${hoursBooked}h booked)`,
        category: 'Lesson Income',
        type: 'Income',
        amount: Number(amountPaid.toFixed(2)),
        status: 'Paid',
        reference: `INV-${now.getFullYear()}-${Date.now().toString().slice(-4)}`,
      });
    }
    setNewStuName('');
    setNewStuEmail('');
    setNewStuPhone('');
    setNewStuPostcode('');
    setShowAddStudent(false);
  }

  function openPayDrawer(stu: Student) {
    const billing = getStudentBilling(stu);
    const now = new Date();
    setPayingStudentId(stu.id);
    setPayAmount(billing.outstandingBalance > 0 ? billing.outstandingBalance.toFixed(2) : String(billing.rate * 2));
    setPayHours(
      billing.outstandingBalance > 0
        ? String(Number((billing.outstandingBalance / billing.rate).toFixed(1)))
        : '2'
    );
    setPayDate(now.toISOString().slice(0, 10));
    setPayTime(now.toTimeString().slice(0, 5));
    setPayNote('');
  }

  function submitInlinePayment(e: React.FormEvent, stu: Student) {
    e.preventDefault();
    const amount = Number(payAmount);
    const hours = Number(payHours) || 0;
    if (!Number.isFinite(amount) || amount <= 0) return;
    onRecordStudentPayment({
      studentId: stu.id,
      instructorId: stu.instructorId,
      amount,
      hours,
      date: payDate || new Date().toISOString().slice(0, 10),
      time: payTime || new Date().toTimeString().slice(0, 5),
      description:
        sanitizeInput(payNote, 120).trim() ||
        `Lesson balance payment — ${stu.name}${hours > 0 ? ` (${hours}h)` : ''}`,
      status: 'Paid',
    });
    setPayingStudentId(null);
  }

  function buildWhatsAppPayUrl(stu: Student): string {
    const billing = getStudentBilling(stu);
    const digits = stu.phone.replace(/\D/g, '');
    const waPhone = digits.startsWith('07') && digits.length === 11 ? `44${digits.slice(1)}` : digits;
    const text = `Hi ${stu.name}, friendly payment reminder from IGNITE DRIVING ACADEMY: you have paid £${billing.amountPaid.toFixed(2)} (${billing.paidHours}h) out of £${billing.expectedTotal.toFixed(2)} (${stu.hoursBooked}h booked at £${billing.rate}/hr). Outstanding balance: £${billing.outstandingBalance.toFixed(2)}. Please settle before your next lesson or call/WhatsApp ${settings.phoneNumber}. Thank you!`;
    return waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  }

  function buildWhatsAppReviewInviteUrl(stu: Student): string {
    const digits = stu.phone.replace(/\D/g, '');
    const waPhone = digits.startsWith('07') && digits.length === 11 ? `44${digits.slice(1)}` : digits;
    const text = `Hi ${stu.name}! Huge congratulations from Mohammed Farukh Khan & IGNITE DRIVING ACADEMY on your driving progress! Whenever you are ready after your test, we'd love a quick Google review so local Coventry learners can find us: ${settings.googleReviewsUrl}`;
    return waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(text)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  }

  function handleCreateDvla(e: React.FormEvent) {
    e.preventDefault();
    const studentName = sanitizeInput(newDvlaName, 80).trim();
    const provisionalNumber = sanitizeInput(newDvlaLicence, 20).toUpperCase().replace(/\s+/g, '');
    if (!studentName || provisionalNumber.length < 8) return;
    onAddDvlaCandidate({
      studentName,
      provisionalNumber,
      theoryStatus: 'Booked',
      practicalDate: sanitizeInput(newDvlaDate, 20) || 'Pending Theory',
      testCentre: sanitizeInput(newDvlaCentre, 80) || 'Coventry DTC (Bayton Road)',
      feeAmount: 62,
      feeReceipt: `DVSA-${Date.now().toString().slice(-8)}`,
      reminderSent: false,
    });
    setNewDvlaName('');
    setNewDvlaLicence('');
    setShowAddDvla(false);
  }

  function exportStudentProgressPdf() {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 39, 111);
    doc.text('Ignite Driving Academy', 40, 50);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Student Progress & Readiness Report · Generated ${new Date().toLocaleDateString('en-GB')}`,
      40,
      68
    );

    let y = 104;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Learner', 40, y);
    doc.text('Transmission', 175, y);
    doc.text('Instructor', 255, y);
    doc.text('Hours', 360, y);
    doc.text('Attendance', 420, y);
    doc.text('Readiness', 490, y);
    y += 8;
    doc.setDrawColor(203, 213, 225);
    doc.line(40, y, 555, y);
    y += 18;

    doc.setFont('helvetica', 'normal');
    students.forEach((stu) => {
      if (y > 760) {
        doc.addPage();
        y = 50;
      }
      const instName = instructorMap.get(stu.instructorId)?.name || 'Unassigned';
      doc.text(stu.name.slice(0, 26), 40, y);
      doc.text(stu.transmission, 175, y);
      doc.text(instName.slice(0, 20), 255, y);
      doc.text(`${stu.hoursCompleted}/${stu.hoursBooked}h`, 360, y);
      doc.text(`${stu.attendanceRate}%`, 420, y);
      doc.text(`${stu.readinessScore}%`, 490, y);
      y += 22;
    });

    doc.save('ignite-student-progress-report.pdf');
  }

  function exportPayrollCsv() {
    downloadCsv(
      'ignite-payroll-report.csv',
      ['Instructor', 'ADI Badge', 'Hours', 'Rate (£)', 'Gross (£)', 'PAYE Tax (£)', 'Employee NI (£)', 'Net Pay (£)', 'Status'],
      payrollRows.map(({ inst, calc }) => [
        inst.name,
        inst.adiBadge,
        inst.hoursThisMonth,
        inst.hourlyRate.toFixed(2),
        calc.gross.toFixed(2),
        calc.payeTax.toFixed(2),
        calc.nationalInsurance.toFixed(2),
        calc.netPay.toFixed(2),
        inst.payrollStatus,
      ])
    );
  }

  function exportLedgerCsv() {
    downloadCsv(
      'ignite-finance-revenue-ledger.csv',
      ['Date', 'Time', 'Year', 'Instructor', 'Learner', 'Hours', 'Reference', 'Description', 'Category', 'Type', 'Amount (£)', 'Status'],
      finances.map((f) => [
        f.date,
        f.time || '09:00',
        f.date.slice(0, 4),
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

  function exportInstructorMetricsCsv() {
    downloadCsv(
      'ignite-instructor-performance.csv',
      ['Instructor', 'Grade', 'ADI Badge', 'Zones', 'Hours Logged', 'Pass Rate (%)', 'Rating'],
      instructors.map((i) => [
        i.name,
        i.grade,
        i.adiBadge,
        i.zones,
        i.hoursThisMonth,
        i.passRate,
        i.rating.toFixed(1),
      ])
    );
  }

  function toggleRuleChannel(rule: NotificationRule, channel: PushPlatform) {
    const exists = rule.channels.includes(channel);
    const next = exists
      ? rule.channels.filter((c) => c !== channel)
      : [...rule.channels, channel];
    if (next.length === 0) return;
    onUpdateRule(rule.id, { channels: next });
  }

  const subNav = (
    <div className="space-y-0.5">
      <p className="px-3 pb-1.5 text-xs font-medium text-slate-400">Modules</p>
      {MODULE_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeTab(item.id)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              active
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            {item.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <WorkspaceShell
      activeView="operations"
      breadcrumb={`Operations / ${activeLabel}`}
      unreadCount={unreadCount}
      onNavigate={onNavigate}
      onLockStaff={onLockStaff}
      onOpenNotifications={onOpenNotifications}
      subNav={subNav}
    >
      {/* Mobile quick module switcher */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-4 mb-4 border-b border-slate-200">
        {MODULE_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-[#1B43B8] text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 1. STUDENT MANAGEMENT */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Student Management</h1>
              <p className="text-sm text-slate-600 mt-1">
                Register learners, assign DVSA Approved Driving Instructors (ADI), and monitor attendance and syllabus progress.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddStudent((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Register Learner
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {[
              { label: 'Total amount paid', value: `£${totalStudentPaid.toFixed(2)}`, tone: 'text-emerald-700' },
              { label: 'Expected (booked hours)', value: `£${totalStudentExpected.toFixed(2)}`, tone: 'text-slate-900' },
              {
                label: 'Outstanding balance',
                value: `£${totalStudentOutstanding.toFixed(2)}`,
                tone: totalStudentOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700',
              },
              {
                label: 'Hours / pay mismatches',
                value: `${flaggedStudents.length} learner${flaggedStudents.length === 1 ? '' : 's'}`,
                tone: flaggedStudents.length > 0 ? 'text-[#B47100]' : 'text-emerald-700',
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white p-4 sm:p-5">
                <p className="text-xs text-slate-500">{kpi.label}</p>
                <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${kpi.tone}`}>{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Automatic Outstanding Balance & Hours Mismatch Alert Banner */}
          {flaggedStudents.length > 0 && (
            <div className="bg-rose-50 border border-rose-300 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-rose-950">
                    Outstanding Balance Alert: {flaggedStudents.length} learner{flaggedStudents.length === 1 ? '' : 's'} do not match booked/driven hours (£{totalStudentOutstanding.toFixed(2)} total due)
                  </p>
                  <p className="text-xs text-rose-800">
                    {flaggedStudents
                      .map((s) => {
                        const b = getStudentBilling(s);
                        if (b.unpaidCompletedHours > 0) {
                          return `${s.name}: £${b.outstandingBalance.toFixed(2)} due (${b.unpaidCompletedHours}h driven unpaid)`;
                        }
                        if (b.outstandingBalance > 0) {
                          return `${s.name}: £${b.outstandingBalance.toFixed(2)} due (${b.paidHours}/${s.hoursBooked}h paid)`;
                        }
                        return `${s.name}: +£${b.overpaidCredit.toFixed(2)} credit`;
                      })
                      .join(' · ')}
                  </p>
                  {bulkRemindedNote && (
                    <p className="text-xs font-semibold text-emerald-800 pt-1">{bulkRemindedNote}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'Due' ? 'All' : 'Due')}
                  className="px-3 py-2 text-xs font-semibold text-rose-900 bg-white border border-rose-300 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                >
                  {statusFilter === 'Due' ? 'Show All' : 'Filter Mismatches'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const owing = flaggedStudents.filter((s) => getStudentBilling(s).outstandingBalance > 0);
                    owing.forEach((s) => onSendPaymentReminder(s));
                    setBulkRemindedNote(
                      `Sent payment reminders to ${owing.length} learner${owing.length === 1 ? '' : 's'}.`
                    );
                    window.setTimeout(() => setBulkRemindedNote(null), 4000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Send All Payment Reminders
                </button>
              </div>
            </div>
          )}

          {showAddStudent && (
            <form
              onSubmit={handleCreateStudent}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <input
                type="text"
                placeholder="Full name"
                value={newStuName}
                onChange={(e) => setNewStuName(e.target.value)}
                required
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                placeholder="Email address"
                value={newStuEmail}
                onChange={(e) => setNewStuEmail(e.target.value)}
                required
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="UK phone"
                value={newStuPhone}
                onChange={(e) => setNewStuPhone(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Postcode (e.g. CV1 2GT)"
                value={newStuPostcode}
                onChange={(e) => setNewStuPostcode(e.target.value)}
                className="px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
              <select
                value={newStuTrans}
                onChange={(e) => setNewStuTrans(e.target.value as TransmissionType)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="Manual">Manual</option>
                <option value="Automatic">Automatic</option>
                <option value="Intensive">Intensive</option>
              </select>
              <select
                value={newStuInst}
                onChange={(e) => setNewStuInst(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Hours booked</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={newStuHoursBooked}
                  onChange={(e) => setNewStuHoursBooked(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Rate (£/hr)</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={newStuRate}
                  onChange={(e) => setNewStuRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Amount paid (£) · Expected £{((Number(newStuHoursBooked) || 0) * (Number(newStuRate) || 0)).toFixed(2)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newStuAmountPaid}
                  onChange={(e) => setNewStuAmountPaid(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              {stuError && <p className="sm:col-span-2 lg:col-span-3 text-xs text-red-700">{stuError}</p>}
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStudent(false)}
                  className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  Save Learner
                </button>
              </div>
            </form>
          )}

          {lastRegisteredTerms && (() => {
            const termsUrl = `${window.location.origin}/?policy=terms`;
            const rawDigits = lastRegisteredTerms.phone.replace(/\D/g, '');
            const waDigits = rawDigits.startsWith('0') ? `44${rawDigits.slice(1)}` : rawDigits;
            const subject = `Welcome to Ignite Driving Academy — Terms & Conditions`;
            const msg = `Hi ${lastRegisteredTerms.name},\n\nWelcome to IGNITE DRIVING ACADEMY! Please read our Terms & Conditions (including our 24-hour cancellation policy — if unable to notify us at least 24 hours before your lesson, you will be charged for the full duration of the lesson):\n${termsUrl}\n\nTo rearrange or ask anything, call or msg on ${settings.phoneNumber} direct or on WhatsApp.\nCredit card charges may apply for all payment methods.`;
            return (
              <div className="bg-[#EEF2FC] border border-[#1B43B8]/35 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="text-xs text-[#0F276F]">
                  <p className="font-bold">
                    {lastRegisteredTerms.name} registered — send Terms &amp; Conditions link
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Includes the 24-hour cancellation policy &amp; direct contact ({settings.phoneNumber}).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`mailto:${encodeURIComponent(lastRegisteredTerms.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                  >
                    Email Link
                  </a>
                  <a
                    href={`https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg"
                  >
                    WhatsApp Link
                  </a>
                  <a
                    href={`sms:${encodeURIComponent(lastRegisteredTerms.phone)}?body=${encodeURIComponent(msg)}`}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F276F] hover:bg-slate-800 rounded-lg"
                  >
                    SMS Link
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(termsUrl);
                      setCopiedTermsLink(true);
                      window.setTimeout(() => setCopiedTermsLink(false), 2000);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    {copiedTermsLink ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastRegisteredTerms(null)}
                    className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search learner or postcode…"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/75 rounded-lg self-start sm:self-auto">
              {(
                [
                  { id: 'All', label: 'All' },
                  { id: 'Due', label: `Mismatches (${flaggedStudents.length})` },
                  { id: 'Active', label: 'Active' },
                  { id: 'Test Ready', label: 'Test Ready' },
                  { id: 'Paused', label: 'Paused' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    statusFilter === st.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[980px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Learner</th>
                  <th className="py-3 px-4 font-medium">Instructor</th>
                  <th className="py-3 px-4 font-medium text-right">Hours (Done / Booked)</th>
                  <th className="py-3 px-4 font-medium text-right">Total Paid</th>
                  <th className="py-3 px-4 font-medium text-right">Expected</th>
                  <th className="py-3 px-4 font-medium text-right">Balance &amp; Match</th>
                  <th className="py-3 px-4 font-medium text-right">DVSA 27</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No learners match that filter.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((stu) => {
                    const billing = getStudentBilling(stu);
                    const skillStats = calculateDvsaProgress(stu.dvsaSkills);
                    const isPaying = payingStudentId === stu.id;
                    return (
                      <tr
                        key={stu.id}
                        className={billing.hasMismatch ? 'bg-rose-50/35 hover:bg-rose-50/60' : 'hover:bg-slate-50/80'}
                      >
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{stu.name}</p>
                          <p className="text-xs text-slate-500">
                            <span className="font-mono">{stu.postcode}</span> · {stu.transmission} ·{' '}
                            <span
                              className={
                                stu.status === 'Test Ready'
                                  ? 'text-emerald-700 font-medium'
                                  : stu.status === 'Paused'
                                    ? 'text-slate-500'
                                    : 'text-[#1B43B8]'
                              }
                            >
                              {stu.status}
                            </span>
                          </p>
                          {stu.lastPaymentReminderAt && (
                            <p className="text-[10px] font-mono text-amber-800 mt-0.5">
                              Reminded: {stu.lastPaymentReminderAt}
                            </p>
                          )}
                          {isPaying && (
                            <form
                              onSubmit={(e) => submitInlinePayment(e, stu)}
                              className="mt-2.5 p-2.5 bg-white border border-[#1B43B8]/40 rounded-lg space-y-2 w-full sm:min-w-[260px]"
                            >
                              <p className="text-[11px] font-semibold text-[#0F276F]">
                                Record payment for {stu.name}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  required
                                  value={payAmount}
                                  onChange={(e) => setPayAmount(e.target.value)}
                                  placeholder="Amount (£)"
                                  className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                                />
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={payHours}
                                  onChange={(e) => setPayHours(e.target.value)}
                                  placeholder="Hours"
                                  className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                                />
                                <input
                                  type="date"
                                  value={payDate}
                                  onChange={(e) => setPayDate(e.target.value)}
                                  className="px-2 py-1 text-[11px] font-mono border border-slate-300 rounded"
                                />
                                <input
                                  type="time"
                                  value={payTime}
                                  onChange={(e) => setPayTime(e.target.value)}
                                  className="px-2 py-1 text-[11px] font-mono border border-slate-300 rounded"
                                />
                              </div>
                              <input
                                type="text"
                                value={payNote}
                                onChange={(e) => setPayNote(e.target.value)}
                                placeholder="Note (optional, e.g. Bank transfer)"
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setPayingStudentId(null)}
                                  className="px-2 py-1 text-[11px] text-slate-600"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                                >
                                  Save £{Number(payAmount || 0).toFixed(2)}
                                </button>
                              </div>
                            </form>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Assign instructor for ${stu.name}`}
                            value={stu.instructorId}
                            onChange={(e) => onUpdateStudent(stu.id, { instructorId: e.target.value })}
                            className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1"
                          >
                            {instructors.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-right">
                          <p className="text-slate-900 font-medium">
                            {stu.hoursCompleted}/{stu.hoursBooked}h
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {billing.paidHours}h paid · £{billing.rate}/hr
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold tabular-nums text-right text-emerald-700">
                          £{billing.amountPaid.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-slate-700">
                          £{billing.expectedTotal.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {billing.outstandingBalance > 0 ? (
                            <span className="inline-flex flex-col items-end text-rose-700 font-bold">
                              <span>£{billing.outstandingBalance.toFixed(2)} due</span>
                              <span className="text-[10px] font-medium">
                                {billing.unpaidCompletedHours > 0
                                  ? `${billing.unpaidCompletedHours}h driven unpaid!`
                                  : `${(stu.hoursBooked - billing.paidHours).toFixed(1)}h unpaid`}
                              </span>
                            </span>
                          ) : billing.overpaidCredit > 0 ? (
                            <span className="text-[#1B43B8] font-semibold">
                              +£{billing.overpaidCredit.toFixed(2)} credit
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Matched
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSkillsStudentId(stu.id);
                              onChangeTab('skills');
                            }}
                            className="font-mono text-xs font-semibold tabular-nums text-[#1B43B8] hover:underline whitespace-nowrap"
                          >
                            {skillStats.independentCount}/27 ({skillStats.percent}%)
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => (isPaying ? setPayingStudentId(null) : openPayDrawer(stu))}
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded whitespace-nowrap"
                            >
                              + Pay
                            </button>
                            {billing.outstandingBalance > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSendPaymentReminder(stu)}
                                  className="px-2 py-1 text-[11px] font-semibold text-rose-800 bg-rose-100 hover:bg-rose-200 rounded whitespace-nowrap"
                                >
                                  Remind
                                </button>
                                <a
                                  href={buildWhatsAppPayUrl(stu)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`WhatsApp payment reminder to ${stu.name}`}
                                  aria-label={`WhatsApp payment reminder to ${stu.name}`}
                                  className="p-1 text-white bg-[#1FAF38] hover:bg-[#19912E] rounded inline-flex"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const nextHours = stu.hoursCompleted + 2;
                                const nextBooked = Math.max(stu.hoursBooked, nextHours);
                                const nextBilling = getStudentBilling({
                                  ...stu,
                                  hoursCompleted: nextHours,
                                  hoursBooked: nextBooked,
                                });
                                onUpdateStudent(stu.id, {
                                  hoursCompleted: nextHours,
                                  hoursBooked: nextBooked,
                                });
                                if (nextBilling.outstandingBalance > 0) {
                                  onBalanceMismatchAlert(
                                    { ...stu, hoursBooked: nextBooked, hoursCompleted: nextHours },
                                    nextBilling.outstandingBalance,
                                    nextBilling.unpaidCompletedHours
                                  );
                                }
                              }}
                              className="text-[11px] font-medium text-[#1B43B8] hover:underline whitespace-nowrap px-1"
                            >
                              +2h
                            </button>
                            <a
                              href={buildWhatsAppReviewInviteUrl(stu)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Send Google Review invite to ${stu.name}`}
                              aria-label={`Send Google Review invite to ${stu.name}`}
                              className="px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded whitespace-nowrap"
                            >
                              ★ Review Invite
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Private Admin-Only Stripe Fee & Net Payout Calculator */}
          <StripeFeeCalculatorCard />

          {/* Online Checkout Bookings Queue (Server SQLite) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Online Checkout Bookings ({serverBookings.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Persisted in SQLite. Stripe Webhook marks paid bookings automatically; staff can confirm slots or verify 10% student ID on blocks.
                </p>
              </div>
              {onRefreshWorkspace && (
                <button
                  type="button"
                  onClick={() => void onRefreshWorkspace()}
                  className="px-3 py-1.5 text-xs font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded-lg hover:bg-[#EEF2FC]"
                >
                  Refresh Bookings
                </button>
              )}
            </div>
            {bankEmailNotice && (
              <div
                className={`mx-5 mt-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                  bankEmailNotice.sent
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-sky-50 border-sky-200 text-sky-950'
                }`}
              >
                <span>{bankEmailNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setBankEmailNotice(null)}
                  className="text-[11px] underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            {serverBookings.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No online checkout bookings yet. New learner bookings from checkout appear here automatically.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[900px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Reference &amp; Date</th>
                      <th className="py-2.5 px-4 font-medium">Learner</th>
                      <th className="py-2.5 px-4 font-medium">Package</th>
                      <th className="py-2.5 px-4 font-medium text-right">Total</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {serverBookings.map((b) => {
                      const isBlock =
                        b.packageId === 'block5' || b.packageId === 'block10' || b.packageId === 'block20';
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4 font-mono">
                            <p className="font-semibold text-slate-900">{b.id}</p>
                            <p className="text-[11px] text-slate-500">
                              Start: {b.lessonDate || 'TBC'}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{b.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {b.postcode} · {b.phone} · {b.email}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{b.packageLabel}</p>
                            <p className="text-[11px] text-slate-500">
                              {b.transmission} · {b.paymentMethod === 'stripe_checkout' ? 'Stripe Checkout' : 'Direct / Upfront'}
                              {b.studentVerified ? ' · Student -10% verified' : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {(() => {
                              const internal = calculatePaymentBreakdown(b.amountPence, b.paymentMethod);
                              return (
                                <>
                                  <p className="font-semibold text-slate-900">
                                    £{(b.amountPence / 100).toFixed(2)}
                                  </p>
                                  {b.paymentMethod === 'stripe_checkout' ? (
                                    <p className="text-[10px] text-rose-700">
                                      Fee −£{internal.estimatedStripeFeeGbp.toFixed(2)} · Net £{internal.estimatedNetGbp.toFixed(2)}
                                    </p>
                                  ) : (
                                    <p className="text-[10px] text-emerald-700">
                                      Bank £0 fee · Net £{(b.amountPence / 100).toFixed(2)}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded font-mono text-[11px] uppercase border ${
                                b.status === 'paid' || b.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : b.status === 'confirmed'
                                    ? 'bg-[#EEF2FC] text-[#1B43B8] border-[#1B43B8]/25'
                                    : b.status === 'cancelled'
                                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const feePence = b.cardFeePence ?? 0;
                                  const subPence = b.subtotalPence ?? Math.max(0, b.amountPence - feePence);
                                  const basePence = subPence + b.discountPence;
                                  const text = formatAdminCopyText(
                                    {
                                      id: b.id,
                                      studentName: b.name,
                                      email: b.email,
                                      phone: b.phone,
                                      postcode: b.postcode,
                                      pickupAddress: b.pickupAddress,
                                      transmission: b.transmission,
                                      packageLabel: b.packageLabel,
                                      hours: b.hours,
                                      lessonDate: b.lessonDate || 'TBC',
                                      lessonTime: b.lessonTime,
                                      basePrice: Number((basePence / 100).toFixed(2)),
                                      discountAmount: Number((b.discountPence / 100).toFixed(2)),
                                      subtotalAmount: Number((subPence / 100).toFixed(2)),
                                      cardFeeAmount: Number((feePence / 100).toFixed(2)),
                                      totalAmount: Number((b.amountPence / 100).toFixed(2)),
                                      paymentMethod: b.paymentMethod,
                                      status: b.status,
                                      createdAt: b.createdAt,
                                    },
                                    settings.phoneNumber
                                  );
                                  void navigator.clipboard?.writeText(text);
                                  setCopiedBookingId(b.id);
                                  window.setTimeout(() => setCopiedBookingId(null), 1800);
                                }}
                                title={`Copy full admin receipt (${STRIPE_FEE_LABEL} breakdown · ${formatMoneyGbp(b.amountPence / 100)})`}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                              >
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                {copiedBookingId === b.id ? 'Copied' : 'Copy Receipt'}
                              </button>
                              {onUpdateBookingStatus && b.status !== 'confirmed' && b.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await onUpdateBookingStatus(b.id, 'confirmed');
                                    if (res && typeof res === 'object' && res.message) {
                                      setBankEmailNotice({
                                        sent: Boolean(res.sent),
                                        text: res.message,
                                      });
                                    }
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-[#1B43B8] bg-[#EEF2FC] hover:bg-[#DFE7FA] rounded"
                                >
                                  Confirm
                                </button>
                              )}
                              {b.status === 'confirmed' && (
                                <>
                                  {onSendBankDetails && (
                                    <button
                                      type="button"
                                      disabled={sendingBankId === b.id}
                                      onClick={async () => {
                                        setSendingBankId(b.id);
                                        try {
                                          const res = await onSendBankDetails(b.id);
                                          if (res && typeof res === 'object' && res.message) {
                                            setBankEmailNotice({
                                              sent: Boolean(res.sent),
                                              text: res.message,
                                            });
                                          }
                                        } finally {
                                          setSendingBankId(null);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1B43B8] bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded disabled:opacity-60"
                                    >
                                      <Mail className="w-3 h-3" aria-hidden="true" />
                                      {sendingBankId === b.id ? 'Sending…' : 'Email Bank'}
                                    </button>
                                  )}
                                  <a
                                    href={(() => {
                                      const digits = String(b.phone || '').replace(/\D/g, '');
                                      const waPhone = digits.startsWith('0')
                                        ? `44${digits.slice(1)}`
                                        : digits;
                                      const acctName =
                                        settings.bankAccountName?.trim() ||
                                        'Mohammed Farukh Khan trading as Ignite Driving Academy';
                                      const sortCode = settings.bankSortCode?.trim() || '[Add Sort Code in Admin]';
                                      const acctNo = settings.bankAccountNumber?.trim() || '[Add Account Number in Admin]';
                                      const refHint =
                                        settings.bankReferenceHint?.trim() ||
                                        'Please use your full name as the payment reference so we can match your payment to your booking.';
                                      const text = [
                                        `Hi ${b.name},`,
                                        `Your lesson slot (${b.id}) is confirmed! Please pay *£${(b.amountPence / 100).toFixed(2)}* upfront via Bank Transfer (No Fee):`,
                                        `• Account Name: ${acctName}`,
                                        `• Sort Code: ${sortCode}`,
                                        `• Account Number: ${acctNo}`,
                                        `• Reference: ${b.id} — ${refHint}`,
                                        '',
                                        `Questions? ${settings.phoneNumber} · ${settings.businessEmail || 'ignitedrivingacademyy@gmail.com'}`,
                                      ].join('\n');
                                      return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
                                    })()}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded"
                                  >
                                    <MessageCircle className="w-3 h-3" aria-hidden="true" />
                                    WhatsApp Bank
                                  </a>
                                </>
                              )}
                              {onUpdateBookingStatus && b.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdateBookingStatus(b.id, 'completed')}
                                  className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded"
                                >
                                  Complete
                                </button>
                              )}
                              {onVerifyBookingStudent && isBlock && !b.studentVerified && (
                                <button
                                  type="button"
                                  onClick={() => void onVerifyBookingStudent(b.id)}
                                  className="px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded"
                                >
                                  Verify -10%
                                </button>
                              )}
                              {onUpdateBookingStatus && b.status !== 'cancelled' && b.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdateBookingStatus(b.id, 'cancelled')}
                                  className="px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 rounded"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 1B. AI DVSA 27 SKILLS & TOPICS TRACKER */}
      {activeTab === 'skills' && (
        <DvsaSkillsTracker
          students={students}
          instructors={instructors}
          selectedStudentId={skillsStudentId}
          onSelectStudentId={setSkillsStudentId}
          onUpdateStudent={onUpdateStudent}
          onSendLearnerFeedback={onSendSkillsFeedback}
          settings={settings}
        />
      )}

      {/* 2. PAYROLL & EMPLOYEE MANAGEMENT */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Payroll &amp; Employee Management
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Automated UK PAYE income tax and Class 1 National Insurance deductions calculated live from logged instructor hours.
              </p>
            </div>
            <button
              type="button"
              onClick={exportPayrollCsv}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap self-start sm:self-auto"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Export Payroll CSV
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {[
              { label: 'Gross payroll', value: `£${payrollTotals.gross.toFixed(2)}` },
              { label: 'PAYE tax withheld', value: `£${payrollTotals.tax.toFixed(2)}` },
              { label: 'Employee NI (8%)', value: `£${payrollTotals.ni.toFixed(2)}` },
              { label: 'Total net payouts', value: `£${payrollTotals.net.toFixed(2)}` },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white p-4 sm:p-5">
                <p className="text-xs text-slate-500">{kpi.label}</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Instructor</th>
                  <th className="py-3 px-4 font-medium text-right">Hours</th>
                  <th className="py-3 px-4 font-medium text-right">Rate</th>
                  <th className="py-3 px-4 font-medium text-right">Gross</th>
                  <th className="py-3 px-4 font-medium text-right">PAYE</th>
                  <th className="py-3 px-4 font-medium text-right">NI</th>
                  <th className="py-3 px-4 font-medium text-right">Net Payout</th>
                  <th className="py-3 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payrollRows.map(({ inst, calc }) => (
                  <tr key={inst.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{inst.name}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {inst.adiBadge} · {inst.grade}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <input
                        type="number"
                        min={0}
                        max={260}
                        aria-label={`Monthly hours for ${inst.name}`}
                        value={inst.hoursThisMonth}
                        onChange={(e) =>
                          onUpdateInstructor(inst.id, {
                            hoursThisMonth: Math.max(0, Math.min(260, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-20 px-2 py-1 text-right font-mono text-xs tabular-nums border border-slate-300 rounded-md"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      £{inst.hourlyRate}/h
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      £{calc.gross.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      −£{calc.payeTax.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      −£{calc.nationalInsurance.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      £{calc.netPay.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateInstructor(inst.id, {
                            payrollStatus:
                              inst.payrollStatus === 'Pending'
                                ? 'Approved'
                                : inst.payrollStatus === 'Approved'
                                  ? 'Paid'
                                  : 'Pending',
                          })
                        }
                        className={`text-xs font-medium hover:underline whitespace-nowrap ${
                          inst.payrollStatus === 'Paid'
                            ? 'text-emerald-700'
                            : inst.payrollStatus === 'Approved'
                              ? 'text-[#1B43B8]'
                              : 'text-[#B47100]'
                        }`}
                      >
                        {inst.payrollStatus}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. FINANCIAL TRACKING & INSTRUCTOR REVENUE */}
      {activeTab === 'finance' && (
        <FinanceRevenueModule
          finances={finances}
          instructors={instructors}
          students={students}
          onAddFinance={onAddFinance}
          onToggleFinanceStatus={onToggleFinanceStatus}
          onRecordStudentPayment={onRecordStudentPayment}
        />
      )}

      {/* 4. DVLA CANDIDATE MANAGEMENT */}
      {activeTab === 'dvla' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                DVLA Candidate Management
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Track provisional licence numbers, theory pass results, practical exam dates, DVSA fee receipts, and push reminders.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddDvla((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Candidate
            </button>
          </div>

          {showAddDvla && (
            <form
              onSubmit={handleCreateDvla}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <input
                type="text"
                placeholder="Candidate full name"
                required
                value={newDvlaName}
                onChange={(e) => setNewDvlaName(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Provisional licence no."
                required
                value={newDvlaLicence}
                onChange={(e) => setNewDvlaLicence(e.target.value)}
                className="px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
              <input
                type="date"
                value={newDvlaDate}
                onChange={(e) => setNewDvlaDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Test centre"
                value={newDvlaCentre}
                onChange={(e) => setNewDvlaCentre(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddDvla(false)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  Save Candidate
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Candidate</th>
                  <th className="py-3 px-4 font-medium">Provisional Licence</th>
                  <th className="py-3 px-4 font-medium">Theory Status</th>
                  <th className="py-3 px-4 font-medium">Practical Date &amp; Centre</th>
                  <th className="py-3 px-4 font-medium">Fee Receipt</th>
                  <th className="py-3 px-4 font-medium text-right">Reminder</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dvlaCandidates.map((cand) => (
                  <tr key={cand.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-medium text-slate-900">{cand.studentName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {cand.provisionalNumber}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Theory status for ${cand.studentName}`}
                        value={cand.theoryStatus}
                        onChange={(e) =>
                          onUpdateDvlaCandidate(cand.id, {
                            theoryStatus: e.target.value as DvlaCandidate['theoryStatus'],
                          })
                        }
                        className={`text-xs font-medium bg-transparent border border-slate-200 rounded-md px-2 py-1 ${
                          cand.theoryStatus === 'Passed'
                            ? 'text-emerald-700'
                            : cand.theoryStatus === 'Booked'
                              ? 'text-[#1B43B8]'
                              : 'text-[#B47100]'
                        }`}
                      >
                        <option value="Passed">Passed</option>
                        <option value="Booked">Booked</option>
                        <option value="Preparing">Preparing</option>
                      </select>
                      {cand.theoryScore && (
                        <p className="text-xs font-mono text-slate-400 mt-0.5">{cand.theoryScore}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs tabular-nums text-slate-900">
                        {cand.practicalDate}
                      </p>
                      <p className="text-xs text-slate-500">{cand.testCentre}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      £{cand.feeAmount} · {cand.feeReceipt}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSendDvlaReminder(cand)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B43B8] hover:underline whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        {cand.reminderSent ? 'Resend push' : 'Send reminder'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. CUSTOMIZABLE REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Customizable Reports</h1>
            <p className="text-sm text-slate-600 mt-1">
              Download formatted PDF progress summaries and sanitized CSV exports directly from live academy records.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <FileText className="w-5 h-5 text-[#1B43B8] mb-3" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">Student Progress PDF</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Branded A4 PDF containing {students.length} learners, assigned instructors, hours logged, attendance, and readiness scores.
                </p>
              </div>
              <button
                type="button"
                onClick={exportStudentProgressPdf}
                className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-4 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download PDF
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <FileSpreadsheet className="w-5 h-5 text-[#1B43B8] mb-3" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">Monthly P&amp;L CSV</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Accounting-ready ledger of {finances.length} income &amp; expense transactions with formula-safe escaping.
                </p>
              </div>
              <button
                type="button"
                onClick={exportLedgerCsv}
                className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-4 text-sm font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download P&amp;L CSV
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <SlidersHorizontal className="w-5 h-5 text-[#1B43B8] mb-3" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">Instructor Performance</h2>
                <p className="text-sm text-slate-600 mt-1">
                  First-time pass rates, monthly hours, zones, and learner ratings for {instructors.length} ADIs.
                </p>
              </div>
              <button
                type="button"
                onClick={exportInstructorMetricsCsv}
                className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-4 text-sm font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download Metrics CSV
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Instructor Performance Breakdown</h3>
            </div>
            <table className="w-full text-left text-sm min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Instructor</th>
                  <th className="py-3 px-4 font-medium">Zones</th>
                  <th className="py-3 px-4 font-medium text-right">Hours</th>
                  <th className="py-3 px-4 font-medium text-right">Pass Rate</th>
                  <th className="py-3 px-4 font-medium text-right">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {instructors.map((inst) => (
                  <tr key={inst.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {inst.name} · <span className="font-normal text-slate-500">{inst.grade}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{inst.zones}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-right">
                      {inst.hoursThisMonth}h
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold tabular-nums text-right text-emerald-700">
                      {inst.passRate}%
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-right">
                      {inst.rating.toFixed(1)} / 5.0
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. PUSH NOTIFICATIONS (WEB + MOBILE AUTOMATED TRIGGERS) */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Web &amp; Mobile Push Notifications
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Configure automated lesson reminders, instructor dispatch alerts, and DVLA test-date notifications across Web Push, iOS (APNs), and Android (FCM).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={onEnableWebPush}
                className="px-3.5 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {pushPermission === 'granted'
                  ? 'Browser Push: Granted'
                  : pushPermission === 'denied'
                    ? 'Browser Push: Blocked'
                    : pushPermission === 'unsupported'
                      ? 'In-App Push Mode'
                      : 'Enable Browser Push'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const sent = onScanDueAlerts();
                  setScanSummary(
                    sent > 0
                      ? `Queued ${sent} due alert${sent === 1 ? '' : 's'} from active lessons and DVLA candidates.`
                      : 'All upcoming lessons and DVLA test reminders are already up to date.'
                  );
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
              >
                Run Due Alert Check
              </button>
            </div>
          </div>

          {scanSummary && (
            <p className="text-sm text-[#0F276F] bg-[#EEF2FC] border border-[#1B43B8]/20 rounded-lg px-4 py-2.5">
              {scanSummary}
            </p>
          )}

          {/* Connected delivery channels */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            <div className="px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Connected Platforms</h2>
            </div>
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{dev.label}</p>
                  <p className="text-xs text-slate-500">
                    {dev.owner} · {dev.lastActive}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dev.enabled}
                    onChange={() => onToggleDevice(dev.id)}
                    className="w-4 h-4 accent-[#1B43B8]"
                  />
                  {dev.enabled ? 'Enabled' : 'Paused'}
                </label>
              </div>
            ))}
          </div>

          {/* Automated Trigger Rules */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Automated Trigger Rules</h2>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {notificationRules.map((rule) => (
                <div key={rule.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">{rule.name}</h3>
                        <span className="text-xs font-mono text-slate-500">{rule.triggerTiming}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{rule.description}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onSendTestPush(rule)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded-md hover:bg-[#EEF2FC] whitespace-nowrap"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                        Send test push
                      </button>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => onUpdateRule(rule.id, { enabled: e.target.checked })}
                          className="w-4 h-4 accent-[#1B43B8]"
                        />
                        Active
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                    <input
                      type="text"
                      aria-label={`Message template for ${rule.name}`}
                      value={rule.template}
                      onChange={(e) => onUpdateRule(rule.id, { template: e.target.value })}
                      className="lg:col-span-9 px-3 py-2 text-xs font-mono bg-[#F7F8FB] border border-slate-200 rounded-lg text-slate-800"
                    />
                    <div className="lg:col-span-3 flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['web', 'ios', 'android'] as PushPlatform[]).map((ch) => {
                        const active = rule.channels.includes(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => toggleRuleChannel(rule, ch)}
                            className={`flex-1 py-1 text-xs font-medium rounded-sm uppercase transition-colors ${
                              active ? 'bg-white text-[#1B43B8] shadow-xs' : 'text-slate-500'
                            }`}
                          >
                            {ch}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dispatched History */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Recent Delivery Log</h2>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
                {(['all', 'lesson', 'dispatch', 'dvla', 'booking'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPushFilter(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                      pushFilter === cat ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {notifications
                .filter((n) => pushFilter === 'all' || n.category === pushFilter)
                .slice(0, 12)
                .map((n) => (
                  <div key={n.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{n.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{n.body}</p>
                    </div>
                    <div className="text-left sm:text-right text-xs font-mono text-slate-500 shrink-0 tabular-nums">
                      <p>{n.createdAt}</p>
                      <p>{n.channels.join(' / ').toUpperCase()}</p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 7. INTERFACE SETTINGS */}
      {activeTab === 'settings' && (
        <div className="space-y-6 max-w-2xl">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Interface Settings</h1>
            <p className="text-sm text-slate-600 mt-1">
              School-wide toggles applied immediately across the public website, checkout flow, and learner alerts.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {[
              {
                key: 'studentDiscountEnabled' as const,
                title: `Promotional Offer: ${settings.discountPct}% Student Block Offer (${settings.promoCode})`,
                desc: 'Off standard Lesson Prices by default. Switch ON to display the promotional offer for verified students (Student ID / .ac.uk required, paid in full).',
              },
              {
                key: 'automatedDvlaSms' as const,
                title: 'Automated DVLA SMS & push test reminders',
                desc: 'Queues reminder prompts 14 days, 3 days, and morning-of scheduled practical exams.',
              },
              {
                key: 'autoBookingPush' as const,
                title: 'Instant booking & lesson recap push alerts',
                desc: 'Delivers confirmation alerts to connected Web, iOS, and Android channels.',
              },
              {
                key: 'showTheorySimulator' as const,
                title: 'Show interactive DVLA theory test simulator on public site',
                desc: 'Lets prospective and enrolled learners rehearse multiple-choice and hazard perception clips.',
              },
            ].map((toggle) => (
              <label
                key={toggle.key}
                className="flex items-start justify-between gap-6 p-5 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{toggle.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{toggle.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings[toggle.key]}
                  onChange={(e) =>
                    toggle.key === 'studentDiscountEnabled'
                      ? onUpdateSettings({
                          studentDiscountEnabled: e.target.checked,
                          autoApplyStudentDiscount: false,
                        })
                      : onUpdateSettings({ [toggle.key]: e.target.checked })
                  }
                  className="w-4 h-4 mt-1 accent-[#1B43B8] shrink-0"
                />
              </label>
            ))}

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Standard hourly rate (£)
                </label>
                <input
                  type="number"
                  min={25}
                  max={80}
                  value={settings.defaultHourlyRate}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultHourlyRate: Math.max(25, Math.min(80, Number(e.target.value) || 40)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mock test cadence (days)
                </label>
                <input
                  type="number"
                  min={7}
                  max={60}
                  value={settings.mockTestIntervalDays}
                  onChange={(e) =>
                    onUpdateSettings({
                      mockTestIntervalDays: Math.max(7, Math.min(60, Number(e.target.value) || 14)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}

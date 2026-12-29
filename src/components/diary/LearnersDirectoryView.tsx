import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Edit3,
  History,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import { buildWhatsAppDirectUrl } from '../../lib/whatsappDebrief';
import { getTodayLondonIso } from '../DiaryCalendarGrid';
import {
  formatDiaryStatusLabel,
  getDiaryStatusBadgeClasses,
  type DiaryInstructor,
  type DiaryLearner,
  type DiaryLesson,
} from '../../types/diarySystem';

interface LearnersDirectoryViewProps {
  learners: DiaryLearner[];
  lessons: DiaryLesson[];
  instructors: DiaryInstructor[];
  isAdmin: boolean;
  currentInstructorId: string;
  onAddLearner: (input: Omit<DiaryLearner, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateLearner: (id: string, patch: Partial<Omit<DiaryLearner, 'id' | 'createdAt'>>) => Promise<void>;
  onBookForLearner: (learner: DiaryLearner) => void;
  onSendEmailToLearner: (params: {
    learner: DiaryLearner;
    subject: string;
    message: string;
  }) => Promise<void>;
}

export function LearnersDirectoryView({
  learners,
  lessons,
  instructors,
  isAdmin,
  currentInstructorId,
  onAddLearner,
  onUpdateLearner,
  onBookForLearner,
  onSendEmailToLearner,
}: LearnersDirectoryViewProps) {
  const [nameQuery, setNameQuery] = useState('');
  const [postcodeQuery, setPostcodeQuery] = useState('');
  const [phoneQuery, setPhoneQuery] = useState('');
  const [instructorFilter, setInstructorFilter] = useState('all');

  const [learnerModal, setLearnerModal] = useState<{
    mode: 'add' | 'edit';
    learner?: DiaryLearner;
  } | null>(null);
  const [historyLearner, setHistoryLearner] = useState<DiaryLearner | null>(null);
  const [messageLearner, setMessageLearner] = useState<DiaryLearner | null>(null);

  // Add/Edit form state
  const [fullName, setFullName] = useState('');
  const [address, setAddress] = useState('');
  const [postcode, setPostcode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [transmission, setTransmission] = useState<'Manual' | 'Automatic' | 'Intensive'>('Manual');
  const [assignedInstId, setAssignedInstId] = useState(currentInstructorId);
  const [notes, setNotes] = useState('');
  const [savingLearner, setSavingLearner] = useState(false);

  // Direct message modal state
  const [msgSubject, setMsgSubject] = useState('Update from your driving instructor');
  const [msgBody, setMsgBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  const instructorMap = useMemo(() => new Map(instructors.map((i) => [i.id, i.name])), [instructors]);

  const filteredLearners = useMemo(() => {
    const nq = nameQuery.trim().toLowerCase();
    const pq = postcodeQuery.trim().toLowerCase().replace(/\s+/g, '');
    const phq = phoneQuery.trim().replace(/\D/g, '');
    return learners.filter((l) => {
      if (!isAdmin && l.instructorId !== currentInstructorId) return false;
      if (isAdmin && instructorFilter !== 'all' && l.instructorId !== instructorFilter) return false;
      if (nq && !l.fullName.toLowerCase().includes(nq)) return false;
      if (pq && !l.postcode.toLowerCase().replace(/\s+/g, '').includes(pq)) return false;
      if (phq && !l.phone.replace(/\D/g, '').includes(phq)) return false;
      return true;
    });
  }, [learners, isAdmin, currentInstructorId, instructorFilter, nameQuery, postcodeQuery, phoneQuery]);

  function openAddModal() {
    setFullName('');
    setAddress('');
    setPostcode('');
    setPhone('');
    setEmail('');
    setTransmission('Manual');
    setAssignedInstId(
      isAdmin && instructorFilter !== 'all' ? instructorFilter : currentInstructorId
    );
    setNotes('');
    setLearnerModal({ mode: 'add' });
  }

  function openEditModal(learner: DiaryLearner) {
    setFullName(learner.fullName);
    setAddress(learner.address);
    setPostcode(learner.postcode);
    setPhone(learner.phone);
    setEmail(learner.email);
    setTransmission(learner.transmission);
    setAssignedInstId(learner.instructorId);
    setNotes(learner.notes);
    setLearnerModal({ mode: 'edit', learner });
  }

  async function handleSaveLearner(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingLearner(true);
    try {
      if (learnerModal?.mode === 'edit' && learnerModal.learner) {
        await onUpdateLearner(learnerModal.learner.id, {
          fullName: fullName.trim(),
          address: address.trim(),
          postcode: postcode.trim().toUpperCase(),
          phone: phone.trim(),
          email: email.trim(),
          transmission,
          instructorId: isAdmin ? assignedInstId : currentInstructorId,
          notes: notes.trim(),
        });
      } else {
        await onAddLearner({
          fullName: fullName.trim(),
          address: address.trim(),
          postcode: postcode.trim().toUpperCase(),
          phone: phone.trim(),
          email: email.trim(),
          transmission,
          instructorId: isAdmin ? assignedInstId : currentInstructorId,
          notes: notes.trim(),
          dateAdded: getTodayLondonIso(),
        });
      }
      setLearnerModal(null);
    } finally {
      setSavingLearner(false);
    }
  }

  async function handleSendDirectEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!messageLearner || !msgBody.trim()) return;
    setSendingEmail(true);
    try {
      await onSendEmailToLearner({
        learner: messageLearner,
        subject: msgSubject.trim() || 'Driving lesson update',
        message: msgBody.trim(),
      });
      setMessageLearner(null);
      setMsgBody('');
    } finally {
      setSendingEmail(false);
    }
  }

  const historyLessons = useMemo(() => {
    if (!historyLearner) return [];
    return lessons
      .filter((l) => l.learnerId === historyLearner.id)
      .sort((a, b) => (a.date === b.date ? b.time.localeCompare(a.time) : b.date.localeCompare(a.date)));
  }, [historyLearner, lessons]);

  return (
    <div className="space-y-5">
      {/* Header & Add Learner */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Learners Directory</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAdmin
              ? `Showing ${filteredLearners.length} learners across the driving school.`
              : `Showing ${filteredLearners.length} learners assigned to your diary.`}
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Learner
        </button>
      </div>

      {/* Filter Bar */}
      <div
        className={`bg-white border border-sky-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 ${
          isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        } gap-3 shadow-xs`}
      >
        <div className="relative">
          <Search className="w-4 h-4 text-sky-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search learner by name"
            placeholder="Search by Name…"
            value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          />
        </div>
        <input
          type="text"
          aria-label="Search learner by postcode"
          placeholder="PostCode (e.g. CV1)"
          value={postcodeQuery}
          onChange={(e) => setPostcodeQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm uppercase font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
        />
        <input
          type="text"
          aria-label="Search learner by contact number"
          placeholder="Contact Number…"
          value={phoneQuery}
          onChange={(e) => setPhoneQuery(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
        />
        {isAdmin && (
          <select
            aria-label="Filter learners by instructor"
            value={instructorFilter}
            onChange={(e) => setInstructorFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          >
            <option value="all">All Instructors</option>
            {instructors.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-sky-200 rounded-2xl overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead className="bg-sky-50 border-b border-sky-200 text-xs font-bold uppercase tracking-wider text-sky-900">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Address &amp; Postcode</th>
              <th className="px-4 py-3">Contact Number</th>
              <th className="px-4 py-3">Date Added</th>
              {isAdmin && <th className="px-4 py-3">Instructor</th>}
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredLearners.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="px-4 py-8 text-center text-slate-500">
                  No learners match your search. Click <strong>+ Add Learner</strong> to create one.
                </td>
              </tr>
            ) : (
              filteredLearners.map((learner) => (
                <tr key={learner.id} className="hover:bg-sky-50/40 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900">{learner.fullName}</p>
                    <p className="text-xs text-slate-500">{learner.email || 'No email'} · {learner.transmission}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <p>{learner.address || '—'}</p>
                    <p className="text-xs font-mono font-semibold text-sky-800">{learner.postcode}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-800 whitespace-nowrap">{learner.phone}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{learner.dateAdded}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {instructorMap.get(learner.instructorId) || learner.instructorId}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(learner)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMessageLearner(learner);
                          setMsgSubject('Message from Ignite Driving Academy');
                          setMsgBody('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-lg"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Message
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryLearner(learner)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg"
                      >
                        <History className="w-3.5 h-3.5" />
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => onBookForLearner(learner)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        + Book
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {filteredLearners.length === 0 ? (
          <div className="bg-white border border-sky-200 rounded-2xl p-6 text-center text-sm text-slate-500">
            No learners found.
          </div>
        ) : (
          filteredLearners.map((learner) => (
            <div
              key={learner.id}
              className="bg-white border border-sky-200 rounded-2xl p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-bold text-slate-900">{learner.fullName}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {learner.address ? `${learner.address}, ` : ''}
                    <span className="font-mono font-semibold text-sky-800">{learner.postcode}</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-sky-600" />
                    {learner.phone}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500 shrink-0">
                  {learner.dateAdded}
                </span>
              </div>
              {isAdmin && (
                <p className="text-[11px] font-semibold text-sky-800">
                  Instructor: {instructorMap.get(learner.instructorId) || learner.instructorId}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openEditModal(learner)}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessageLearner(learner);
                    setMsgSubject('Message from Ignite Driving Academy');
                    setMsgBody('');
                  }}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Message
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryLearner(learner)}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl"
                >
                  <History className="w-3.5 h-3.5" />
                  View History
                </button>
                <button
                  type="button"
                  onClick={() => onBookForLearner(learner)}
                  className="inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-white bg-sky-600 rounded-xl"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  + Book Lesson(s)
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add / Edit Learner Modal */}
      {learnerModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
          onClick={() => setLearnerModal(null)}
        >
          <form
            onSubmit={handleSaveLearner}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-sky-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
          >
            <div className="bg-sky-600 text-white px-5 py-4 flex items-center justify-between">
              <h2 className="text-base font-bold">
                {learnerModal.mode === 'add' ? 'Add New Learner' : 'Edit Learner'}
              </h2>
              <button type="button" onClick={() => setLearnerModal(null)} aria-label="Close learner form">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Postcode</label>
                  <input
                    type="text"
                    required
                    placeholder="CV1 2GT"
                    value={postcode}
                    onChange={(e) => setPostcode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    placeholder="07700 900123"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-3`}>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Transmission</label>
                  <select
                    value={transmission}
                    onChange={(e) =>
                      setTransmission(e.target.value as 'Manual' | 'Automatic' | 'Intensive')
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  >
                    <option value="Manual">Manual</option>
                    <option value="Automatic">Automatic</option>
                    <option value="Intensive">Intensive</option>
                  </select>
                </div>
                {isAdmin && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assigned Instructor
                    </label>
                    <select
                      value={assignedInstId}
                      onChange={(e) => setAssignedInstId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                    >
                      {instructors.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLearnerModal(null)}
                className="px-4 py-2 text-xs sm:text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingLearner}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl"
              >
                {savingLearner && <Loader2 className="w-4 h-4 animate-spin" />}
                {learnerModal.mode === 'add' ? 'Create Learner' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Message Learner Modal */}
      {messageLearner && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
          onClick={() => setMessageLearner(null)}
        >
          <form
            onSubmit={handleSendDirectEmail}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-sky-200 shadow-2xl overflow-hidden"
          >
            <div className="bg-sky-600 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Message {messageLearner.fullName}</h2>
                <p className="text-xs text-sky-100">{messageLearner.email} · {messageLearner.phone}</p>
              </div>
              <button type="button" onClick={() => setMessageLearner(null)} aria-label="Close message modal">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={msgSubject}
                  onChange={(e) => setMsgSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder="Write your message for the learner…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <a
                  href={buildWhatsAppDirectUrl(
                    messageLearner.phone,
                    msgBody.trim() || `Hi ${messageLearner.fullName.split(' ')[0]}, quick message from Ignite Driving Academy.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-xl"
                >
                  <MessageCircle className="w-4 h-4" />
                  Open in WhatsApp
                </a>
                <button
                  type="submit"
                  disabled={sendingEmail || !msgBody.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl"
                >
                  {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send Email (Resend)
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Learner Lesson History Modal */}
      {historyLearner && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
          onClick={() => setHistoryLearner(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-sky-200 shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="bg-sky-600 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Lesson History — {historyLearner.fullName}</h2>
                <p className="text-xs text-sky-100">
                  {historyLessons.length} recorded {historyLessons.length === 1 ? 'lesson' : 'lessons'}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryLearner(null)} aria-label="Close history modal">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-slate-200 flex-1">
              {historyLessons.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  No lessons recorded for this learner yet.
                </p>
              ) : (
                historyLessons.map((les) => (
                  <div key={les.id} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {les.date} · {les.time} ({les.durationHours}h)
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-bold rounded-full border ${getDiaryStatusBadgeClasses(
                          les.status
                        )}`}
                      >
                        {formatDiaryStatusLabel(les.status)}
                      </span>
                    </div>
                    {(les.lessonType || les.grading) && (
                      <p className="text-xs text-sky-900 font-semibold">
                        {les.lessonType || 'Driving lesson'}
                        {les.grading ? ` · Grading: ${les.grading}` : ''}
                      </p>
                    )}
                    {(les.aiRecap || les.notes) && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {les.aiRecap || les.notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryLearner(null)}
                className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-200 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

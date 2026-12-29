import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Mail, MessageSquarePlus, Send, X } from 'lucide-react';
import type {
  AdminMessageRecord,
  DiaryInstructor,
  DiaryLearner,
  DiaryLesson,
} from '../../types/diarySystem';

interface MessageAdminModalProps {
  learners: DiaryLearner[];
  lessons: DiaryLesson[];
  onClose: () => void;
  onSend: (input: {
    subject: string;
    body: string;
    lessonId?: string | null;
    learnerId?: string | null;
  }) => Promise<void>;
}

export function MessageAdminModal({
  learners,
  lessons,
  onClose,
  onSend,
}: MessageAdminModalProps) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [learnerId, setLearnerId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    try {
      await onSend({
        subject: subject.trim() || 'Diary note for Admin',
        body: body.trim(),
        learnerId: learnerId || null,
        lessonId: lessonId || null,
      });
      onClose();
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message Admin"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-sky-200 shadow-2xl overflow-hidden"
      >
        <div className="bg-sky-600 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-5 h-5" />
            <h2 className="text-base font-bold">Message Admin</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close message admin modal">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
            <input
              type="text"
              placeholder="e.g. Need to swap my 2pm slot Friday"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link Learner (optional)
              </label>
              <select
                value={learnerId}
                onChange={(e) => setLearnerId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
              >
                <option value="">None</option>
                {learners.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link Lesson (optional)
              </label>
              <select
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
              >
                <option value="">None</option>
                {lessons.slice(0, 30).map((les) => (
                  <option key={les.id} value={les.id}>
                    {les.date} {les.time} — {les.learnerName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
            <textarea
              rows={4}
              required
              placeholder="Write your note for Admin…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-slate-600">
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !body.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send to Admin
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

interface MessagesInboxViewProps {
  messages: AdminMessageRecord[];
  instructors: DiaryInstructor[];
  learners: DiaryLearner[];
  lessons: DiaryLesson[];
  isAdmin: boolean;
  onSendMessage: (input: {
    subject: string;
    body: string;
    lessonId?: string | null;
    learnerId?: string | null;
  }) => Promise<void>;
  onReplyMessage: (id: string, reply: string, resolve: boolean) => Promise<void>;
  onToggleStatus: (id: string, nextStatus: 'unread' | 'resolved') => Promise<void>;
}

export function MessagesInboxView({
  messages,
  instructors,
  learners,
  lessons,
  isAdmin,
  onSendMessage,
  onReplyMessage,
  onToggleStatus,
}: MessagesInboxViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'resolved'>('all');
  const [instFilter, setInstFilter] = useState('all');
  const [composeOpen, setComposeOpen] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (isAdmin && instFilter !== 'all' && m.instructorId !== instFilter) return false;
      return true;
    });
  }, [messages, statusFilter, isAdmin, instFilter]);

  const unreadTotal = messages.filter((m) => m.status === 'unread').length;

  async function handleAdminReply(msgId: string) {
    const text = (replyDrafts[msgId] || '').trim();
    if (!text) return;
    setBusyId(msgId);
    try {
      await onReplyMessage(msgId, text, true);
      setReplyDrafts((prev) => ({ ...prev, [msgId]: '' }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isAdmin ? 'Admin Inbox' : 'Messages to Admin'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAdmin
              ? `Shared feed from all instructors · ${unreadTotal} unread.`
              : 'Send notes, slot swaps, or maintenance updates straight to Admin and view replies.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setComposeOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs self-start sm:self-auto"
        >
          <MessageSquarePlus className="w-4 h-4" />
          Message Admin
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-sky-200 rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5 shadow-xs">
        <div role="group" aria-label="Filter messages by status" className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
          {(['all', 'unread', 'resolved'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                statusFilter === s
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {isAdmin && (
          <select
            aria-label="Filter inbox by instructor"
            value={instFilter}
            onChange={(e) => setInstFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
          >
            <option value="all">All instructors</option>
            {instructors.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Messages Feed */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-sky-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            <Mail className="w-8 h-8 text-sky-300 mx-auto mb-2" />
            No messages match this filter yet.
          </div>
        ) : (
          filtered.map((msg) => (
            <div
              key={msg.id}
              className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs ${
                msg.status === 'unread' ? 'border-sky-400 ring-1 ring-sky-200/70' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{msg.subject}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full border ${
                        msg.status === 'resolved'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-sky-100 text-sky-900 border-sky-300'
                      }`}
                    >
                      {msg.status === 'resolved' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {msg.status === 'resolved' ? 'Resolved' : 'Unread'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    From <strong className="text-slate-800">{msg.instructorName}</strong> ·{' '}
                    {new Date(msg.createdAt).toLocaleString('en-GB', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    disabled={busyId === msg.id}
                    onClick={async () => {
                      setBusyId(msg.id);
                      try {
                        await onToggleStatus(
                          msg.id,
                          msg.status === 'resolved' ? 'unread' : 'resolved'
                        );
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      msg.status === 'resolved'
                        ? 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                        : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    {msg.status === 'resolved' ? 'Reopen' : 'Mark as Resolved'}
                  </button>
                )}
              </div>

              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{msg.body}</p>

              {msg.adminReply && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs sm:text-sm space-y-1">
                  <p className="font-bold text-sky-900">Admin Reply</p>
                  <p className="text-slate-800 whitespace-pre-line">{msg.adminReply}</p>
                </div>
              )}

              {isAdmin && (
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Write a reply (automatically marks resolved)…"
                    value={replyDrafts[msg.id] || ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={busyId === msg.id || !(replyDrafts[msg.id] || '').trim()}
                    onClick={() => void handleAdminReply(msg.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl whitespace-nowrap"
                  >
                    {busyId === msg.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Reply &amp; Resolve
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {composeOpen && (
        <MessageAdminModal
          learners={learners}
          lessons={lessons}
          onClose={() => setComposeOpen(false)}
          onSend={onSendMessage}
        />
      )}
    </div>
  );
}

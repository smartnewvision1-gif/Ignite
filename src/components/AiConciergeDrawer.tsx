import { useState, useRef, useEffect } from 'react';
import { Loader2, MessageSquare, Send, X } from 'lucide-react';
import type { SiteSettings } from '../types';
import { sanitizeInput } from '../lib/sanitize';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiConciergeDrawerProps {
  open: boolean;
  hidden?: boolean;
  onClose: () => void;
  onOpen: () => void;
  settings: SiteSettings;
}

const QUICK_PROMPTS = [
  'What are your Coventry & Warwick lesson prices?',
  'How much are your intensive courses?',
  'Tell me about the £45 taster & £90 beginner deal',
  'Can I pay in instalments or in full?',
];

export function AiConciergeDrawer({
  open,
  hidden = false,
  onClose,
  onOpen,
  settings,
}: AiConciergeDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi! I'm Alisha, your AI assistant at Ignite Driving Academy (with DVSA Approved Driving Instructor (ADI) ${settings.leadInstructorName}, serving Coventry CV1–CV6 pick-up only, Warwick & Nuneaton routes). Ask me about single lessons (£34 / £52 / £65 — 2 hrs recommended), blocks (£160 / £310 / £600 — best value per hour${settings.studentDiscountEnabled ? ` · ${settings.discountPct}% promotional offer for verified students, ID required` : ''}), intensive courses (10–40 hrs), or call ${settings.phoneNumber}.`,
    },
  ]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages, loading]);

  if (hidden) return null;

  async function sendMessage(rawText: string) {
    const text = sanitizeInput(rawText, 600).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/ai/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          promoCode: settings.promoCode,
          discountPct: settings.discountPct,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not retrieve reply.');
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.reply },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Alisha right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!open && (
        <div className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={onOpen}
            title="Ask Alisha — AI Assistant"
            aria-label="Ask Alisha AI Assistant"
            className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-white bg-[#0A1B4D] hover:bg-[#1B43B8] border-2 border-[#F2C144] shadow-[0_12px_28px_-6px_rgba(4,10,29,0.75)] transition-transform hover:scale-105"
          >
            <MessageSquare className="w-5 h-5 text-[#F2C144]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpen}
            className="px-2.5 py-0.5 rounded-md bg-[#0A1B4D]/95 hover:bg-[#1B43B8] text-[#FAE392] border border-[#F2C144]/55 text-[13px] font-bold shadow-md leading-tight whitespace-nowrap"
          >
            Ask Alisha
          </button>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-label="Ask Alisha — AI Call & Booking Assistant"
        >
          <div className="flex-1" onClick={onClose} />
          <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Ask Alisha · AI Assistant</h2>
                <p className="text-[13px] text-slate-600">
                  Bookings · {settings.phoneNumber} · DVSA exams
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Alisha assistant"
                className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-4 py-3 rounded-xl text-base leading-[1.5] ${
                      msg.role === 'user'
                        ? 'bg-[#1B43B8] text-white'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex items-center gap-2 text-[13px] text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Writing answer…
                </div>
              )}
              {error && (
                <p className="text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </div>

            <div className="px-5 pt-2.5 pb-3 border-t border-slate-100 flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q.replace('IGNITE10', settings.promoCode))}
                  className="min-h-[44px] text-[13px] font-medium text-left px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
                >
                  {q.replace('IGNITE10', settings.promoCode)}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(draft);
              }}
              className="p-4 border-t border-slate-200 flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask Alisha about prices, roundabouts, or tests…"
                aria-label="Message Alisha AI Assistant"
                className="flex-1 min-h-[44px] px-3.5 py-2.5 text-base bg-[#F7F8FB] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
              />
              <button
                type="submit"
                disabled={loading || !draft.trim()}
                aria-label="Send message"
                className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-50 text-white rounded-lg transition-colors"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

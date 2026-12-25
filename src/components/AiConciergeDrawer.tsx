import { useState, useRef, useEffect } from 'react';
import {
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SiteSettings } from '../types';
import { sanitizeInput } from '../lib/sanitize';
import { getApiUrl } from '../lib/portalConfig';
import { matchClientFaqFallback, safeReadJsonResponse } from '../lib/safeJson';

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

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_PROMPTS = [
  'What are your lesson prices & block deals?',
  'Do you pick up in my postcode (CV1–CV6)?',
  'Cancellation, 14-day refund & payment rules?',
  'Explain the Bayton Road practical test & Show Me / Tell Me',
];

export function AiConciergeDrawer({
  open,
  hidden = false,
  onClose,
  onOpen,
  settings,
}: AiConciergeDrawerProps) {
  const buildWelcomeMessage = (): ChatMessage => ({
    id: 'welcome',
    role: 'assistant',
    text: `Hi! I'm Alisha, the AI assistant for Ignite Driving Academy in Coventry (led by DVSA Approved Driving Instructor ${settings.leadInstructorName}, ${settings.googleRating.toFixed(1)}★ across ${settings.googleReviewCount} Google reviews). Ask me by typing or tap the mic button to talk!`,
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [buildWelcomeMessage()]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState<'off' | 'browser' | 'gemini'>('off');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const latestMsgRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const phoneDigits = (settings.phoneNumber || '0786 66 77 66 7').replace(/\s+/g, '');
  const phoneHref = `tel:${phoneDigits}`;
  const whatsappUrl = settings.socialLinks?.whatsapp || 'https://wa.me/447866677667';

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  // Scroll to the start of the newest assistant answer (so the top of long answers is never
  // hidden under the header), or to the bottom when the user sends a message / loading starts.
  useEffect(() => {
    if (!open || !scrollRef.current) return;
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant' && last.id !== 'welcome' && latestMsgRef.current) {
      latestMsgRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const msgTop = latestMsgRef.current.offsetTop;
      if (scrollRef.current.scrollTop > msgTop - 12) {
        scrollRef.current.scrollTop = Math.max(0, msgTop - 12);
      }
      return;
    }
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, messages.length, loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopSpeaking();
      recognitionRef.current?.stop();
    };
  }, []);

  if (hidden) return null;

  function stopSpeaking() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  function resetChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeaking();
    setLoading(false);
    setMessages([buildWelcomeMessage()]);
    setError(null);
    setDraft('');
  }

  async function speakReply(text: string) {
    if (voiceMode === 'off') return;
    stopSpeaking();

    if (voiceMode === 'browser') {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-GB';
      utter.rate = 0.96;
      const ukVoice = window.speechSynthesis.getVoices().find((v) => /en-GB/i.test(v.lang));
      if (ukVoice) utter.voice = ukVoice;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
      return;
    }

    try {
      const res = await fetch(getApiUrl('/api/ai/voice-tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sanitizeInput(text, 1000),
          voice: 'Kore',
          style: 'Warm, calm, reassuring British English driving academy receptionist',
        }),
      });
      const { data, parseError } = await safeReadJsonResponse<{
        error?: string;
        audioBase64?: string;
        mimeType?: string;
      }>(res);
      if (!res.ok || parseError || !data?.audioBase64) {
        throw new Error(data?.error || 'Voice playback unavailable right now.');
      }
      const binary = atob(data.audioBase64 as string);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const nextUrl = URL.createObjectURL(blob);
      audioUrlRef.current = nextUrl;
      if (audioRef.current) {
        audioRef.current.src = nextUrl;
        audioRef.current.onplay = () => setSpeaking(true);
        audioRef.current.onended = () => setSpeaking(false);
        audioRef.current.onerror = () => setSpeaking(false);
        await audioRef.current.play().catch(() => setSpeaking(false));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to play Gemini voice reply.');
    }
  }

  async function sendMessage(rawText: string) {
    const text = sanitizeInput(rawText, 600).trim();
    if (!text || loading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    stopSpeaking();
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const assistantMsgId = `a-${Date.now()}`;
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    setShowSuggestions(false);
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/ai/concierge'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          stream: true,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .slice(-4)
            .map((m) => ({ role: m.role, text: m.text.slice(0, 350) })),
        }),
      });

      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullReply = '';
        let bubbleAdded = false;
        let streamError = '';

        const appendDelta = (chunk: string) => {
          fullReply += chunk;
          if (!bubbleAdded) {
            bubbleAdded = true;
            setMessages((prev) => [
              ...prev,
              { id: assistantMsgId, role: 'assistant', text: fullReply },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: fullReply } : m))
            );
          }
        };

        const processFrames = (rawFrames: string[]) => {
          for (const frame of rawFrames) {
            const line = frame
              .split(/\r?\n/)
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;
            let payload: { delta?: string; done?: boolean; error?: string };
            try {
              payload = JSON.parse(rawJson) as { delta?: string; done?: boolean; error?: string };
            } catch {
              continue;
            }
            if (payload.error) {
              streamError = payload.error;
            } else if (payload.delta) {
              appendDelta(payload.delta);
            }
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              processFrames(buffer.split(/\r?\n\r?\n/));
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() || '';
          processFrames(frames);
        }

        const finalReply = fullReply.trim();
        if (finalReply) {
          if (voiceMode !== 'off') {
            void speakReply(finalReply);
          }
          return;
        }
        const faqFallback = matchClientFaqFallback(settings, text);
        if (faqFallback) {
          setMessages((prev) => [
            ...prev,
            { id: assistantMsgId, role: 'assistant', text: faqFallback },
          ]);
          if (voiceMode !== 'off') {
            void speakReply(faqFallback);
          }
          return;
        }
        if (streamError) {
          throw new Error(streamError);
        }
        throw new Error(`Alisha couldn't reach the live server right now. Please try again or call/WhatsApp ${settings.phoneNumber}.`);
      }

      const { data, parseError } = await safeReadJsonResponse<{
        reply?: string;
        error?: string;
      }>(res);
      const reply = String(data?.reply || '').trim();
      if (res.ok && !parseError && reply) {
        setMessages((prev) => [
          ...prev,
          { id: assistantMsgId, role: 'assistant', text: reply },
        ]);
        if (voiceMode !== 'off') {
          void speakReply(reply);
        }
        return;
      }

      // Safe fallback for verified Ignite FAQ questions if proxy/host returns empty or non-JSON body
      const faqFallback = matchClientFaqFallback(settings, text);
      if (faqFallback) {
        setMessages((prev) => [
          ...prev,
          { id: assistantMsgId, role: 'assistant', text: faqFallback },
        ]);
        if (voiceMode !== 'off') {
          void speakReply(faqFallback);
        }
        return;
      }

      throw new Error(
        data?.error ||
          `Alisha couldn't complete that reply right now. Please try again or call/WhatsApp ${settings.phoneNumber}.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const faqFallback = matchClientFaqFallback(settings, text);
      if (faqFallback) {
        setMessages((prev) => [
          ...prev,
          { id: assistantMsgId, role: 'assistant', text: faqFallback },
        ]);
        if (voiceMode !== 'off') {
          void speakReply(faqFallback);
        }
        return;
      }
      const msg = err instanceof Error ? err.message : '';
      const friendly =
        !msg || /json|unexpected end|failed to fetch|network/i.test(msg)
          ? `Alisha couldn't connect right now. Please try again or call/WhatsApp ${settings.phoneNumber}.`
          : msg;
      setError(friendly);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  }

  function toggleMic() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError('Microphone dictation is not supported in this browser. Type your message instead.');
      return;
    }
    stopSpeaking();
    setError(null);
    const recognition = new SpeechCtor();
    recognition.lang = 'en-GB';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim() || '';
      if (spoken) {
        if (voiceMode === 'off') setVoiceMode('browser');
        void sendMessage(spoken);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not hear microphone input. Check mic permissions and try again.');
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function cycleVoiceMode() {
    stopSpeaking();
    setVoiceMode((prev) => (prev === 'off' ? 'browser' : prev === 'browser' ? 'gemini' : 'off'));
  }

  return (
    <>
      <audio ref={audioRef} className="hidden" />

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
          className="fixed inset-0 z-[70] flex justify-end bg-slate-900/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Ask Alisha — AI Chatbot & Voice Assistant"
        >
          <div className="flex-1" onClick={onClose} />
          <div className="w-full max-w-md bg-white h-[100dvh] max-h-[100dvh] flex flex-col border-l border-slate-200 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 sm:px-5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 bg-[#0A1B4D] text-white border-b border-[#F2C144]/35">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white flex items-center gap-2 whitespace-nowrap">
                  <span>Alisha</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F2C144]/20 text-[#FAE392] border border-[#F2C144]/35 whitespace-nowrap shrink-0">
                    Chat &amp; Voice
                  </span>
                </h2>
                <p className="text-xs text-slate-200 mt-0.5 leading-snug">
                  Coventry CV1–CV6 · Prices · DVSA Test Help
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={cycleVoiceMode}
                  title="Toggle spoken replies (Off / Free Browser Voice / Gemini Voice)"
                  aria-label="Toggle voice replies"
                  className={`px-2 h-9 inline-flex items-center gap-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    voiceMode === 'off'
                      ? 'text-slate-200 border-white/20 hover:bg-white/10'
                      : 'text-[#061133] bg-[#F2C144] border-[#F2C144]'
                  }`}
                >
                  {voiceMode === 'off' ? (
                    <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="whitespace-nowrap">
                    {voiceMode === 'off' ? 'Muted' : voiceMode === 'browser' ? 'Voice' : 'AI Voice'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={resetChat}
                  title="Start new conversation"
                  aria-label="Reset chat"
                  className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    stopSpeaking();
                    onClose();
                  }}
                  aria-label="Close Alisha assistant"
                  className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Quick contact bar */}
            <div className="shrink-0 px-3 sm:px-4 py-2 bg-[#F7F8FB] border-b border-slate-200 grid grid-cols-2 gap-2">
              <a
                href={phoneHref}
                className="min-h-[38px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0A1B4D] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#1B43B8] shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Call {settings.phoneNumber}</span>
              </a>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>WhatsApp</span>
              </a>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-3 bg-white"
            >
              {messages.map((msg, idx) => {
                const isLatest = idx === messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    ref={isLatest ? latestMsgRef : undefined}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[88%] px-4 py-3 rounded-2xl text-[15px] leading-[1.55] whitespace-pre-line break-words [overflow-wrap:anywhere] shadow-2xs ${
                        msg.role === 'user'
                          ? 'bg-[#1B43B8] text-white'
                          : 'bg-[#F1F5F9] text-[#0F172A] border border-slate-300/80'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })}
              {loading && messages[messages.length - 1]?.role !== 'assistant' && (
                <div className="flex items-center gap-2 text-[14px] font-medium text-[#0A1B4D] bg-[#F1F5F9] border border-slate-200 rounded-xl px-4 py-3 w-fit">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1B43B8]" aria-hidden="true" />
                  Alisha is replying…
                </div>
              )}
              {speaking && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Speaking — tap to stop
                </button>
              )}
              {error && (
                <p className="text-[13px] font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {error}
                </p>
              )}
              <div className="h-2" aria-hidden="true" />
            </div>

            {/* Quick Prompts — full list before first question, compact toggle once chatting so answers stay completely clear */}
            <div className="shrink-0 px-3 sm:px-4 py-2 border-t border-slate-200 bg-[#FAFBFD]">
              {messages.length <= 1 || showSuggestions ? (
                <div className="space-y-1.5">
                  {messages.length > 1 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-slate-600">Suggested questions</span>
                      <button
                        type="button"
                        onClick={() => setShowSuggestions(false)}
                        className="text-[12px] font-semibold text-[#1B43B8] hover:underline"
                      >
                        Hide
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="text-[12px] font-medium text-left px-2.5 py-1.5 bg-white border border-slate-300 hover:border-[#1B43B8]/50 hover:bg-[#EEF2FC] text-slate-800 rounded-lg transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSuggestions(true)}
                    className="text-[12px] font-semibold text-[#1B43B8] hover:text-[#0A1B4D] bg-white border border-slate-200 rounded-md px-2.5 py-1 transition-colors"
                  >
                    Suggested questions
                  </button>
                  <button
                    type="button"
                    onClick={resetChat}
                    className="text-[12px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    New chat
                  </button>
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(draft);
              }}
              className="shrink-0 px-3 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 flex items-center gap-2 bg-white w-full overflow-hidden"
            >
              <button
                type="button"
                onClick={toggleMic}
                disabled={!speechSupported || loading}
                title={listening ? 'Stop listening' : 'Speak to Alisha'}
                aria-label={listening ? 'Stop microphone' : 'Speak to Alisha'}
                className={`w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-lg border transition-colors disabled:opacity-40 ${
                  listening
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-[#F7F8FB] text-[#0A1B4D] border-slate-300 hover:bg-slate-100'
                }`}
              >
                {listening ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask Alisha…"
                aria-label="Message Alisha AI Assistant"
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2.5 text-base bg-[#F7F8FB] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
              />
              <button
                type="submit"
                disabled={loading || !draft.trim()}
                aria-label="Send message"
                className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-50 text-white rounded-lg transition-colors"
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

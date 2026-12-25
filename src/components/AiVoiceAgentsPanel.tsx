import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Play,
  Radio,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { SiteSettings } from '../types';
import { sanitizeInput } from '../lib/sanitize';
import { getApiUrl } from '../lib/portalConfig';
import { safeReadJsonResponse } from '../lib/safeJson';

type VoiceMode = 'call_sim' | 'ivr_greeting' | 'dvsa_audio' | 'promo_voiceover';
type VoicePreset = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
type SpeechEngine = 'gemini' | 'browser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

const VOICE_PRESETS: Array<{ id: VoicePreset; label: string; hint: string }> = [
  { id: 'Kore', label: 'Kore (Alisha Default)', hint: 'Warm, clear female voice' },
  { id: 'Zephyr', label: 'Zephyr', hint: 'Bright, friendly receptionist' },
  { id: 'Puck', label: 'Puck', hint: 'Upbeat, energetic host' },
  { id: 'Charon', label: 'Charon', hint: 'Calm, steady male voice' },
  { id: 'Fenrir', label: 'Fenrir', hint: 'Confident, clear male voice' },
];

const MODE_OPTIONS: Array<{
  id: VoiceMode;
  label: string;
  summary: string;
  icon: typeof PhoneCall;
  defaultStyle: string;
  templates: Array<{ label: string; text: string }>;
}> = [
  {
    id: 'call_sim',
    label: 'Alisha Live Call Simulator',
    summary: 'Talk by mic or type to test how Alisha answers real callers aloud.',
    icon: PhoneCall,
    defaultStyle: 'Warm, calm, reassuring British English driving academy receptionist',
    templates: [
      {
        label: 'Prices & blocks',
        text: 'Hi, how much are your 2-hour lessons and 10-hour blocks in Coventry?',
      },
      {
        label: 'Warwick pick-up check',
        text: 'Can you pick me up in Warwick town centre and do you take monthly instalments?',
      },
      {
        label: 'Cancel / refund rule',
        text: 'What happens if I need to cancel my driving lesson tomorrow morning?',
      },
    ],
  },
  {
    id: 'ivr_greeting',
    label: 'Phone Greeting & IVR',
    summary: 'Generate downloadable .wav greetings for your mobile voicemail or business phone.',
    icon: Radio,
    defaultStyle: 'Polite, welcoming, unhurried British English business phone greeting',
    templates: [
      {
        label: 'Main welcome greeting',
        text: 'Hello, thank you for calling Ignite Driving Academy in Coventry. We offer manual driving lessons and intensive courses with pick-up across Coventry postcodes C V one to C V six. Sorry we missed your call — please leave your name, postcode, and number, or message us on WhatsApp at oh seven eight six, double six, double seven, double six, seven.',
      },
      {
        label: 'After-hours voicemail',
        text: 'You have reached Ignite Driving Academy. Our instructor is currently teaching or closed for the evening. Lessons continue across Coventry C V one to C V six, with test trips to Bayton Road, Warwick, and Nuneaton. Send us a WhatsApp on oh seven eight six, double six, double seven, double six, seven or book online at ignitedrivingacademy dot com.',
      },
      {
        label: 'Website updating message',
        text: 'Hello and welcome to Ignite Driving Academy. We are currently updating our website to make booking even smoother, but driving lessons in Coventry are carrying on as normal. Call or WhatsApp oh seven eight six, double six, double seven, double six, seven to check availability.',
      },
    ],
  },
  {
    id: 'dvsa_audio',
    label: 'Show Me / Tell Me Audio',
    summary: 'Turn any DVSA safety answer or roundabout tip into an audio study clip (.wav).',
    icon: Volume2,
    defaultStyle: 'Calm, patient UK driving instructor giving clear test-day tips',
    templates: [
      {
        label: 'Brakes & tyres (TM01 + TM04)',
        text: 'Tell me how you check the brakes: they should not feel spongy or slack, test them as you set off, and the car should not pull to one side. For tyres: check there are no cuts or bulges on the sidewalls, and at least one point six millimetres of tread across the central three quarters and around the entire circumference.',
      },
      {
        label: 'Rear fog lights (TM10)',
        text: 'To turn on the rear fog lights, switch on dipped headlights first, then press the fog light switch and check the amber dashboard warning light. Only use fog lights when visibility is seriously reduced below one hundred metres, and switch them off as soon as visibility improves.',
      },
      {
        label: 'Bedworth Double Mini',
        text: 'Approaching the Bedworth Double Mini Roundabout from Bayton Road, slow down early into second or first gear. Treat both white domes as two separate priority junctions — check right on both, avoid cutting over the painted centre, and remember your left exit signal near Mill Street crossing.',
      },
    ],
  },
  {
    id: 'promo_voiceover',
    label: 'Promo / Reels Voiceover',
    summary: 'Create spoken audio voiceovers for TikTok, Instagram Reels, or YouTube Shorts.',
    icon: Wand2,
    defaultStyle: 'Friendly, confident, upbeat British English social media narrator',
    templates: [
      {
        label: '£45 Taster reel',
        text: 'Ready to start driving in Coventry? Book a ninety-minute taster session with Ignite Driving Academy for just forty-five pounds — five-star rated across ninety-one Google reviews. Pick-up across C V one to C V six. WhatsApp oh seven eight six, double six, double seven, double six, seven today!',
      },
      {
        label: '2-hour lesson tip',
        text: 'Why do we recommend two-hour driving lessons in Coventry? Because it gives you proper time to practise Bayton Road test routes and busy roundabouts without rushing — and at sixty-five pounds, you save three pounds compared to two separate one-hour sessions.',
      },
    ],
  },
];

interface CallLine {
  id: string;
  speaker: 'caller' | 'alisha';
  text: string;
}

export function AiVoiceAgentsPanel({ settings }: { settings: SiteSettings }) {
  const [mode, setMode] = useState<VoiceMode>('call_sim');
  const [voice, setVoice] = useState<VoicePreset>('Kore');
  const [engine, setEngine] = useState<SpeechEngine>('gemini');
  const [style, setStyle] = useState(MODE_OPTIONS[0].defaultStyle);
  const [scriptText, setScriptText] = useState(MODE_OPTIONS[0].templates[0].text);
  const [callLines, setCallLines] = useState<CallLine[]>([
    {
      id: 'init',
      speaker: 'alisha',
      text: `Hello, thank you for calling Ignite Driving Academy in Coventry! I'm Alisha, your AI voice assistant. Ask me about lesson prices, Coventry CV1–CV6 pick-up, intensive courses, or cancellation rules.`,
    },
  ]);

  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState('ignite-voice-agent.wav');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const activeMode = MODE_OPTIONS.find((m) => m.id === mode) || MODE_OPTIONS[0];
  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, [audioUrl]);

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  function switchMode(next: VoiceMode) {
    stopAudio();
    const target = MODE_OPTIONS.find((m) => m.id === next) || MODE_OPTIONS[0];
    setMode(next);
    setStyle(target.defaultStyle);
    setScriptText(target.templates[0].text);
    setError(null);
  }

  function speakWithBrowser(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Browser speech playback is not supported on this device. Switch to Gemini Voice.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-GB';
    utter.rate = 0.96;
    const voices = window.speechSynthesis.getVoices();
    const ukVoice = voices.find((v) => /en-GB/i.test(v.lang));
    if (ukVoice) utter.voice = ukVoice;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  }

  async function synthesizeWithGemini(text: string, downloadName: string) {
    const res = await fetch(getApiUrl('/api/ai/voice-tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: sanitizeInput(text, 1200),
        voice,
        style: sanitizeInput(style, 160),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not generate Gemini audio.');

    const binary = atob(data.audioBase64 as string);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
    const nextUrl = URL.createObjectURL(blob);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setAudioFileName(downloadName);

    const player = audioRef.current;
    if (player) {
      player.src = nextUrl;
      player.onplay = () => setSpeaking(true);
      player.onended = () => setSpeaking(false);
      player.onerror = () => setSpeaking(false);
      await player.play().catch(() => {
        // Autoplay may be blocked on mobile — user can tap Play directly
        setSpeaking(false);
      });
    }
  }

  async function handleSendCallTurn(rawText: string) {
    const cleaned = sanitizeInput(rawText, 600).trim();
    if (!cleaned || loading) return;
    stopAudio();
    setError(null);
    setLoading(true);

    const callerLine: CallLine = { id: `c-${Date.now()}`, speaker: 'caller', text: cleaned };
    const nextHistory = [...callLines, callerLine];
    setCallLines(nextHistory);
    setScriptText('');

    try {
      const res = await fetch(getApiUrl('/api/ai/concierge'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleaned,
          history: nextHistory
            .filter((l) => l.id !== 'init')
            .slice(-8)
            .map((l) => ({
              role: l.speaker === 'alisha' ? 'assistant' : 'user',
              text: l.text,
            })),
        }),
      });
      const { data, parseError } = await safeReadJsonResponse<{ reply?: string; error?: string }>(res);
      if (!res.ok || parseError || !data?.reply) {
        throw new Error(data?.error || 'Could not reach Alisha right now.');
      }
      const replyText = String(data.reply || '').trim();
      setCallLines((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, speaker: 'alisha', text: replyText },
      ]);

      if (engine === 'browser') {
        speakWithBrowser(replyText);
      } else {
        await synthesizeWithGemini(replyText, 'alisha-reply.wav');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Alisha voice reply.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateAudio(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeInput(scriptText, 1200).trim();
    if (!cleaned || loading) return;

    if (mode === 'call_sim') {
      await handleSendCallTurn(cleaned);
      return;
    }

    stopAudio();
    setError(null);
    setLoading(true);
    try {
      if (engine === 'browser') {
        speakWithBrowser(cleaned);
      } else {
        await synthesizeWithGemini(cleaned, `ignite-${mode}.wav`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate voice audio.');
    } finally {
      setLoading(false);
    }
  }

  function toggleMicrophone() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError('Microphone speech-to-text is not supported in this browser. Type your message instead.');
      return;
    }
    setError(null);
    const recognition = new SpeechCtor();
    recognition.lang = 'en-GB';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim() || '';
      if (spoken) {
        if (mode === 'call_sim') {
          void handleSendCallTurn(spoken);
        } else {
          setScriptText((prev) => (prev ? `${prev} ${spoken}` : spoken));
        }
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

  return (
    <div className="space-y-6">
      {/* Hidden/Visible shared HTML5 audio element */}
      <audio ref={audioRef} className="hidden" />

      {/* 4 Voice Agent Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {MODE_OPTIONS.map((item) => {
          const Icon = item.icon;
          const active = item.id === mode;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchMode(item.id)}
              className={`min-h-[88px] p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-[#0A1B4D] text-white border-[#F2C144] shadow-md'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-[#1B43B8]/40 hover:bg-[#EEF2FC]/50'
              }`}
            >
              <Icon
                className={`w-4 h-4 ${active ? 'text-[#F2C144]' : 'text-[#1B43B8]'}`}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold leading-tight">{item.label}</p>
                <p
                  className={`text-[12px] mt-1 leading-snug ${
                    active ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {item.summary}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Controls & Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2 border-t border-slate-200">
        <form onSubmit={handleGenerateAudio} className="lg:col-span-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Voice engine
              </label>
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value as SpeechEngine)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
              >
                <option value="gemini">Gemini Natural Voice (.wav)</option>
                <option value="browser">Instant Browser Voice (Free)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gemini voice preset
              </label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value as VoicePreset)}
                disabled={engine === 'browser'}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm disabled:opacity-50"
              >
                {VOICE_PRESETS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.hint}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Speaking style
            </label>
            <input
              type="text"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              disabled={engine === 'browser'}
              className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm disabled:opacity-50"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1.5">One-tap scripts</p>
            <div className="flex flex-wrap gap-1.5">
              {activeMode.templates.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setScriptText(tpl.text)}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#1B43B8]/50 hover:bg-[#EEF2FC] text-slate-700 transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {mode === 'call_sim' ? 'Caller question (speak or type)' : 'Text to convert to speech'}
            </label>
            <textarea
              rows={mode === 'call_sim' ? 3 : 5}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder={
                mode === 'call_sim'
                  ? 'Tap the mic button to speak, or type what a caller asks…'
                  : 'Enter your phone greeting, voicemail, or voiceover script…'
              }
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm leading-[1.5] focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleMicrophone}
              disabled={!speechSupported || loading}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-2 border transition-colors disabled:opacity-50 ${
                listening
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-[#0A1B4D] border-slate-300 hover:bg-slate-50'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {listening ? 'Stop Mic' : 'Speak'}
            </button>

            <button
              type="submit"
              disabled={loading || !scriptText.trim()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
              {mode === 'call_sim'
                ? loading
                  ? 'Alisha speaking…'
                  : 'Ask & Hear Alisha'
                : loading
                  ? 'Generating audio…'
                  : engine === 'browser'
                    ? 'Speak Aloud (Free)'
                    : 'Generate & Play .WAV'}
            </button>

            {speaking && (
              <button
                type="button"
                onClick={stopAudio}
                className="min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold text-slate-800 bg-amber-100 border border-amber-300 inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            )}
          </div>

          {!speechSupported && (
            <p className="text-xs text-slate-500">
              Tip: Live mic dictation works in Chrome, Edge, and Android. Typing works everywhere.
            </p>
          )}

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </form>

        {/* Right: Audio Output & Transcript */}
        <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8 space-y-4">
          {audioUrl && engine === 'gemini' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#1B43B8]">
                    Generated Voice Audio ({voice})
                  </p>
                  <p className="text-xs text-slate-500">
                    24kHz mono WAV — ready for mobile voicemail, IVR, WhatsApp, or Reels.
                  </p>
                </div>
                <a
                  href={audioUrl}
                  download={audioFileName}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1639A6] rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download .WAV
                </a>
              </div>
              <audio controls src={audioUrl} className="w-full" />
            </div>
          )}

          {mode === 'call_sim' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Live Voice Call Transcript · Direct Phone {settings.phoneNumber}
              </p>
              <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                {callLines.map((line) => (
                  <div
                    key={line.id}
                    className={`flex ${line.speaker === 'caller' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-[1.5] ${
                        line.speaker === 'caller'
                          ? 'bg-[#1B43B8] text-white'
                          : 'bg-slate-100 text-slate-800 border border-slate-200'
                      }`}
                    >
                      <span className="block text-[11px] font-bold uppercase tracking-wide opacity-75 mb-0.5">
                        {line.speaker === 'caller' ? 'Caller' : 'Alisha (Voice Agent)'}
                      </span>
                      {line.text}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-sm text-slate-600 leading-[1.6]">
              <p className="font-bold text-slate-900">Free Voice &amp; Phone Automation Options</p>
              <p>
                <strong>1. Built-in Gemini Natural Voice:</strong> Generate downloadable <code>.wav</code> files right here using your server-side key in Settings &gt; Secrets — upload them directly to your phone voicemail, IVR, or Instagram/TikTok videos.
              </p>
              <p>
                <strong>2. Instant Browser Voice (0 quota):</strong> Switch Voice Engine to <em>Instant Browser Voice</em> for unlimited free British English playback on this device.
              </p>
              <p>
                <strong>3. Full 24/7 Phone Answering:</strong> Upload the ready-made files in <code>/voice-agent-pack/</code> to free starter tiers on ElevenLabs Conversational AI, Vapi, Retell AI, or Voiceflow to connect a live UK phone number.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

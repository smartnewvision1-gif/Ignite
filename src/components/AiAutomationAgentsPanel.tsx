import { useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  Copy,
  Headphones,
  Loader2,
  Megaphone,
  MessageCircle,
  PhoneCall,
  Search,
  Share2,
  Star,
} from 'lucide-react';
import { sanitizeInput } from '../lib/sanitize';
import { getApiUrl } from '../lib/portalConfig';

type AgentId =
  | 'customer_service'
  | 'voice_call'
  | 'marketing'
  | 'social_media'
  | 'seo_blog'
  | 'reviews'
  | 'booking_followup'
  | 'dvsa_tutor';

interface AgentCardMeta {
  id: AgentId;
  shortName: string;
  roleTitle: string;
  summary: string;
  icon: typeof Headphones;
  defaultChannel: string;
  channels: string[];
  placeholder: string;
  presets: Array<{ label: string; prompt: string }>;
}

interface AgentApiResult {
  agentId: AgentId;
  roleTitle: string;
  labelA: string;
  labelB: string;
  labelC: string;
  title: string;
  sectionA: string;
  sectionB: string;
  sectionC: string;
  quickTags: string[];
}

const AGENTS: AgentCardMeta[] = [
  {
    id: 'customer_service',
    shortName: 'Customer Service',
    roleTitle: 'Alisha — Customer Service Agent',
    summary: 'Chat, email & WhatsApp replies grounded in CV1–CV6 & academy policies.',
    icon: Headphones,
    defaultChannel: 'WhatsApp / Chat',
    channels: ['WhatsApp / Chat', 'Email Reply', 'Complaint / Policy'],
    placeholder: 'Paste a learner message or describe their question…',
    presets: [
      {
        label: 'Warwick pick-up enquiry',
        prompt: 'A caller asks: "Can you pick me up in Warwick town centre for automatic lessons and let me pay monthly?" Draft a polite, accurate reply.',
      },
      {
        label: 'Under 24h cancellation',
        prompt: 'A learner texted 6 hours before their 2-hour lesson asking to cancel for free and get a refund because they forgot an appointment.',
      },
      {
        label: '14-day refund request',
        prompt: 'A learner bought a 10-hour block (£330) 5 days ago, has not taken any lessons yet, and asks how the 14-day refund works.',
      },
    ],
  },
  {
    id: 'voice_call',
    shortName: 'Phone & Voice Call',
    roleTitle: 'Alisha — Phone & Voice Call Agent',
    summary: 'Spoken British-English scripts, objection replies & call-note summaries.',
    icon: PhoneCall,
    defaultChannel: 'Inbound Call',
    channels: ['Inbound Call', 'Missed-Call Callback', 'Call Note Summary'],
    placeholder: 'Describe a caller scenario or paste rough phone call notes…',
    presets: [
      {
        label: 'Complete beginner call',
        prompt: 'Inbound call from a nervous beginner in Earlsdon (CV5) asking how much it costs to start and whether 2-hour lessons are worth it.',
      },
      {
        label: 'Intensive course enquiry',
        prompt: 'Call notes: Sam, CV2, 07700 900123, already had 15 hours elsewhere, wants 20-hour intensive before test in 5 weeks, free mornings.',
      },
      {
        label: 'Missed-call callback',
        prompt: 'Write a short, friendly missed-call callback script inviting them to check CV1–CV6 lessons or message WhatsApp.',
      },
    ],
  },
  {
    id: 'marketing',
    shortName: 'Marketing & Promos',
    roleTitle: 'Marketing & Promotions Agent',
    summary: 'Zero-hype local Coventry campaigns, email broadcasts & SMS promos.',
    icon: Megaphone,
    defaultChannel: 'Block Bookings Promo',
    channels: ['Block Bookings Promo', 'Taster Offer', 'Intensive Courses'],
    placeholder: 'Describe the promotion, audience, or seasonal goal…',
    presets: [
      {
        label: '20-hour block value campaign',
        prompt: 'Promote our 20-hour block (£640, £32/hr — saving £4/hr vs 1-hour lessons) to Coventry City Centre, Binley, and Earlsdon learners.',
      },
      {
        label: '£45 Taster launch',
        prompt: 'Promote the 1.5-hour Taster Session (£45, was £54) to nervous first-time drivers near Warwick University and Tile Hill.',
      },
      {
        label: 'Fast-pass intensive push',
        prompt: 'Create a campaign for our 20-hour (£900) and 30-hour (£1,300) intensive courses for learners with upcoming Bayton Road test dates.',
      },
    ],
  },
  {
    id: 'social_media',
    shortName: 'Social Media',
    roleTitle: 'Social Media Content Agent',
    summary: 'Instagram, TikTok/Reels, Facebook & X posts with Coventry hashtags.',
    icon: Share2,
    defaultChannel: 'Pass Celebration',
    channels: ['Pass Celebration', 'Driving Tip Video', 'Offer Post'],
    placeholder: 'Tell the agent what you want to post today…',
    presets: [
      {
        label: 'First-time pass post',
        prompt: 'Celebrate a learner passing first time at Coventry Bayton Road DTC after overcoming roundabout nerves with calm coaching.',
      },
      {
        label: '30s TikTok roundabout tip',
        prompt: 'Write a 30-second TikTok/Reels script explaining how to handle the Bedworth double mini-roundabout without panicking.',
      },
      {
        label: 'Weekly lesson reminder',
        prompt: 'Create an engaging weekly post explaining why 2-hour Coventry lessons (£68) help learners pass faster than 1-hour lessons.',
      },
    ],
  },
  {
    id: 'seo_blog',
    shortName: 'SEO & Local Blog',
    roleTitle: 'SEO & Local Coventry Content Agent',
    summary: 'Local CV1–CV6 articles, Google Business Profile posts & meta tags.',
    icon: Search,
    defaultChannel: 'Google Business Post',
    channels: ['Google Business Post', 'Blog Article', 'FAQ Section'],
    placeholder: 'Enter a Coventry driving topic or target search keyword…',
    presets: [
      {
        label: 'M6 J3 A444 Exhall guide',
        prompt: 'Target keyword: "Bayton Road driving test M6 Junction 3 roundabout tips Coventry".',
      },
      {
        label: 'GBP weekly update',
        prompt: 'Write a Google Business Profile update announcing open lesson enquiries for Coventry CV1–CV6 learners and our 91 five-star reviews.',
      },
      {
        label: 'Beginner cost guide',
        prompt: 'Target keyword: "how much are driving lessons in Coventry CV1 to CV6 2026".',
      },
    ],
  },
  {
    id: 'reviews',
    shortName: 'Google Reviews',
    roleTitle: 'Google Review & Reputation Agent',
    summary: 'Warm replies to Google reviews & post-pass review request messages.',
    icon: Star,
    defaultChannel: '5-Star Review Reply',
    channels: ['5-Star Review Reply', 'Constructive Reply', 'Review Request'],
    placeholder: 'Paste a Google review text or learner pass details…',
    presets: [
      {
        label: 'Reply to 5-star pass review',
        prompt: 'Review: "Passed first time at Bayton Road! Mohammed was so patient on Longford Island and made everything super calm. Highly recommend Ignite."',
      },
      {
        label: 'Post-pass review request',
        prompt: 'Draft a warm WhatsApp message congratulating a learner who just passed and politely inviting a Google review.',
      },
      {
        label: 'Calm constructive reply',
        prompt: 'Review (3 stars): "Great instructor and teaching, just wish pick-up was available in Nuneaton too."',
      },
    ],
  },
  {
    id: 'booking_followup',
    shortName: 'Booking Reminders',
    roleTitle: 'Booking & Payment Follow-Up Agent',
    summary: '3-day payment deadline, 24h lesson, no-show & test-day checklists.',
    icon: CalendarClock,
    defaultChannel: '3-Day Payment Deadline',
    channels: ['3-Day Payment Deadline', '24h Lesson Reminder', 'Test-Day Checklist'],
    placeholder: 'Enter learner name, lesson date/time, package & reminder type…',
    presets: [
      {
        label: '3-day payment reminder',
        prompt: 'Learner booked a provisional 10-hour block (£330) starting next Monday. Send the 3-day payment deadline reminder.',
      },
      {
        label: '24h lesson confirmation',
        prompt: 'Remind learner about tomorrow’s 2-hour lesson at 10:00 AM in CV5, mentioning the 24h cancellation and 15-min no-show policy.',
      },
      {
        label: 'Bayton Road test checklist',
        prompt: 'Send a calm night-before test-day checklist for Coventry Bayton Road DTC (2.5-hour warm-up hire booked).',
      },
    ],
  },
  {
    id: 'dvsa_tutor',
    shortName: 'DVSA Tutor',
    roleTitle: 'DVSA Coaching & Roundabout Tutor',
    summary: 'Step-by-step guides for Show Me/Tell Me, manoeuvres & roundabouts.',
    icon: BookOpen,
    defaultChannel: 'Practical Test Prep',
    channels: ['Practical Test Prep', 'Show Me / Tell Me', 'Theory Test Help'],
    placeholder: 'Ask about any roundabout, manoeuvre, or DVSA test rule…',
    presets: [
      {
        label: 'Pull up on the right',
        prompt: 'Explain the pull up on the right and reverse 2 car lengths manoeuvre calmly for a nervous learner.',
      },
      {
        label: 'Longford Island tips',
        prompt: 'Break down Longford Island (CV6 6BP) so a learner stops hesitating or cutting across Exit 1 traffic.',
      },
      {
        label: 'Top Show Me / Tell Me',
        prompt: 'Give a quick test-day summary of TM01 (brakes), TM04 (tyre tread), TM10 (rear fog lights), and SM05 (horn).',
      },
    ],
  },
];

const TONES = [
  'Warm, calm & reassuring',
  'Short, direct & friendly',
  'Professional & policy-clear',
  'Upbeat & encouraging',
];

export function AiAutomationAgentsPanel() {
  const [selectedId, setSelectedId] = useState<AgentId>('customer_service');
  const [prompt, setPrompt] = useState(AGENTS[0].presets[0].prompt);
  const [channel, setChannel] = useState(AGENTS[0].defaultChannel);
  const [tone, setTone] = useState(TONES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AgentApiResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeAgent = AGENTS.find((a) => a.id === selectedId) || AGENTS[0];
  const ActiveIcon = activeAgent.icon;

  function selectAgent(agent: AgentCardMeta) {
    setSelectedId(agent.id);
    setChannel(agent.defaultChannel);
    setPrompt(agent.presets[0].prompt);
    setError(null);
    setResult(null);
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeInput(prompt, 1500).trim();
    if (cleaned.length < 3 || loading) return;

    setError(null);
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/ai/agent'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: activeAgent.id,
          prompt: cleaned,
          tone,
          channel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not run AI agent.');
      setResult(data as AgentApiResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI agent right now.');
    } finally {
      setLoading(false);
    }
  }

  const allCombinedText = result
    ? `${result.title}\n\n${result.labelA}:\n${result.sectionA}\n\n${result.labelB}:\n${result.sectionB}\n\n${result.labelC}:\n${result.sectionC}\n\n${result.quickTags.join(' ')}`
    : '';

  return (
    <div className="space-y-6">
      {/* 8 Agent Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {AGENTS.map((agent) => {
          const Icon = agent.icon;
          const isActive = agent.id === selectedId;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => selectAgent(agent)}
              className={`min-h-[76px] p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                isActive
                  ? 'bg-[#0A1B4D] text-white border-[#F2C144] shadow-md'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-[#1B43B8]/40 hover:bg-[#EEF2FC]/50'
              }`}
            >
              <Icon
                className={`w-4 h-4 ${isActive ? 'text-[#F2C144]' : 'text-[#1B43B8]'}`}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold leading-tight">{agent.shortName}</p>
                <p
                  className={`text-[12px] mt-0.5 line-clamp-1 ${
                    isActive ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {agent.defaultChannel}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Agent Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2 border-t border-slate-200">
        <form onSubmit={handleRun} className="lg:col-span-5 space-y-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1B43B8]">
              <ActiveIcon className="w-4 h-4" aria-hidden="true" />
              <span>{activeAgent.roleTitle}</span>
            </div>
            <p className="text-sm text-slate-600 leading-[1.5]">{activeAgent.summary}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mode / channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
              >
                {activeAgent.channels.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
              >
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1.5">One-tap presets</p>
            <div className="flex flex-wrap gap-1.5">
              {activeAgent.presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPrompt(preset.prompt)}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#1B43B8]/50 hover:bg-[#EEF2FC] text-slate-700 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Task / learner message / topic
            </label>
            <textarea
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={activeAgent.placeholder}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm leading-[1.5] focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
            />
          </div>

          <button
            type="submit"
            disabled={loading || prompt.trim().length < 3}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {loading ? `Running ${activeAgent.shortName} Agent…` : `Run ${activeAgent.shortName} Agent`}
          </button>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </form>

        <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8">
          {result ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                    {result.roleTitle}
                  </p>
                  <h4 className="text-lg font-bold text-slate-900 mt-0.5">{result.title}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('all', allCombinedText)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  {copiedKey === 'all' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'all' ? 'Copied all' : 'Copy all'}
                </button>
              </div>

              {[
                { key: 'a', label: result.labelA, text: result.sectionA },
                { key: 'b', label: result.labelB, text: result.sectionB },
                { key: 'c', label: result.labelC, text: result.sectionC },
              ].map((block) => (
                <div
                  key={block.key}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      {block.label}
                    </p>
                    <div className="flex items-center gap-2">
                      {block.label.toLowerCase().includes('whatsapp') && (
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(block.text)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => copyText(block.key, block.text)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B43B8] hover:underline"
                      >
                        {copiedKey === block.key ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === block.key ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-slate-800 whitespace-pre-line leading-[1.6]">
                    {block.text}
                  </p>
                </div>
              ))}

              {result.quickTags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {result.quickTags.map((tag, idx) => (
                    <span
                      key={`${tag}-${idx}`}
                      className="text-xs font-medium px-2.5 py-1 rounded-md bg-[#EEF2FC] text-[#0F276F] border border-[#1B43B8]/20"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-10 px-4 bg-white border border-dashed border-slate-300 rounded-xl text-sm text-slate-600 space-y-2.5 leading-[1.6]">
              <p className="font-bold text-slate-900 text-base">
                Ready to automate {activeAgent.shortName.toLowerCase()}
              </p>
              <p>
                Pick one of the 8 specialised agents above, choose a one-tap preset or type your own message, and click <strong>Run {activeAgent.shortName} Agent</strong>.
              </p>
              <p className="text-xs text-slate-500">
                Every agent pulls your live Ignite Driving Academy settings, CV1–CV6 pick-up rules, exact pricing, 14-day refund policy, 24-hour notice rules, roundabouts, and all 21 Show Me / Tell Me answers automatically.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

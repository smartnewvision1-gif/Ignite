import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import type { LegalDocId, SiteSettings } from '../types';
import { isCoventryPostcode, isValidEmail, sanitizeInput } from '../lib/sanitize';
import { SocialLinksRow } from './SocialIcons';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';

interface EnquiryContactSectionProps {
  settings: SiteSettings;
  onOpenConcierge: () => void;
  onOpenLegalDoc: (doc: LegalDocId) => void;
}

const AREA_OPTIONS = [
  'Coventry City (CV1)',
  'Coventry North-East (CV2)',
  'Coventry South-East (CV3)',
  'Coventry South-West (CV4)',
  'Coventry West (CV5)',
  'Coventry North (CV6)',
] as const;

const EXPERIENCE_OPTIONS = [
  'Complete Beginner',
  'Had Some Lessons',
  'Nearly Test Ready',
  'Refresher Lessons',
] as const;

const DAY_OPTIONS = ['Weekdays', 'Evenings', 'Saturdays', 'Flexible'] as const;
const TIME_OPTIONS = ['Morning (8am–12pm)', 'Afternoon (12pm–4pm)', 'Evening (4pm–8pm)'] as const;

function toUkWhatsAppDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `44${digits.slice(1)}`;
  if (digits.startsWith('44')) return digits;
  return `44${digits}`;
}

export function EnquiryContactSection({
  settings,
  onOpenConcierge,
  onOpenLegalDoc,
}: EnquiryContactSectionProps) {
  const manualOn = settings.manualLessonsEnabled !== false;
  const autoOn = settings.automaticLessonsEnabled === true;
  const intensiveOn = settings.intensiveCoursesEnabled !== false;
  const testHireOn = settings.showTestDayHire !== false;

  const serviceOptions = [
    'Single Lesson (2 hrs recommended)',
    '5h / 10h / 20h Block Booking',
    ...(settings.promoDealsEnabled ? ['Hot Offer / Taster (£45)'] : []),
    ...(intensiveOn ? ['Intensive Crash Course'] : []),
    ...(testHireOn ? ['Test Day Car Hire (Ignite Learners Only)'] : []),
  ];
  const rawGearboxes = [
    ...(manualOn ? ['Manual'] : []),
    ...(autoOn ? ['Automatic'] : []),
  ];
  const transmissionOptions = rawGearboxes.length > 0 ? rawGearboxes : ['Manual'];

  const [service, setService] = useState<string>(serviceOptions[1] || serviceOptions[0]);
  const [transmission, setTransmission] = useState<string>(transmissionOptions[0]);
  const [area, setArea] = useState<string>(AREA_OPTIONS[0]);
  const [experience, setExperience] = useState<string>(EXPERIENCE_OPTIONS[0]);
  const [preferredDay, setPreferredDay] = useState<string>(DAY_OPTIONS[3]);
  const [preferredTime, setPreferredTime] = useState<string>(TIME_OPTIONS[0]);

  useEffect(() => {
    if (!transmissionOptions.includes(transmission)) {
      setTransmission(transmissionOptions[0]);
    }
  }, [manualOn, autoOn, transmission]);

  useEffect(() => {
    if (!serviceOptions.includes(service)) {
      setService(serviceOptions[0]);
    }
  }, [intensiveOn, testHireOn, settings.promoDealsEnabled, service]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [postcode, setPostcode] = useState('');
  const [note, setNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [agreedPrivacy, setAgreedPrivacy] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{
    reference: string;
    whatsappUrl: string;
    summary: string;
  } | null>(null);

  const phoneDigits = settings.phoneNumber.replace(/\s+/g, '');
  const phoneHref = `tel:${phoneDigits}`;
  const smsHref = `sms:${phoneDigits}`;
  const waNumber = toUkWhatsAppDigits(settings.phoneNumber);

  function buildWhatsAppMessage(): string {
    const lines = [
      'Hi Ignite Driving Academy, I would like to make an enquiry:',
      `• Option: ${service}`,
      `• Transmission: ${transmission}`,
      `• Area: ${area}${postcode.trim() ? ` (${postcode.trim().toUpperCase()})` : ''}`,
      `• Experience: ${experience}`,
      `• Best time: ${preferredDay} — ${preferredTime}`,
    ];
    if (name.trim()) lines.push(`• Name: ${sanitizeInput(name, 60).trim()}`);
    if (phone.trim()) lines.push(`• Phone: ${sanitizeInput(phone, 24).trim()}`);
    if (note.trim()) lines.push(`• Note: ${sanitizeInput(note, 280).trim()}`);
    return lines.join('\n');
  }

  function buildWhatsAppUrl(): string {
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(buildWhatsAppMessage())}`;
  }

  function resetForm() {
    setName('');
    setPhone('');
    setEmail('');
    setPostcode('');
    setNote('');
    setAgreedPrivacy(false);
    setError(null);
    setSubmittedRef(null);
  }

  async function handleSubmitEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = sanitizeInput(name, 80).trim();
    const cleanPhone = sanitizeInput(phone, 24).trim();
    const cleanPostcode = sanitizeInput(postcode, 12).trim().toUpperCase();
    const cleanEmail = email.trim();
    const cleanNote = sanitizeInput(note, 300).trim();

    if (cleanName.length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setError('Please enter a valid UK mobile or landline number.');
      return;
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      setError('Please enter a valid email address (or leave it blank).');
      return;
    }
    if (cleanPostcode && !isCoventryPostcode(cleanPostcode)) {
      setError('Pick-up is from Coventry postcodes only (CV1–CV6, e.g. CV1 2GT). We can take you to Warwick or Nuneaton for practice and tests, but there is no pick-up from Warwick or Nuneaton.');
      return;
    }
    if (!agreedPrivacy) {
      setError('Please tick the box to confirm our Privacy Policy & Terms before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getApiUrl('/api/enquiry'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail || undefined,
          postcode: cleanPostcode || undefined,
          service,
          transmission,
          area,
          experience,
          preferredDay,
          preferredTime,
          note: cleanNote || undefined,
          website: honeypot,
        }),
      });
      const { data, text } = await readJsonSafe<{ reference?: string; error?: string }>(res);
      if (!res.ok || !data || typeof data.reference !== 'string' || !data.reference.trim()) {
        throw new Error(extractResponseError(res, data, text, 'Unable to verify enquiry right now.'));
      }

      const whatsappUrl = buildWhatsAppUrl();
      const summary = `${service} · ${transmission} · ${area}${cleanPostcode ? ` (${cleanPostcode})` : ''} · ${preferredDay}`;

      // Immediately clear sensitive inputs from React memory so nothing lingers in browser state
      setName('');
      setPhone('');
      setEmail('');
      setPostcode('');
      setNote('');
      setAgreedPrivacy(false);
      setSubmittedRef({ reference: data.reference, whatsappUrl, summary });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send enquiry. Please tap WhatsApp or Call.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="enquiry" className="py-20 md:py-28 border-t border-slate-200/80 bg-[#F6F7FB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-11">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl space-y-2.5">
            <p className="eyebrow-luxury text-[#1B43B8]">
              Quick tap &amp; click enquiry · Direct contact
            </p>
            <h2 className="text-3xl sm:text-4xl md:text-[2.65rem] font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
              Enquiry &amp; Contact Us.
            </h2>
            <p className="text-base text-[#475569] leading-[1.5] pt-1">
              Tap your choices below for a fast quote or callback from {settings.leadInstructorName}. All lessons start in Coventry (pick-up Coventry CV1–CV6 only across Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave &amp; Willenhall — 2 hrs lesson recommended; practice &amp; tests only in Warwick/Nuneaton). No personal details are saved on disk.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-[13px] font-mono font-semibold text-emerald-800 self-start lg:self-auto shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            Private · No personal data saved
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Tap-and-Click Quick Enquiry Builder */}
          <div className="lg:col-span-7 luxury-light-card rounded-3xl p-6 sm:p-9">
            {submittedRef ? (
              <div className="py-6 space-y-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-mono font-semibold text-emerald-700 uppercase">
                      Ref {submittedRef.reference}
                    </p>
                    <h3 className="text-xl font-bold text-slate-900 mt-0.5">
                      Enquiry ready &amp; cleared from this device
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">
                      For your privacy, your name, phone, and postcode were validated securely and immediately cleared from memory. Tap below to send straight to {settings.leadInstructorName} on WhatsApp for the quickest reply, or call directly.
                    </p>
                  </div>
                </div>
                <div className="bg-[#F7F8FB] border border-slate-200 rounded-xl p-4 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900 mb-1">Selected options</p>
                  <p>{submittedRef.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={submittedRef.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-base font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    Send on WhatsApp Now
                  </a>
                  <a
                    href={phoneHref}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-base font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-lg transition-colors"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    Call {settings.phoneNumber}
                  </a>
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 text-base font-medium text-[#475569] hover:text-slate-900"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    New Enquiry
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitEnquiry} className="space-y-6" autoComplete="off">
                {/* Honeypot anti-spam trap (hidden from real users) */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="enq-website">Leave empty</label>
                  <input
                    id="enq-website"
                    type="text"
                    tabIndex={-1}
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                {/* Step 1: Service */}
                <div className="space-y-2">
                  <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                    1. What are you looking for?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {serviceOptions.map((option) => {
                      const active = service === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setService(option)}
                          className={`min-h-[44px] px-4 py-2 text-base font-medium rounded-lg border transition-colors text-left ${
                            active
                              ? 'bg-[#1B43B8] text-white border-[#1B43B8] shadow-xs'
                              : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50 hover:text-slate-900'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Transmission & Area */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
                  <div className="sm:col-span-4 space-y-2">
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                      2. Gearbox
                    </p>
                    <div className={`grid gap-2 ${transmissionOptions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {transmissionOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setTransmission(opt)}
                          className={`min-h-[44px] py-2 px-3 text-base font-semibold rounded-lg border transition-colors ${
                            transmission === opt
                              ? 'bg-[#0F276F] text-white border-[#0F276F]'
                              : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-8 space-y-2">
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                      3. Pick-up area (Coventry only · CV1–CV6)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {AREA_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setArea(opt)}
                          className={`min-h-[44px] px-3.5 py-2 text-base font-medium rounded-lg border transition-colors ${
                            area === opt
                              ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                              : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Step 3: Experience */}
                <div className="space-y-2">
                  <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                    4. Driving experience
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {EXPERIENCE_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setExperience(opt)}
                        className={`min-h-[44px] px-3.5 py-2 text-base font-medium rounded-lg border transition-colors ${
                          experience === opt
                            ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                            : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 4: Preferred Days & Time */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                      5. Preferred days
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {DAY_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPreferredDay(opt)}
                          className={`min-h-[44px] px-3 py-2 text-base font-medium rounded-lg border transition-colors ${
                            preferredDay === opt
                              ? 'bg-[#0F276F] text-white border-[#0F276F]'
                              : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                      6. Preferred time
                    </p>
                    <div className="flex flex-col gap-2">
                      {TIME_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPreferredTime(opt)}
                          className={`min-h-[44px] px-3.5 py-2 text-base font-medium rounded-lg border text-left transition-colors ${
                            preferredTime === opt
                              ? 'bg-[#0F276F] text-white border-[#0F276F]'
                              : 'bg-[#F7F8FB] text-slate-700 border-slate-200 hover:border-[#1B43B8]/50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Step 5: Contact Details */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <p className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#475569]">
                    7. Your contact details (never saved on disk)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name *"
                      aria-label="Your name"
                      className="min-h-[44px] w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                    />
                    <input
                      type="tel"
                      required
                      maxLength={24}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Mobile / phone number *"
                      aria-label="Mobile or phone number"
                      className="min-h-[44px] w-full px-3.5 py-2.5 text-base font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                    />
                    <input
                      type="text"
                      maxLength={12}
                      value={postcode}
                      onChange={(e) => setPostcode(e.target.value.toUpperCase())}
                      placeholder="e.g. CV3 2AB"
                      aria-label="Coventry pick-up postcode"
                      className="min-h-[44px] w-full px-3.5 py-2.5 text-base font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                    />
                    <input
                      type="email"
                      maxLength={120}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email (optional)"
                      aria-label="Email address optional"
                      className="min-h-[44px] w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                    />
                  </div>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note (e.g. test date booked, preferred lesson times, nervous beginner...)"
                    aria-label="Optional enquiry note"
                    className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]/30 focus:border-[#1B43B8]"
                  />

                  <label className="flex items-start gap-2.5 text-[13px] text-[#475569] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreedPrivacy}
                      onChange={(e) => setAgreedPrivacy(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-[#1B43B8] shrink-0"
                    />
                    <span>
                      I agree to Ignite Driving Academy responding to my enquiry under the{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegalDoc('privacy')}
                        className="min-h-[44px] inline-flex items-center text-[#1B43B8] font-medium underline"
                      >
                        Privacy Policy
                      </button>{' '}
                      and{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegalDoc('terms')}
                        className="min-h-[44px] inline-flex items-center text-[#1B43B8] font-medium underline"
                      >
                        Terms &amp; Conditions
                      </button>
                      . Credit card charges may apply for all payment methods.
                    </span>
                  </label>
                </div>

                {error && <p className="text-base font-medium text-red-700">{error}</p>}

                <div className="flex flex-col sm:flex-row gap-3">
                  <a
                    href={buildWhatsAppUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    Tap to WhatsApp Enquiry
                  </a>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-bold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="w-4 h-4" aria-hidden="true" />
                    )}
                    {submitting ? 'Preparing securely…' : 'Send Secure Enquiry'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right: One-Tap Contact Us Hub */}
          <div id="contact" className="lg:col-span-5 space-y-4">
            <div className="ignite-obsidian-band gold-rule-top text-white border border-[#F2C144]/35 rounded-3xl p-7 sm:p-8 space-y-6 shadow-[0_28px_64px_-22px_rgba(4,10,29,0.72)] leading-[1.5]">
              <div className="space-y-2">
                <p className="eyebrow-luxury text-[#FAE392]">
                  Contact Us · One-Tap Direct
                </p>
                <h3 className="text-2xl font-extrabold tracking-tight text-white">
                  Speak with {settings.leadInstructorName}
                </h3>
                <p className="text-base font-semibold text-[#FAE392]">
                  Call or msg on {settings.phoneNumber} direct or on WhatsApp
                </p>
                <p className="text-[13px] text-[#CBD5E1] leading-[1.5]">
                  DVSA Approved Driving Instructor (ADI) · Independent Coventry Academy (formerly Lucky Driving School Coventry)
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <a
                  href={phoneHref}
                  className="min-h-[44px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white text-[#0A1B4D] hover:bg-amber-50 transition-colors"
                >
                  <span className="inline-flex items-center gap-3">
                    <Phone className="w-5 h-5 text-[#1B43B8] shrink-0" aria-hidden="true" />
                    <span>
                      <span className="block text-[13px] font-semibold uppercase tracking-[0.05em] text-[#475569]">Tap to Call</span>
                      <span className="block text-base font-mono font-extrabold">{settings.phoneNumber}</span>
                    </span>
                  </span>
                  <span className="text-base font-bold text-[#1B43B8]">Call</span>
                </a>

                <a
                  href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                    `Hi Ignite Driving Academy, I'm enquiring about ${service} (${transmission}) in ${area}${
                      postcode.trim() ? ` (${postcode.trim().toUpperCase()})` : ''
                    }. [Source: Website]`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1FAF38] text-white hover:bg-[#18912C] transition-colors"
                >
                  <span className="inline-flex items-center gap-3">
                    <MessageCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="block text-[13px] font-medium text-emerald-100">Fastest Reply</span>
                      <span className="block text-base font-bold">Message on WhatsApp</span>
                    </span>
                  </span>
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>

                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={smsHref}
                    className="min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-base font-semibold text-white transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                    Send SMS
                  </a>
                  <button
                    type="button"
                    onClick={onOpenConcierge}
                    className="min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-base font-bold text-[#0A1B4D] transition-colors"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Ask Alisha (AI Assistant)
                  </button>
                </div>

                <a
                  href={settings.googleReviewsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-base text-slate-100 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Star className="w-4 h-4 fill-[#F59E0B] text-[#F59E0B] shrink-0" aria-hidden="true" />
                    <span>
                      <strong>{settings.googleRating.toFixed(1)} ★</strong> on Google ({settings.googleReviewCount} reviews)
                    </span>
                  </span>
                  <ExternalLink className="w-4 h-4 text-[#CBD5E1] shrink-0" aria-hidden="true" />
                </a>
              </div>

              <div className="pt-4 border-t border-white/10 space-y-2.5 text-[13px] text-[#CBD5E1]">
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-white text-base">Lesson &amp; Enquiry Hours</p>
                    <p>Monday – Saturday: 08:00 – 20:00 · Sunday: By prior arrangement only</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-white text-base">Lesson Start &amp; Pick-Up Policy</p>
                    <p>All lessons start in Coventry — pick-up from Coventry postcodes only (CV1–CV6). We can take you to Warwick (Wedgnock House) or Nuneaton (Vernons Lane) for practice and practical tests only. No pick-up from Warwick or Nuneaton.</p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10">
                <p className="text-[13px] font-mono font-semibold uppercase tracking-[0.05em] text-[#CBD5E1] mb-2">
                  Follow Ignite Driving Academy
                </p>
                <SocialLinksRow settings={settings} tone="dark" />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 text-[13px] text-[#475569] leading-[1.5] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong className="text-slate-900">No card or personal details leaked:</strong> Payment card numbers are never stored or logged on our website or server. Prices are always enforced server-side.
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

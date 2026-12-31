import {
  ArrowRight,
  Award,
  BadgeCheck,
  Car,
  ExternalLink,
  MapPin,
  MessageCircle,
  Newspaper,
  Phone,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import type { LegalDocId, SiteSettings } from '../types';
import { AnimatedHubIcon, type HubIconKind } from './AnimatedHubIcon';
import { SafeImage } from './SafeImage';

interface AcademyExtrasProps {
  settings: SiteSettings;
  onOpenLegalDoc: (doc: LegalDocId) => void;
  onOpenConcierge: () => void;
  onOpenCustomerPortal: () => void;
}

function toUkWhatsAppDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('0')) return `44${digits.slice(1)}`;
  return digits.startsWith('44') ? digits : `44${digits}`;
}

export function LearnersHubSection({
  settings,
  onOpenCustomerPortal,
}: AcademyExtrasProps) {
  const cards: Array<{
    title: string;
    desc: string;
    href?: string;
    onClick?: () => void;
    cta: string;
    iconKind: HubIconKind;
  }> = [
    {
      title: 'Test Day Car Hire',
      desc: '2 hours minimum (£68) or 2.5 hours (£85) leaving close to the test centre — exclusively for current Ignite Driving Academy learners.',
      href: '#test-day-hire',
      cta: 'View Test Day Car Hire',
      iconKind: 'test_hire',
    },
    {
      title: 'Prices',
      desc: 'Manual lessons (£36 / £68 / £170 / £330 / £640) and 1-to-1 intensive courses (£500 / £900 / £1,300 / £1,700 — practical test fee not included).',
      href: '#pricing',
      cta: 'View Lesson Prices',
      iconKind: 'prices',
    },
    {
      title: 'Payment Policy',
      desc: `Provisional slots require payment 3 days prior (5d, 3d & 48h email reminders). 24+ hrs cancellation = full refund or free reschedule (${settings.phoneNumber}).`,
      href: '#payment-policy',
      cta: 'View Payment Policy',
      iconKind: 'policy',
    },
    {
      title: 'Theory Simulator',
      desc: 'Practise DVSA-style multiple-choice questions, road signs, and hazard perception dashcam clips directly on your phone or desktop.',
      href: '#theory-simulator',
      cta: 'Start Theory Simulator',
      iconKind: 'theory',
    },
    {
      title: 'Roundabout Guide',
      desc: 'Satellite layouts and lane discipline for Bedworth double mini, Longford Island, M6 J3, Ricoh, Three Spires & Gallagher.',
      href: '#roundabouts',
      cta: 'Study Roundabout Guide',
      iconKind: 'roundabouts',
    },
    {
      title: 'Marking Sheet',
      desc: 'See a real DVSA practical test Form DL25 marking sheet and learn how minor, serious, and dangerous faults are scored.',
      href: '#examiner-sheet',
      cta: 'Inspect Marking Sheet',
      iconKind: 'marking_sheet',
    },
    {
      title: 'Learners Portal',
      desc: 'Sign in or create an account to track hours remaining, lessons taken, paid email receipts, all 27 DVSA skills & refunds.',
      onClick: onOpenCustomerPortal,
      cta: 'Open Learners Portal',
      iconKind: 'portal',
    },
    {
      title: 'How the Practical Test Works (~40 Mins)',
      desc: 'Step-by-step test timeline, 20m eyesight test, 1-of-4 manoeuvres, 1-in-3 emergency stop & exact examiner wordings.',
      href: '#practical-test-guide',
      cta: 'Explore Practical Test',
      iconKind: 'practical_test',
    },
    {
      title: 'Show Me, Tell Me Questions (21 Q&As)',
      desc: 'Practise all 14 pre-drive "Tell Me" questions and 7 on-the-move "Show Me" vehicle safety checks with self-test quiz mode.',
      href: '#show-me-tell-me',
      cta: 'Revise Safety Checks',
      iconKind: 'show_me',
    },
  ];

  return (
    <section id="learners-hub" className="py-20 md:py-26 border-t border-slate-200/80 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-12">
          <div className="max-w-2xl space-y-2.5">
            <p className="eyebrow-luxury text-[#1B43B8]">
              Client Centered Coaching · Skills for Life
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
              Learners Hub.
            </h2>
            <p className="text-base text-slate-600 leading-[1.5] pt-1">
              Built around <strong className="text-[#061133]">Client Centered Coaching</strong> and <strong className="text-[#061133]">Skills for Life</strong> — quick access to test day car hire, prices, payment policy, theory simulator, local roundabout guide, marking sheet, and your Learners Portal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <button
              type="button"
              onClick={onOpenCustomerPortal}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-bold text-white bg-[#0A1B4D] hover:bg-[#1639A6] rounded-xl shadow-md transition whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
              Learners Portal Sign In
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {cards.map((card, idx) => {
            const inner = (
              <>
                <div className="space-y-3 leading-[1.5]">
                  <div className="flex items-center justify-between">
                    <AnimatedHubIcon kind={card.iconKind} />
                    <span className="font-mono text-[13px] font-semibold text-slate-600">
                      0{idx + 1}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#061133] group-hover:text-[#1B43B8] transition-colors">
                    {card.title}
                  </h3>
                  <p className="text-base text-slate-600 leading-[1.5]">{card.desc}</p>
                </div>
                <span className="mt-6 min-h-[44px] inline-flex items-center gap-1.5 text-base font-bold text-[#1B43B8]">
                  {card.cta}
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </span>
              </>
            );
            return card.href ? (
              <a
                key={card.title}
                href={card.href}
                className="group luxury-light-card luxury-card-hover rounded-2xl p-6 sm:p-7 flex flex-col justify-between leading-[1.5]"
              >
                {inner}
              </a>
            ) : (
              <button
                key={card.title}
                type="button"
                onClick={card.onClick}
                className="group luxury-light-card luxury-card-hover rounded-2xl p-6 sm:p-7 flex flex-col justify-between text-left leading-[1.5]"
              >
                {inner}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function AboutAcademySection({ settings }: { settings: SiteSettings }) {
  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const waHref = `https://wa.me/${toUkWhatsAppDigits(settings.phoneNumber)}?text=${encodeURIComponent(
    'Hi Ignite Driving Academy, I would like to ask about starting driving lessons.'
  )}`;

  const offeredModes = [
    settings.manualLessonsEnabled ? 'Manual' : null,
    settings.automaticLessonsEnabled ? 'Automatic' : null,
    settings.intensiveCoursesEnabled ? 'Intensive Courses' : null,
  ]
    .filter(Boolean)
    .join(' & ') || 'Manual & Intensive Courses';

  const pillars = [
    {
      icon: Car,
      title: 'Modern Dual-Control Car',
      detail: `Clean, comfortable, air-conditioned vehicle tailored for ${offeredModes}, fitted with professional dual controls and full tuition insurance.`,
    },
    {
      icon: BadgeCheck,
      title: 'DVSA Approved ADI & Pass Plus Instructor',
      detail: 'Registered Pass Plus Instructor delivering client-centered coaching across all 27 DVSA Ready to Pass? skills to help reduce recurring faults.',
    },
    {
      icon: ShieldCheck,
      title: 'NSPCC Safeguarding Certified (CPD)',
      detail: 'Completed NSPCC Learning courses: Introduction to Safeguarding & Child Protection (18/08/2026) and Keeping 16 to 25 Year Olds Safe from Abuse (19/08/2026).',
    },
    {
      icon: Star,
      title: `${settings.googleRating.toFixed(1)} ★ · ${settings.googleReviewCount} Google Reviews`,
      detail: `Previously trading as Lucky Driving School Coventry — ${settings.googleReviewCount} verified five-star Google reviews praising calm coaching.`,
    },
    {
      icon: MapPin,
      title: 'Bayton Road DTC Specialists',
      detail: 'Serving Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave & Willenhall (2 hrs lesson recommended).',
    },
  ];

  return (
    <section id="about" className="ignite-obsidian-band gold-rule-top py-20 md:py-28 border-t border-[#F2C144]/25 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 space-y-7">
          <div className="space-y-3">
            <p className="eyebrow-luxury text-[#FAE392]">
              About Ignite Driving Academy · Coventry
            </p>
            <h2 className="text-3xl sm:text-4xl md:text-[2.65rem] font-extrabold tracking-[-0.025em] text-white leading-[1.08]">
              Independent local tuition built around safe driving for life.
            </h2>
            <p className="text-base text-slate-300 leading-[1.5]">
              Led by <strong className="text-white">{settings.leadInstructorName}</strong> — DVSA Approved Driving Instructor (ADI),{' '}
              <strong className="text-[#FAE392]">Registered Pass Plus Instructor</strong>, and{' '}
              <strong className="text-[#FAE392]">NSPCC Safeguarding Certified</strong> (previously trading as{' '}
              <strong className="text-white">Lucky Driving School Coventry</strong>).{' '}
              <strong className="text-white">IGNITE DRIVING ACADEMY</strong> is a{' '}
              <strong className="text-[#FAE392]">completely independent Coventry driving school</strong>.{' '}
              <strong className="text-[#FAE392]">All driving lessons start in Coventry (pick-up CV1–CV6 only)</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="gold-hairline-card luxury-card-hover rounded-2xl p-5 space-y-2 leading-[1.5]"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#F2C144]/15 border border-[#F2C144]/30 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-white">{item.title}</h3>
                  <p className="text-base text-slate-300 leading-[1.5]">{item.detail}</p>
                </div>
              );
            })}
          </div>

          <div className="gold-hairline-card rounded-2xl p-5 border border-[#F2C144]/35 bg-[#F2C144]/[0.07] space-y-2 leading-[1.55]">
            <p className="font-mono text-[13px] font-bold uppercase tracking-[0.06em] text-[#FAE392]">
              Expanding soon
            </p>
            <p className="text-base text-slate-200">
              Demand for lessons keeps growing, so I&rsquo;m working towards adding more DVSA-approved instructors to the Ignite team. For now, every lesson is taught by me personally.{' '}
              <a
                href={`https://wa.me/${toUkWhatsAppDigits(settings.phoneNumber)}?text=${encodeURIComponent(
                  'Hi Ignite Driving Academy, please let me know when new lesson availability opens up.'
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#FAE392] underline decoration-[#F2C144]/70 underline-offset-4 hover:text-white transition-colors"
              >
                Message me on WhatsApp
              </a>{' '}
              to be first to know when new availability opens up.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <a
              href={phoneHref}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-extrabold text-[#050D26] bg-gradient-to-r from-[#D99B16] via-[#F8D468] to-[#D49617] hover:brightness-105 rounded-xl shadow-lg transition"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              Call {settings.phoneNumber}
            </a>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-xl shadow-lg transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              Message on WhatsApp
            </a>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-5">
          <div className="gold-rule-top group rounded-2xl overflow-hidden border border-[#F2C144]/35 bg-[#021238] shadow-[0_32px_72px_-22px_rgba(0,0,0,0.82)]">
            <div className="w-full min-h-[280px] sm:min-h-[340px] bg-[#021238] flex items-center justify-center p-5 sm:p-6 overflow-hidden">
              <SafeImage
                src="/assets/aistudio/grok_1798740062209_94d1643e.jpg"
                alt="Pass Plus Registered Instructor official badge for Ignite Driving Academy"
                loading="lazy"
                className="max-h-[320px] w-auto h-full object-contain rounded-lg transition-transform duration-500 group-hover:scale-[1.03]"
                fallbackTitle="Pass Plus Registered Instructor · Ignite Driving Academy"
              />
            </div>
            <div className="px-6 py-4 bg-[#040B20] border-t border-[#F2C144]/25 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="font-semibold text-white">
                Pass Plus Registered Instructor · DVSA Approved ADI
              </span>
              <span className="font-mono font-bold text-[#FAE392] tracking-[0.04em]">
                ADI &amp; Registered Pass Plus · {settings.phoneNumber}
              </span>
            </div>
          </div>

          {/* Verified NSPCC Learning CPD-Certified Safeguarding Certificates */}
          <div className="gold-hairline-card rounded-2xl p-4 sm:p-5 border border-[#F2C144]/30 bg-white/[0.04] space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#F2C144] shrink-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-bold uppercase tracking-[0.04em] text-[#FAE392]">
                NSPCC Safeguarding Certificates (CPD Certified)
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  src: '/assets/aistudio/Screenshot_20261225_224042_com_hihonor_hnoffice_PDFPhoneActivity1_5507969f.jpg',
                  title: 'Introduction to Safeguarding & Child Protection',
                  date: 'Completed 18/08/2026 · CPD Certified',
                },
                {
                  src: '/assets/aistudio/Screenshot_20261225_224027_com_hihonor_hnoffice_PDFPhoneActivity0_bdb4a872.jpg',
                  title: 'Keeping 16 to 25 Year Olds Safe from Abuse',
                  date: 'Completed 19/08/2026 · CPD Certified',
                },
              ].map((cert) => (
                <a
                  key={cert.src}
                  href={cert.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group rounded-xl overflow-hidden bg-white border border-slate-200/80 hover:border-[#F2C144] transition-colors flex flex-col"
                >
                  <div className="aspect-[3/4] w-full overflow-hidden bg-white">
                    <img
                      src={cert.src}
                      alt={`NSPCC Learning certificate for ${settings.leadInstructorName}: ${cert.title}`}
                      loading="lazy"
                      className="w-full h-full object-cover object-center scale-[1.18] transition-transform duration-300 group-hover:scale-[1.22]"
                    />
                  </div>
                  <div className="px-3 py-2 bg-[#040B20] border-t border-[#F2C144]/25">
                    <p className="text-xs font-semibold text-white leading-snug">{cert.title}</p>
                    <p className="text-[11px] text-[#FAE392] mt-0.5">{cert.date}</p>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function JoinTeamSection({ settings }: { settings: SiteSettings }) {
  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const waHref = `https://wa.me/${toUkWhatsAppDigits(settings.phoneNumber)}?text=${encodeURIComponent(
    'Hi Mohammed Farukh Khan, I am a driving instructor (ADI/PDI) interested in joining Ignite Driving Academy.'
  )}`;

  const benefits = [
    {
      icon: Users,
      title: 'Steady Local Learner Demand',
      detail: 'Backed by 91 five-star Google reviews across Coventry, Bedworth, Exhall, Nuneaton, and Warwick.',
    },
    {
      icon: ShieldCheck,
      title: 'Flexible Diary & Full Support',
      detail: 'Choose your own hours and postcodes — full-time or part-time manual and automatic opportunities.',
    },
    {
      icon: Award,
      title: 'Modern Digital Tools',
      detail: 'Access our 27-skill DVSA tracker, lesson balance alerts, pass-photo branding, and Alisha AI enquiries.',
    },
  ];

  return (
    <section id="join-team" className="py-20 md:py-26 border-t border-slate-200/80 bg-[#F6F7FB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="gold-rule-top luxury-light-card rounded-3xl p-7 sm:p-11 space-y-10 leading-[1.5]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <p className="eyebrow-luxury text-[#AD7508]">
                Instructor opportunities · Coventry, Warwick &amp; Nuneaton
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
                Join Our Team.
              </h2>
              <p className="text-base text-slate-600 leading-[1.5] pt-1">
                Are you a friendly, reliable DVSA Approved Driving Instructor (ADI) or Part 3 trainee (PDI) with a modern dual-control car? Speak directly with {settings.leadInstructorName} in confidence about driving with IGNITE DRIVING ACADEMY.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-xl shadow-sm transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                WhatsApp to Apply
              </a>
              <a
                href={phoneHref}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#1639A6] border border-[#F2C144]/35 rounded-xl shadow-sm transition-colors whitespace-nowrap"
              >
                <Phone className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
                Call {settings.phoneNumber}
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-slate-200/80">
            {benefits.map((b, idx) => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="space-y-2.5 leading-[1.5]">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-[#0A1B4D] text-[#F2C144] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[13px] font-bold tracking-[0.05em] text-[#AD7508]">
                      0{idx + 1}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#061133] pt-1">{b.title}</h3>
                  <p className="text-base text-slate-600 leading-[1.5]">{b.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

const OFFICIAL_DVSA_LINKS = [
  {
    tag: 'GOV.UK Syllabus',
    title: 'National Standard for Driver & Rider Training',
    summary:
      'Official Department for Transport & DVSA competence standard defining safe, client-centred UK driving instruction and assessment.',
    href: 'https://www.gov.uk/government/publications/national-standard-for-driver-and-rider-training',
    label: 'Read National Standard on GOV.UK',
  },
  {
    tag: 'Practical Test',
    title: 'Book, Check or Change Your Driving Test',
    summary:
      'Always confirm your Ignite instructor is available before booking or moving your Coventry, Warwick, or Nuneaton practical test slot.',
    href: 'https://www.gov.uk/book-driving-test',
    label: 'Open GOV.UK practical booking',
  },
  {
    tag: 'Theory & Rules',
    title: 'The Official Highway Code Updates',
    summary:
      'Stay up to date with the latest UK road-user hierarchy, smart motorways, pedestrian crossing priority, and roundabout rules.',
    href: 'https://www.gov.uk/guidance/the-highway-code',
    label: 'Read The Highway Code on GOV.UK',
  },
  {
    tag: 'Official Campaign',
    title: 'DVSA “Ready to Pass?” Guidance',
    summary:
      'Make sure you can drive safely and independently across all 27 official skills and pass mock tests before attending your practical exam.',
    href: 'https://readytopass.campaign.gov.uk/',
    label: 'Visit readytopass.campaign.gov.uk',
  },
];

export function DvsaNewsSection() {
  return (
    <section id="dvsa-news" className="py-20 md:py-26 border-t border-slate-200/80 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-12 space-y-2.5">
          <p className="eyebrow-luxury text-[#1B43B8]">
            Official UK driver updates
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
            DVSA News &amp; Essential Links.
          </h2>
          <p className="text-base text-slate-600 leading-[1.5] pt-1">
            Direct official GOV.UK and DVSA resources — always verify test bookings and rule changes on the official government portal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {OFFICIAL_DVSA_LINKS.map((item) => (
            <a
              key={item.title}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group luxury-light-card luxury-card-hover rounded-2xl p-6 flex flex-col justify-between leading-[1.5]"
            >
              <div className="space-y-2.5">
                <p className="inline-flex items-center gap-1.5 font-mono text-[13px] font-bold uppercase tracking-[0.05em] text-[#AD7508]">
                  <Newspaper className="w-4 h-4" aria-hidden="true" />
                  {item.tag}
                </p>
                <h3 className="text-lg font-bold text-[#061133] group-hover:text-[#1B43B8] leading-snug transition-colors">
                  {item.title}
                </h3>
                <p className="text-base text-slate-600 leading-[1.5]">{item.summary}</p>
              </div>
              <span className="mt-6 pt-4 border-t border-slate-100 min-h-[44px] inline-flex items-center justify-between gap-1.5 text-base font-bold text-[#1B43B8]">
                <span className="truncate">{item.label}</span>
                <ExternalLink
                  className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

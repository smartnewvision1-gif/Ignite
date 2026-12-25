import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { ALL_LESSON_PACKAGES, getPackagePrice } from '../data/seedData';
import type { LegalDocId, LessonPackageId, SiteSettings } from '../types';

type FaqCategory = 'All' | 'Pick-Up & Lessons' | 'Prices & Offers' | 'Refunds & Notice' | 'Learners Portal & Tests';

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'All'>;
  question: string;
  answer: string;
}

const FAQ_CATEGORIES: FaqCategory[] = [
  'All',
  'Pick-Up & Lessons',
  'Prices & Offers',
  'Refunds & Notice',
  'Learners Portal & Tests',
];

export function FaqSection({
  settings,
  onOpenCustomerPortal,
  onOpenLegalDoc,
}: {
  settings: SiteSettings;
  onOpenCustomerPortal: () => void;
  onOpenLegalDoc: (doc: LegalDocId) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<FaqCategory>('All');
  const [openId, setOpenId] = useState<string>('faq-pickup');

  const faqs: FaqItem[] = [
    {
      id: 'faq-pickup',
      category: 'Pick-Up & Lessons',
      question: 'Where do Ignite Driving Academy driving lessons start?',
      answer:
        'All driving lessons start in Coventry (pick-up strictly from Coventry postcodes CV1–CV6 only), including Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave, and Willenhall (2 hrs lesson recommended). We prepare learners specifically around Coventry DVSA Practical Test Centre (Bayton Road Industrial Estate, Exhall, CV7 9EJ), and can also take you to Warwick or Nuneaton for route practice and practical tests — there is no pick-up in Warwick or Nuneaton.',
    },
    {
      id: 'faq-payment-policy',
      category: 'Refunds & Notice',
      question: 'How does the 3-day payment policy confirm my booking?',
      answer:
        'You can submit a booking request anytime without immediate payment, but your slot is provisional and not confirmed or guaranteed until paid. Automated email reminders fire at 5 days, 3 days (payment deadline), and 48 hours prior to remind you to confirm your slot. Confirmed bookings cancelled 24+ hours ahead receive a full refund or free reschedule.',
    },
    {
      id: 'faq-coaching',
      category: 'Pick-Up & Lessons',
      question: 'How are lessons taught and why are 2-hour sessions recommended?',
      answer:
        'All tuition uses Client-Centered Coaching and Structured Lessons aligned with the official 27 DVSA Ready to Pass? skills and GOV.UK National Standard for Driver and Rider Training. Two-hour sessions (2 hrs lesson recommended across Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave & Willenhall) give full time around Bayton Road test routes and local roundabouts without rushing.',
    },
    {
      id: 'faq-refunds',
      category: 'Refunds & Notice',
      question: 'What is Ignite Driving Academy’s 14-day cancellation right?',
      answer:
        "You can cancel your booking or package within 14 days of purchase and receive a refund of any lessons not yet taken. If you ask us to start lessons within the 14 days, we'll deduct the proportionate cost of lessons already delivered. For example, if you take 2 hours of a 10-hour block, we refund the remaining 8 hours at the block rate. Refunds go to your original payment method within 14 days of your cancellation. (14-day full refund guarantee on unused lessons.)",
    },
    {
      id: 'faq-cancellation',
      category: 'Refunds & Notice',
      question: 'How do I change or cancel a lesson?',
      answer: `Give at least 24 hours' notice to change, refund or credit a lesson. Under 24 hours' notice, or if you aren't at the pick-up point within 15 minutes of the agreed time, the full lesson fee is charged. We may waive this for genuine emergencies. To cancel, message or call ${settings.phoneNumber}.`,
    },
    {
      id: 'faq-prices',
      category: 'Prices & Offers',
      question: 'How much do driving lessons, blocks, and intensive courses cost?',
      answer: (() => {
        const priceFor = (id: LessonPackageId) => {
          const pkg = ALL_LESSON_PACKAGES.find((p) => p.id === id);
          return pkg ? getPackagePrice(pkg, settings) : 0;
        };
        const p1 = priceFor('single1');
        const p2 = priceFor('single2');
        const p5 = priceFor('block5');
        const p10 = priceFor('block10');
        const p20 = priceFor('block20');
        const i10 = priceFor('intensive10');
        const i20 = priceFor('intensive20');
        const i30 = priceFor('intensive30');
        const i40 = priceFor('intensive40');
        return `Manual Driving Lessons are £${p1.toLocaleString('en-GB')} (1 hr · £${p1}/hr), £${p2.toLocaleString('en-GB')} (2 hrs · £${Math.round(p2 / 2)}/hr), £${p5.toLocaleString('en-GB')} (5 hrs · £${Math.round(p5 / 5)}/hr), £${p10.toLocaleString('en-GB')} (10 hrs · £${Math.round(p10 / 10)}/hr), and £${p20.toLocaleString('en-GB')} (20 hrs · £${Math.round(p20 / 20)}/hr), paid in full upfront via Manual Bank Transfer or card with no booking fees or instalments.${settings.studentDiscountEnabled ? ` Promotional offer active: ${settings.discountPct}% off block bookings for verified students, paid in full (ID required).` : ''} Intensive Driving Courses (Manual, 1-to-1) are £${i10.toLocaleString('en-GB')} (10 hrs), £${i20.toLocaleString('en-GB')} (20 hrs), £${i30.toLocaleString('en-GB')} (30 hrs), and £${i40.toLocaleString('en-GB')} (40 hrs). Practical test fee is not included.`;
      })(),
    },
    {
      id: 'faq-portal',
      category: 'Learners Portal & Tests',
      question: 'What can I access in the Learners Portal?',
      answer:
        'Create your free learner account or sign in from the top Menu or Learners Hub to view your hours booked and hours remaining, completed lessons taken, paid email receipts, your live 27-skill DVSA progress scores, and refund requests.',
    },
    {
      id: 'faq-practical-test',
      category: 'Learners Portal & Tests',
      question: 'How long is the UK practical driving test and what happens during it?',
      answer:
        'The practical test lasts roughly 40 minutes of driving (plus checks & debrief). You complete a 20m eyesight test, 1 Tell Me question before moving off, ~20 minutes of Sat-Nav or road-sign independent driving, 1 Show Me check on the move, 1 reversing manoeuvre (chosen from 4 options), and an Emergency Stop on about 1 in 3 tests. Maximum 15 driving faults (0 serious/dangerous) are allowed on Form DL25.',
    },
    {
      id: 'faq-instructor',
      category: 'Pick-Up & Lessons',
      question: 'Who runs Ignite Driving Academy in Coventry?',
      answer: `Ignite Driving Academy is led independently in Coventry by ${settings.leadInstructorName} — DVSA Approved Driving Instructor (ADI), Registered Pass Plus Instructor, and NSPCC Safeguarding Certified (CPD-certified: Introduction to Safeguarding & Child Protection, 18/08/2026; Keeping 16 to 25 Year Olds Safe from Abuse, 19/08/2026), previously trading as Lucky Driving School Coventry, with ${settings.googleRating.toFixed(1)}★ across ${settings.googleReviewCount} Google reviews. Current focus: ${
        [
          settings.manualLessonsEnabled ? 'Manual driving lessons' : null,
          settings.intensiveCoursesEnabled ? 'Intensive courses' : null,
          settings.automaticLessonsEnabled ? 'Automatic lessons' : null,
        ]
          .filter(Boolean)
          .join(', ') || 'Manual driving lessons & Intensive courses'
      }.`,
    },
  ];

  const visibleFaqs =
    selectedCategory === 'All'
      ? faqs
      : faqs.filter((item) => item.category === selectedCategory);

  return (
    <section id="faq" className="py-20 md:py-26 border-t border-slate-200/80 bg-[#F6F7FB]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-2.5">
            <p className="eyebrow-luxury text-[#1B43B8]">
              Frequently Asked Questions · Coventry CV1–CV6
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.025em] text-[#061133] leading-[1.08]">
              Everything You Need to Know.
            </h2>
            <p className="text-base text-[#475569] leading-[1.5] pt-1">
              Clear answers on Coventry pickup coverage, lesson blocks, our 14-day refund protection, 24-hour notice rules, and your Learners Portal.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomerPortal}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-bold text-white bg-[#0A1B4D] hover:bg-[#1639A6] rounded-xl shadow-xs whitespace-nowrap self-start md:self-auto transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-[#F2C144]" aria-hidden="true" />
            Open Learners Portal
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter frequently asked questions"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200/90 rounded-xl mb-8"
        >
          {FAQ_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={selectedCategory === category}
              onClick={() => setSelectedCategory(category)}
              className={`min-h-[44px] px-4 py-2 text-base font-semibold rounded-lg transition-colors whitespace-nowrap ${
                selectedCategory === category
                  ? 'bg-[#0A1B4D] text-white shadow-xs'
                  : 'text-[#475569] hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Accordion List */}
        <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-200/80 shadow-xs overflow-hidden leading-[1.5]">
          {visibleFaqs.map((item, idx) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${item.id}`}
                  onClick={() => setOpenId(isOpen ? '' : item.id)}
                  className="min-h-[44px] w-full px-6 py-5 flex items-center justify-between gap-4 text-left hover:bg-[#F8F9FD] transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[13px] text-[#475569]">
                      <span className="font-mono font-semibold text-[#AD7508] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                    </div>
                    <p className="text-base font-bold text-[#061133] leading-[1.5]">
                      {item.question}
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-[#1B43B8] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div
                    id={`faq-panel-${item.id}`}
                    className="px-6 pb-6 pt-1 text-base text-[#475569] leading-[1.5] space-y-3"
                  >
                    <p>{item.answer}</p>
                    {(item.id === 'faq-refunds' || item.id === 'faq-cancellation') && (
                      <button
                        type="button"
                        onClick={() => onOpenLegalDoc('terms')}
                        className="min-h-[44px] inline-flex items-center text-base font-bold text-[#1B43B8] hover:underline"
                      >
                        Read Full Refund &amp; Cancellation Terms
                      </button>
                    )}
                    {item.id === 'faq-portal' && (
                      <button
                        type="button"
                        onClick={onOpenCustomerPortal}
                        className="min-h-[44px] inline-flex items-center text-base font-bold text-[#1B43B8] hover:underline"
                      >
                        Create Account or Sign In to Learners Portal
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

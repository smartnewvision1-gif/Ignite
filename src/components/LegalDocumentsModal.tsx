import { useEffect } from 'react';
import { Cookie, FileText, Printer, Shield, X } from 'lucide-react';
import type { LegalDocId, SiteSettings } from '../types';

export type CookieConsentChoice = 'all' | 'essential' | null;

interface LegalDocumentsModalProps {
  open: boolean;
  activeDoc: LegalDocId;
  onChangeDoc: (doc: LegalDocId) => void;
  onClose: () => void;
  settings: SiteSettings;
  cookieConsent: CookieConsentChoice;
  onSaveCookieConsent: (choice: 'all' | 'essential') => void;
}

const DOC_TABS: { id: LegalDocId; label: string; icon: typeof FileText }[] = [
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'privacy', label: 'Privacy Policy', icon: Shield },
  { id: 'cookies', label: 'Cookie Policy', icon: Cookie },
];

export function LegalDocumentsModal({
  open,
  activeDoc,
  onChangeDoc,
  onClose,
  settings,
  cookieConsent,
  onSaveCookieConsent,
}: LegalDocumentsModalProps) {
  const currentYear = new Date().getFullYear();
  const phoneHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Ignite Driving Academy Legal Policies"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="ignite-obsidian-band gold-rule-top text-white px-5 sm:px-7 py-5 border-b border-[#F2C144]/30 flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-[13px] font-mono font-semibold uppercase tracking-[0.05em] text-[#FAE392]">
              IGNITE DRIVING ACADEMY · Legal &amp; Compliance
            </p>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
              {activeDoc === 'terms' && 'Terms & Conditions of Driving Tuition.'}
              {activeDoc === 'privacy' && 'Privacy Policy (UK GDPR).'}
              {activeDoc === 'cookies' && 'Cookie & Local Storage Policy.'}
            </h2>
            <p className="text-[13px] text-slate-200 mt-1">
              Last updated: {currentYear} · {settings.leadInstructorName} · {settings.phoneNumber}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 text-base font-medium text-slate-200 hover:text-white border border-white/25 rounded-lg hover:bg-white/10 transition-colors"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close legal policy dialog"
              className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Policy Tabs */}
        <div className="border-b border-slate-200 bg-[#F7F8FB] px-4 sm:px-7 flex items-center gap-1 overflow-x-auto shrink-0">
          {DOC_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeDoc === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeDoc(tab.id)}
                className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-3 text-base font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#1B43B8] text-[#1B43B8] bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 text-base text-slate-700 leading-[1.5] space-y-6">
          {activeDoc === 'terms' && (
            <>
              <div className="bg-[#EEF2FC]/70 border border-[#1B43B8]/25 rounded-xl p-4 text-[13px] text-[#0F276F] leading-[1.5]">
                These Terms &amp; Conditions govern all driving lessons, block bookings, promotional offers,
                intensive courses, and test day car hire provided by{' '}
                <strong>{settings.leadInstructorName} trading as Ignite Driving Academy</strong> (operated
                independently in Coventry, previously trading as Lucky Driving School Coventry).{' '}
                <strong>All driving lessons start in Coventry (pick-up postcode CV1–CV6 only, including
                Gallagher/Ricoh/Arena &amp; Exhall area).</strong> By booking, requesting a provisional slot,
                paying for, or attending any lesson or test hire, you agree to be legally bound by these terms
                in full.
              </div>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">1. Contracting Supplier, Bookings &amp; Upfront Payment</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Responsibility for Payments &amp; Refunds:</strong> Ignite Driving Academy acts as the{' '}
                    <strong>contracting supplier</strong> for all driving lessons and packages bought through its
                    website and takes full responsibility for advance payments and eligible refunds, even though
                    lessons are delivered by self-employed DVSA Approved Driving Instructors.
                  </li>
                  <li>
                    <strong>Lesson Start &amp; Pick-Up Policy (Coventry Only):</strong> All driving lessons,
                    block bookings, introductory offers, and intensive courses{' '}
                    <strong>start in Coventry, with pick-up from Coventry postcodes only (CV1–CV6)</strong>. From
                    your Coventry pick-up point, your instructor can take you to{' '}
                    <strong>Warwick (Wedgnock House) or Nuneaton (Vernons Lane)</strong> for route practice and
                    practical driving tests only. There is{' '}
                    <strong>strictly no pick-up from Warwick or Nuneaton</strong>. Learners living outside
                    Coventry are welcome to meet their instructor at an agreed starting point within Coventry.
                  </li>
                  <li>
                    Single lessons, block bookings, promotional offers, intensive courses, and test day car hire are
                    payable <strong>in full upfront</strong> prior to the lesson or course start time (no
                    instalments or partial deposits).
                  </li>
                  <li>
                    <strong>Payment Methods &amp; Private Bank Details:</strong> We accept{' '}
                    <strong>Faster Payments / Bank Transfer (manual bank transfer — preferred)</strong> and cash.{' '}
                    Online card payments via Stripe remain disabled until connected, verified, and tested. For security against scams and
                    scraping, we do not publish our raw sort code or account number publicly on the website —{' '}
                    <strong>bank transfer details are sent securely on WhatsApp or email once your lesson slot is
                    reserved or confirmed</strong>. Uploading a transfer receipt alone does not confirm payment — funds are verified manually against our business bank account. All advertised lesson and course prices are{' '}
                    <strong>all-inclusive</strong> — in line with the UK Consumer Rights (Payment Surcharges)
                    Regulations, we charge <strong>£0 extra surcharge for personal consumer UK debit or credit
                    cards</strong>. The price shown at checkout is the exact total you pay.
                  </li>
                  <li>
                    <strong>3-Day Payment Policy &amp; Provisional Slots:</strong> You may submit a booking request
                    anytime without immediate payment, but your slot remains{' '}
                    <strong>provisional and is not confirmed or guaranteed until paid in full upfront</strong>.
                  </li>
                  <li>
                    <strong>Automated Payment Email Reminders (5d / 3d / 48h):</strong> Automated email reminders
                    fire at <strong>5 days</strong>, <strong>3 days (payment deadline)</strong>, and{' '}
                    <strong>48 hours prior</strong> to remind you to pay and confirm your slot.
                  </li>
                  <li>
                    If an outstanding balance exists or paid hours do not match booked/completed hours, Ignite
                    Driving Academy reserves the right to <strong>release provisional slots or suspend lessons</strong>{' '}
                    and send automated reminders until settled in full.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  2. Changing or Cancelling a Lesson (24 Hours&apos; Notice &amp; No-Shows)
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Changing or cancelling a lesson:</strong> Give at least{' '}
                    <strong>24 hours&apos; notice</strong> to change, refund or credit a lesson. Under 24
                    hours&apos; notice, or if you aren&apos;t at the pick-up point within{' '}
                    <strong>15 minutes</strong> of the agreed time, the full lesson fee is charged. We may waive
                    this for genuine emergencies.
                  </li>
                  <li>
                    To cancel, message or call{' '}
                    <a href={phoneHref} className="text-[#1B43B8] font-mono font-semibold underline">
                      {settings.phoneNumber}
                    </a>
                    . Late arrivals under 15 minutes still finish at the originally scheduled end time with no
                    fee reduction.
                  </li>
                  <li>
                    <strong>Unfit or Ineligible to Drive:</strong> Instructors may end or refuse a lesson if you do
                    not meet UK driving entitlement, DVSA eyesight, or safe driving footwear requirements, or if
                    you appear unfit to drive.
                  </li>
                  <li>
                    <strong>Disruptions Outside Our Control:</strong> Ignite Driving Academy cannot be held
                    liable for <strong>DVSA test cancellations, examiner strikes, severe weather, dangerous road
                    conditions, traffic delays, instructor illness, or mechanical faults outside our control</strong>.
                    Any missed tuition hours that you have paid for will be rearranged promptly at no extra cost
                    (or refunded if unused).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  3. 14-Day Cancellation Right, Block Bookings &amp; Intensive Courses
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>14-Day Cancellation Right:</strong> You can cancel your booking or package within{' '}
                    <strong>14 days of purchase</strong> and receive a refund of any lessons not yet taken. If
                    you ask us to start lessons within the 14 days, we&apos;ll deduct the proportionate cost of
                    lessons already delivered. For example, if you take 2 hours of a 10-hour block, we refund the
                    remaining 8 hours at the block rate. Refunds go to your original payment method within{' '}
                    <strong>14 days of your cancellation</strong>.
                  </li>
                  <li>
                    <strong>Contracting Supplier Responsibility:</strong> Ignite Driving Academy acts as the
                    contracting supplier for lessons and packages bought through its website and takes full
                    responsibility for advance payments and approved refunds (even though tuition is delivered by
                    self-employed instructors).
                  </li>
                  <li>
                    All block bookings, introductory taster deals, seasonal offers, and intensive courses are{' '}
                    <strong>personal to the named learner</strong> and are strictly{' '}
                    <strong>non-transferable</strong> to any other person.
                  </li>
                  <li>
                    Prepaid block hours should be completed within <strong>6 months from the date of purchase</strong>{' '}
                    unless extended in writing by Ignite Driving Academy.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  4. Test Day Car Hire — Exclusively for Ignite Driving Academy Learners
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    Test day car hire is offered{' '}
                    <strong>strictly and exclusively to current, active Ignite Driving Academy learners</strong>{' '}
                    taking regular tuition with us. External bookings or short-notice hires for non-academy
                    candidates will be declined (and if booked in error, refunded minus a £15 admin fee or
                    refused without refund if within 24 hours of the test).
                  </li>
                  <li>
                    All test day car hires <strong>start in Coventry (pick-up from Coventry postcodes CV1–CV6
                    only — strictly no pick-up from Warwick or Nuneaton)</strong>. Standard test day car hire
                    requires a <strong>2-hour minimum booking at £68.00</strong> when leaving close to the
                    practical test centre, or <strong>2.5 hours at £85.00</strong> for extended pre-test warm-up
                    and extra buffer time. Starting from Coventry, we can take current Ignite learners to
                    Warwick (Wedgnock House) or Nuneaton for their practical driving test only; extra travel
                    time beyond the standard slot must be booked and paid in advance.
                  </li>
                  <li>
                    The test day car hire fee covers the insured dual-control tuition vehicle and instructor time
                    only. It <strong>does not include the DVSA practical test booking fee</strong>.
                  </li>
                  <li>
                    <strong>Prior Confirmation Required:</strong> Learners must check and confirm their
                    instructor&apos;s availability <em>before</em> booking or changing a DVSA practical test date.
                    Ignite Driving Academy accepts no responsibility for lost DVSA fees if a test is booked
                    without written/confirmed instructor approval.
                  </li>
                  <li>
                    <strong>Absolute Right to Withhold the Car (Safety Clause):</strong> In the interest of
                    public safety, DVSA standards, and the examiner&apos;s wellbeing, your instructor reserves the{' '}
                    <strong>absolute and final right to withhold the tuition vehicle</strong> for a driving test
                    if, in the instructor&apos;s reasonable professional judgement, you have not reached a safe,
                    consistent DVSA test standard, have missed recommended preparation lessons, or appear unfit
                    to drive. Where the vehicle is withheld within 24 hours of the test due to lack of readiness
                    or fitness, the test day car hire fee and any DVSA test fee remain non-refundable.
                  </li>
                  <li>
                    On test day, you must bring your <strong>valid signed UK photocard provisional licence</strong>{' '}
                    (and any required theory pass certificate or prescription glasses/lenses). If the DVSA
                    refuses to conduct the test due to missing documents, failed eyesight check, or late arrival
                    caused by the learner, the full car hire fee remains payable.
                  </li>
                  <li>
                    If the DVSA cancels your test on the day (e.g. examiner illness or weather), the tuition car
                    hire fee for the time allocated/used remains payable; you may claim out-of-pocket expenses
                    directly from the DVSA where their compensation scheme applies.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  5. Learner Eligibility, Licence, Eyesight, Footwear &amp; Fitness to Drive
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    You confirm that you hold a valid UK provisional (or legally entitled) driving licence and
                    will present it (and a DVLA check code if requested) before your first lesson.
                  </li>
                  <li>
                    You must meet the legal DVSA eyesight requirement (reading a standard UK number plate from 20
                    metres), wear corrective glasses or contact lenses on every drive if required, and wear
                    safe, flat, secure driving footwear suitable for pedal control.
                  </li>
                  <li>
                    You must immediately notify your instructor of any medical condition, medication, penalty
                    points, disqualification, or restriction affecting your ability or legal right to drive.
                  </li>
                  <li>
                    We operate a <strong>strict zero-tolerance policy</strong> on alcohol, illegal drugs,
                    impairing substances, severe fatigue, or abusive, threatening, or disrespectful behaviour.
                    Instructors may end or refuse any lesson if you fail eligibility, eyesight, or footwear
                    requirements or appear unfit to drive.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  6. Vehicle Care, Safety Cameras &amp; Road Traffic Offences
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    Tuition vehicles are fully insured for driving tuition and practical driving tests while
                    under instructor supervision or DVSA examination. However, the learner must follow all
                    reasonable safety instructions and remains legally responsible for any{' '}
                    <strong>speeding fines, bus-lane/red-light penalties, parking fines, or licence points</strong>{' '}
                    resulting from ignoring instructor guidance.
                  </li>
                  <li>
                    Smoking and vaping are strictly prohibited inside the vehicle. Deliberate or reckless damage,
                    or interior soiling requiring specialist valeting, will be charged to the learner at actual
                    repair/cleaning cost (up to <strong>£150.00</strong> for valeting).
                  </li>
                  <li>
                    For learner safety, training review, and insurance protection, tuition vehicles may operate
                    continuous front/rear (and, where clearly signed, interior) dashcam recording.
                  </li>
                </ul>
              </section>

              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  7. Learner Photography, Videos and Promotional Content
                </h3>
                <p>
                  Ignite Driving Academy may occasionally take photographs or videos of learners to celebrate
                  achievements, including successful driving tests, milestones and other memorable moments.
                </p>
                <p>
                  With your separate permission, these photographs or videos may be used for promotional and
                  marketing purposes, including publication on our website, social media platforms, business
                  profiles and other advertising or promotional materials.
                </p>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Your choice and permission</h4>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>Participation in promotional photography is entirely voluntary.</li>
                    <li>
                      We will not publish identifiable photographs or videos for promotional purposes without
                      the appropriate permission.
                    </li>
                    <li>
                      You may decline photography or publication without affecting your driving lessons,
                      bookings or the service you receive.
                    </li>
                    <li>
                      You may withdraw your permission at any time by contacting Ignite Driving Academy.
                    </li>
                    <li>
                      Following a withdrawal request, we will take reasonable steps to remove the relevant
                      content from platforms and channels under our control. We cannot guarantee removal of
                      copies independently shared, downloaded or republished by third parties.
                    </li>
                  </ul>
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">Learners under 18</h4>
                  <p>
                    Where a learner is under 18, we will obtain appropriate permission from a parent or legal
                    guardian as well as taking account of the young person&apos;s understanding and wishes
                    before publishing identifiable promotional content.
                  </p>
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">Privacy and data protection</h4>
                  <p>
                    Photographs and videos that identify individuals are handled as personal data in accordance
                    with applicable UK data protection legislation. We will use them only for the purposes
                    explained in our privacy notice and retain them in accordance with our data retention
                    policy.
                  </p>
                </div>
                <p>
                  For questions, permission withdrawal or requests relating to photographs and videos, please
                  contact Ignite Driving Academy using the contact details published on our website (call or
                  message{' '}
                  <a href={phoneHref} className="text-[#1B43B8] font-medium hover:underline">
                    {settings.phoneNumber}
                  </a>
                  ).
                </p>
              </section>

              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  8. Practical Driving Test Readiness – Instructor&apos;s Right to Refuse Test Support
                </h3>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Our commitment to road safety</h4>
                  <p>
                    At Ignite Driving Academy, our priority is to ensure that every learner is sufficiently
                    prepared, competent and safe before attending their practical driving test.
                  </p>
                  <p>
                    Booking or paying for a practical driving test does not automatically mean that an instructor
                    is obliged to provide the vehicle or accompany the learner on the test.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Mandatory mock driving assessment</h4>
                  <p>
                    Before supporting a learner at their practical driving test, the instructor reserves the
                    right to conduct a mock driving test under realistic DVSA practical test conditions.
                  </p>
                  <p>The assessment may include:</p>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>Independent driving.</li>
                    <li>Appropriate observations and awareness.</li>
                    <li>Junctions and roundabouts.</li>
                    <li>Manoeuvres.</li>
                    <li>Hazard perception and anticipation.</li>
                    <li>Appropriate speed and positioning.</li>
                    <li>Vehicle control.</li>
                    <li>Safe decision-making and compliance with road traffic rules.</li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Grounds for refusing test support</h4>
                  <p>
                    Following the mock assessment and consideration of the learner&apos;s overall driving ability,
                    the instructor reserves the right to refuse to provide the vehicle or accompany the learner
                    to their practical driving test if:
                  </p>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>The learner commits one or more serious or dangerous faults during the mock test.</li>
                    <li>
                      The learner demonstrates unsafe driving or poor judgement that could put themselves,
                      passengers or other road users at risk.
                    </li>
                    <li>
                      The learner repeatedly demonstrates inadequate observations, vehicle control or awareness.
                    </li>
                    <li>
                      The instructor reasonably considers that the learner has not reached the required standard
                      of driving competence and safety.
                    </li>
                    <li>
                      The learner is not sufficiently prepared to undertake the practical driving test safely
                      and independently.
                    </li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Instructor&apos;s professional judgement</h4>
                  <p>
                    The final decision regarding whether the instructor is willing to provide the vehicle and
                    test-day support rests with the instructor, based on their professional assessment of the
                    learner&apos;s readiness and road safety.
                  </p>
                  <p>
                    Learners must understand that instructors cannot guarantee test readiness simply because a
                    practical test has been booked.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Communication and further lessons</h4>
                  <p>Where an instructor considers a learner not ready:</p>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>The instructor will explain the concerns and areas requiring improvement.</li>
                    <li>Further driving lessons and additional practice may be recommended.</li>
                    <li>
                      Another mock test may be arranged when the instructor considers the learner sufficiently
                      prepared.
                    </li>
                    <li>The learner may be advised to postpone or rearrange their practical test.</li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Test fees and payments</h4>
                  <p>
                    If the instructor refuses test support because the learner is not considered sufficiently
                    prepared or safe, any refund, cancellation or rescheduling arrangements will be dealt with
                    under the applicable booking terms and conditions, taking account of consumer rights and
                    any relevant third-party test fees.
                  </p>
                </div>

                <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-4 text-xs text-amber-950">
                  <strong>Important:</strong> The safety of the learner, instructor and other road users always
                  comes first. Ignite Driving Academy will not compromise road safety or professional standards
                  simply to attend a pre-booked driving test.
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  9. Safeguarding &amp; Complaints
                </h3>
                <p>
                  <strong>{settings.leadInstructorName} trading as Ignite Driving Academy</strong> (DVSA-approved
                  ADI, <strong>Registered Pass Plus Instructor</strong>, and{' '}
                  <strong>NSPCC Safeguarding Certified</strong>) aims to maintain the highest standards of
                  respect, road safety, and professionalism on every lesson. Completed CPD-certified NSPCC
                  Learning courses include <em>Introduction to safeguarding and child protection</em>{' '}
                  (18/08/2026) and <em>Keeping 16 to 25 year olds safe from abuse</em> (19/08/2026). If you have
                  any safeguarding concern, feedback, or complaint, please contact{' '}
                  <strong>{settings.leadInstructorName}</strong> directly by email at{' '}
                  <a
                    href={`mailto:${settings.businessEmail || 'ignitedrivingacademyy@gmail.com'}`}
                    className="text-[#1B43B8] font-medium hover:underline"
                  >
                    {settings.businessEmail || 'ignitedrivingacademyy@gmail.com'}
                  </a>{' '}
                  or call/WhatsApp{' '}
                  <a href={phoneHref} className="text-[#1B43B8] font-mono font-semibold hover:underline">
                    {settings.phoneNumber}
                  </a>
                  , and we will respond promptly to resolve it fairly.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  10. Limitation of Liability &amp; Governing Law
                </h3>
                <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-[13px] leading-[1.55] text-amber-950">
                  <strong>Important Disclaimer:</strong> Ignite Driving Academy and {settings.leadInstructorName} accept no liability or responsibility if a vehicle breaks down before or during a driving test, is taken off the road, is in a garage for repairs, or becomes unavailable for any other reason beyond their control. Any resulting test cancellation, postponement, or disruption is subject to the relevant DVSA policies and applicable terms and conditions.
                </div>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    While we teach to the highest DVSA-approved standards, Ignite Driving Academy gives{' '}
                    <strong>no guarantee</strong> that any learner will pass their theory or practical driving
                    test on a particular attempt or within a fixed number of hours.
                  </li>
                  <li>
                    We accept no liability for loss or damage to personal belongings left inside a tuition
                    vehicle.
                  </li>
                  <li>
                    To the maximum extent permitted by UK law, Ignite Driving Academy&apos;s total aggregate
                    liability for any claim arising from a booking shall not exceed the fee actually paid by you
                    for the specific lesson or booking in question. Nothing in these terms excludes or limits
                    liability for death or personal injury caused by negligence, fraud, or any right that cannot
                    lawfully be excluded under the Consumer Rights Act 2015.
                  </li>
                  <li>
                    These terms are governed by and construed in accordance with the{' '}
                    <strong>laws of England and Wales</strong>, and any disputes shall be subject to the
                    exclusive jurisdiction of the courts of England and Wales.
                  </li>
                </ul>
              </section>
            </>
          )}

          {activeDoc === 'privacy' && (
            <>
              <div className="bg-[#EEF2FC]/70 border border-[#1B43B8]/25 rounded-xl p-4 text-xs text-[#0F276F]">
                <strong>Data Controller: {settings.leadInstructorName} trading as Ignite Driving Academy</strong>{' '}
                (formerly Lucky Driving School Coventry) is committed to protecting your personal data in line
                with the <strong>UK GDPR</strong> and the <strong>Data Protection Act 2018</strong>. Pupil
                names, phone numbers, pickup addresses, and emails are stored solely to deliver lessons and
                manage bookings, and are never sold. All driving lessons start in Coventry (pick-up from
                Coventry CV1–CV6 postcodes only, including Gallagher/Ricoh/Arena &amp; Exhall area; Warwick and
                Nuneaton are attended for practice and practical tests only with no pick-up there).
              </div>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">1. Personal Information We Collect</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Identity &amp; Contact Data:</strong> Full name, phone number, email address, and
                    your <strong>Coventry pick-up/drop-off postcode (CV1–CV6 only)</strong>. We do not collect
                    Warwick or Nuneaton pick-up addresses because all lessons start in Coventry (learners may be
                    taken to Warwick or Nuneaton for practice and practical tests only).
                  </li>
                  <li>
                    <strong>Licensing &amp; Safety Data:</strong> Confirmation of UK provisional licence validity,
                    eyesight check status, relevant medical declarations (only where required for safe driving),
                    and theory/practical test dates and references.
                  </li>
                  <li>
                    <strong>Training &amp; Progress Data:</strong> Hours booked and completed, lesson notes, mock
                    test results, and DVSA 27 practical driving skill scores (including AI-assisted written
                    progress summaries prepared by your instructor).
                  </li>
                  <li>
                    <strong>Financial &amp; Payment Data:</strong> Amounts paid, payment dates/times, outstanding
                    balances, and tokenised transaction references. <strong>We never store or see full card
                    numbers or CVC security codes.</strong>
                  </li>
                  <li>
                    <strong>Media &amp; Safety Recordings:</strong> Optional learner achievement photographs and
                    videos (only with your separate permission, or parent/legal guardian permission for learners
                    under 18), Google reviews, plus vehicle dashcam footage recorded strictly for road safety,
                    incident verification, and insurance defence.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">2. How &amp; Why We Use Your Data (Lawful Bases)</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Performance of a Contract:</strong> To arrange pickup slots, deliver driving lessons
                    and test day car hire, track your 27 DVSA skills, and issue receipts.
                  </li>
                  <li>
                    <strong>Legitimate Interests:</strong> To manage our diary, send lesson confirmations and
                    outstanding balance/payment reminders (via WhatsApp, SMS, email, phone, or browser alert),
                    prevent fraud, protect instructor safety, and defend insurance or legal claims (including
                    retaining dashcam clips where an incident occurs).
                  </li>
                  <li>
                    <strong>Legal Obligation:</strong> To verify legal entitlement to drive and maintain accurate
                    accounting and tax records for HMRC.
                  </li>
                  <li>
                    <strong>Consent:</strong> To publish pass-day photos, videos, or testimonials on our website
                    and social media channels, and to send optional promotional notifications. You may withdraw
                    consent at any time.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">3. Who We Share Data With</h3>
                <p>
                  We <strong>never sell or rent</strong> your personal information to third parties. We only
                  share relevant details where necessary with:
                </p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Your assigned DVSA-approved Ignite Driving Academy instructor.</li>
                  <li>The DVSA (only where needed to check, confirm, or manage your practical driving test).</li>
                  <li>Payment processing providers, banks, accountants, and HMRC for lawful financial reporting.</li>
                  <li>Our motor insurer, legal advisors, or police/authorities if a road incident, traffic offence, or unpaid debt dispute occurs.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">4. How Long We Keep Your Data</h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Invoices, Payments &amp; Financial Records:</strong> Retained for{' '}
                    <strong>6 years plus the current tax year</strong> to comply with HMRC regulations.
                  </li>
                  <li>
                    <strong>Learner Profiles &amp; DVSA 27-Skill Records:</strong> Retained during active tuition
                    and for up to <strong>24 months</strong> after your final lesson (or until any outstanding
                    balance or dispute is resolved).
                  </li>
                  <li>
                    <strong>Dashcam Footage:</strong> Automatically overwritten on a rolling loop unless flagged
                    for an accident, safety concern, or insurance/police enquiry.
                  </li>
                  <li>
                    <strong>Learner Photographs, Videos &amp; Testimonials:</strong> Retained in accordance with
                    our data retention policy and only while your permission remains active (or until you
                    withdraw permission and request removal from channels under our control).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">5. Security &amp; Your UK GDPR Rights</h3>
                <p>
                  Staff diaries, student balances, and revenue logs are restricted behind PIN-authenticated
                  access controls. Subject to legal exemptions, you have the right to request access to your
                  personal data, ask us to correct inaccurate records, request erasure (where we have no legal or
                  legitimate reason to keep it, such as HMRC records or unpaid balances), restrict or object to
                  processing, and lodge a complaint with the Information Commissioner&apos;s Office (ICO) at{' '}
                  <a
                    href="https://ico.org.uk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1B43B8] underline"
                  >
                    ico.org.uk
                  </a>
                  .
                </p>
                <p>
                  To submit any privacy request, email{' '}
                  <a
                    href={`mailto:${settings.businessEmail || 'ignitedrivingacademyy@gmail.com'}`}
                    className="text-[#1B43B8] font-medium hover:underline"
                  >
                    {settings.businessEmail || 'ignitedrivingacademyy@gmail.com'}
                  </a>{' '}
                  or call/message <strong>{settings.leadInstructorName}</strong> on{' '}
                  <a href={phoneHref} className="text-[#1B43B8] font-mono font-semibold hover:underline">
                    {settings.phoneNumber}
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  6. Learner Photography, Videos and Promotional Content
                </h3>
                <p>
                  Ignite Driving Academy may occasionally take photographs or videos of learners to celebrate
                  achievements, including successful driving tests, milestones and other memorable moments.
                </p>
                <p>
                  With your separate permission, these photographs or videos may be used for promotional and
                  marketing purposes, including publication on our website, social media platforms, business
                  profiles and other advertising or promotional materials.
                </p>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900">Your choice and permission</h4>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>Participation in promotional photography is entirely voluntary.</li>
                    <li>
                      We will not publish identifiable photographs or videos for promotional purposes without
                      the appropriate permission.
                    </li>
                    <li>
                      You may decline photography or publication without affecting your driving lessons,
                      bookings or the service you receive.
                    </li>
                    <li>
                      You may withdraw your permission at any time by contacting Ignite Driving Academy.
                    </li>
                    <li>
                      Following a withdrawal request, we will take reasonable steps to remove the relevant
                      content from platforms and channels under our control. We cannot guarantee removal of
                      copies independently shared, downloaded or republished by third parties.
                    </li>
                  </ul>
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">Learners under 18</h4>
                  <p>
                    Where a learner is under 18, we will obtain appropriate permission from a parent or legal
                    guardian as well as taking account of the young person&apos;s understanding and wishes
                    before publishing identifiable promotional content.
                  </p>
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">Privacy and data protection</h4>
                  <p>
                    Photographs and videos that identify individuals are handled as personal data in accordance
                    with applicable UK data protection legislation. We will use them only for the purposes
                    explained in this privacy notice and retain them in accordance with our data retention
                    policy.
                  </p>
                </div>
                <p>
                  For questions, permission withdrawal or requests relating to photographs and videos, please
                  contact Ignite Driving Academy using the contact details published on our website (call or
                  message{' '}
                  <a href={phoneHref} className="text-[#1B43B8] font-medium hover:underline">
                    {settings.phoneNumber}
                  </a>
                  ).
                </p>
              </section>
            </>
          )}

          {activeDoc === 'cookies' && (
            <>
              <div className="bg-[#EEF2FC]/70 border border-[#1B43B8]/25 rounded-xl p-4 text-[13px] text-[#0F276F] leading-[1.5]">
                This Cookie &amp; Local Storage Policy explains how{' '}
                <strong>{settings.leadInstructorName} trading as Ignite Driving Academy</strong> uses cookies,
                browser local storage, and similar technologies on{' '}
                <span className="font-mono">{settings.canonicalUrl}</span> in compliance with the UK Privacy and
                Electronic Communications Regulations (PECR) and UK GDPR. All driving lessons start in Coventry
                (pick-up postcode CV1–CV6 only; Warwick and Nuneaton for practice and tests only, with no
                pick-up from Warwick or Nuneaton).
              </div>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">1. What Are Cookies &amp; Local Storage?</h3>
                <p>
                  Cookies and browser storage (such as <span className="font-mono text-[13px]">localStorage</span>{' '}
                  and <span className="font-mono text-[13px]">IndexedDB</span>) are small files saved on your phone,
                  tablet, or computer to keep the website functioning smoothly, remember your preferences, and
                  support secure staff sessions.
                </p>
              </section>

              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">2. Categories We Use</h3>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                  <div className="p-4 bg-white">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">Strictly Necessary Storage</p>
                      <span className="text-[13px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        Always active
                      </span>
                    </div>
                    <p className="text-[13px] text-slate-600 mt-1">
                      Required for core site functionality: remembering your cookie preference, promo discount
                      selection, booking checkout flow, and authenticated staff portal sessions. These cannot be
                      switched off.
                    </p>
                  </div>
                  <div className="p-4 bg-white">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">Analytics &amp; Preference Storage (GA4 Opt-In)</p>
                      <span className="text-[13px] font-semibold text-[#1B43B8]">
                        {cookieConsent === 'all' ? 'Enabled' : 'Essential mode'}
                      </span>
                    </div>
                    <p className="text-[13px] text-slate-600 mt-1">
                      When you choose Accept All Cookies, optional Google Analytics helps us measure visitor
                      engagement and popular courses. It also remembers your theory test progress, notification
                      permissions, and cached gallery assets.
                    </p>
                  </div>
                  <div className="p-4 bg-white">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">Third-Party Links &amp; Platforms</p>
                      <span className="text-[13px] font-medium text-slate-600">External</span>
                    </div>
                    <p className="text-[13px] text-slate-600 mt-1">
                      When you click external links to Google Reviews, Google Maps, WhatsApp, Facebook,
                      Instagram, TikTok, YouTube, or X, those platforms operate independently and may set their
                      own cookies under their respective privacy and cookie policies.
                    </p>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">3. Manage Your Cookie Preference</h3>
                <p className="text-[13px] text-slate-600">
                  Current choice:{' '}
                  <strong className="text-slate-900">
                    {cookieConsent === 'all'
                      ? 'All cookies accepted'
                      : cookieConsent === 'essential'
                      ? 'Essential cookies only'
                      : 'Not yet selected'}
                  </strong>
                  . You can also clear or block cookies at any time using your browser settings (disabling
                  essential storage may affect booking or theory test features).
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSaveCookieConsent('essential')}
                    className={`min-h-[44px] px-4 py-2 text-base font-semibold rounded-lg border transition-colors ${
                      cookieConsent === 'essential'
                        ? 'bg-[#0F276F] text-white border-[#0F276F]'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Save Essential Only
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveCookieConsent('all')}
                    className={`min-h-[44px] px-4 py-2 text-base font-semibold rounded-lg transition-colors ${
                      cookieConsent === 'all'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#1B43B8] hover:bg-[#153594] text-white'
                    }`}
                  >
                    Accept All Cookies
                  </button>
                </div>
              </section>
            </>
          )}

          <p className="pt-4 border-t border-slate-200 text-xs text-slate-600">
            Notice: These policies are drafted to protect Ignite Driving Academy under England &amp; Wales
            driving-tuition standards and UK GDPR/PECR. For specific legal advice tailored to unique disputes or
            insurance endorsements, consult a qualified UK solicitor.
          </p>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-3.5 border-t border-slate-200 bg-[#F7F8FB] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[13px] text-slate-600">
            Questions? Call{' '}
            <a href={phoneHref} className="font-mono font-semibold text-[#0F276F] hover:underline inline-flex items-center min-h-[44px]">
              {settings.phoneNumber}
            </a>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#153594] rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

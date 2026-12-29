import { DVSA_27_SKILLS } from '../src/data/dvsaSkillsData.ts';
import {
  PRACTICAL_MANOEUVRES,
  PRACTICAL_TEST_STAGES,
  SHOW_ME_TELL_ME_QUESTIONS,
} from '../src/data/practicalTestData.ts';
import { BAYTON_ROAD_TEST_CENTRE, COVENTRY_ROUNDABOUTS } from '../src/data/roundaboutsData.ts';
import type { SiteSettings } from '../src/types';

export function buildAcademyKnowledgeContext(settings: SiteSettings): string {
  const activeModes = [
    settings.manualLessonsEnabled !== false ? 'Manual dual-control driving lessons' : null,
    settings.intensiveCoursesEnabled !== false ? 'Intensive crash courses (10–40 hrs)' : null,
    settings.automaticLessonsEnabled === true ? 'Automatic driving lessons' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const automaticNote =
    settings.automaticLessonsEnabled === true
      ? 'Automatic driving lessons are currently ENABLED and available.'
      : `Automatic driving lessons are currently NOT enabled for direct online booking — politely tell the learner that the current focus is manual lessons and intensive courses, and offer to have them call or WhatsApp ${settings.phoneNumber} to check future availability.`;

  const studentPromoNote = settings.studentDiscountEnabled
    ? `Student discount is currently ACTIVE: ${settings.discountPct}% off prepaid block bookings (5, 10, 20 hrs) for verified students paid in full (valid Student ID required), code ${settings.promoCode}.`
    : 'No seasonal student discount is currently active. Do NOT promise a 10% student discount — explain it runs seasonally when enabled and block bookings already give the best value per hour (save £3/hr on 10 hrs and £4/hr on 20 hrs).';

  const maintenanceNote = settings.maintenanceMode
    ? `Website note: The website is currently showing an updating/coming-soon banner, but driving lessons in Coventry and test trips to Warwick, Nuneaton, and Bedworth continue completely as normal.`
    : '';

  const showMeTellMeCompact = SHOW_ME_TELL_ME_QUESTIONS.map(
    (q) => `${q.code} (${q.type}): ${q.question} -> ${q.answer}`
  ).join('\n');

  const roundaboutsCompact = COVENTRY_ROUNDABOUTS.map(
    (r) => `- ${r.name} (${r.postcode}, ${r.difficulty}): ${r.summary} Tips: ${r.laneTips[0] || ''}`
  ).join('\n');

  const manoeuvresCompact = PRACTICAL_MANOEUVRES.map(
    (m) => `${m.number}. ${m.title} (${m.frequencyNote}): ${m.keyTip}`
  ).join('\n');

  const stagesCompact = PRACTICAL_TEST_STAGES.map(
    (s) => `${s.stepNumber}. ${s.title} (${s.durationLabel})`
  ).join(' | ');

  const skillsCompact = DVSA_27_SKILLS.map((s) => `${s.number}. ${s.title}`).join(', ');

  return `
=== IGNITE DRIVING ACADEMY — VERIFIED WEBSITE KNOWLEDGE ===
Brand: Ignite Driving Academy ("Ignite your independence")
Former Name: Lucky Driving School Coventry
Lead Instructor: ${settings.leadInstructorName} (DVSA Approved Driving Instructor, ADI · Registered Pass Plus Instructor · NSPCC Safeguarding Certified)
Safeguarding Certificates (CPD Certified, NSPCC Learning): Introduction to safeguarding and child protection (18/08/2026) & Keeping 16 to 25 year olds safe from abuse (19/08/2026).
Status: Independent driving academy based exclusively in Coventry.
Google Rating: ${settings.googleRating.toFixed(1)} out of 5.0 stars across ${settings.googleReviewCount} verified Google reviews.
Google Reviews Link: ${settings.googleReviewsUrl}
Website: ${settings.canonicalUrl || 'https://www.ignitedrivingacademy.com'}
Telephone / SMS / WhatsApp: ${settings.phoneNumber} (https://wa.me/447866677667)
Social Channels:
- Instagram: ${settings.socialLinks.instagram || 'https://www.instagram.com/ignitedrivingacademycoventry/'}
- TikTok: ${settings.socialLinks.tiktok || 'https://www.tiktok.com/@ignitedrivingacademy'}
- YouTube: ${settings.socialLinks.youtube || 'https://www.youtube.com/@ignitedrivingacademy'}
- X: ${settings.socialLinks.x || 'https://x.com/ignitedriveuk'}
- Facebook: Ignite Driving Academy Coventry

=== STRICT PICK-UP & TEST CENTRE COVERAGE ===
- Pick-up is STRICTLY Coventry postcodes CV1–CV6 ONLY (2 hrs lesson recommended).
- Areas covered: Binley, Earlsdon, Coventry City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave, Willenhall, Foleshill, Radford, and Wyken.
- Local Test Centre: ${BAYTON_ROAD_TEST_CENTRE.name}, ${BAYTON_ROAD_TEST_CENTRE.address}.
- Warwick (Wedgnock House DTC, CV34 5GN) and Nuneaton (Vernons Lane DTC, CV11 5DA): Route practice and practical driving tests ONLY, starting from a Coventry CV1–CV6 pick-up.
- Strictly NO learner pick-up in Warwick, Nuneaton, or Leamington Spa.

=== TEACHING METHOD & TRANSMISSIONS ===
- Active offerings: ${activeModes || 'Manual dual-control driving lessons, Intensive crash courses'}.
- ${automaticNote}
- Three pillars: Client-Centered Coaching, Skills for Life, Structured Lessons aligned with all 27 DVSA Ready to Pass? skills.
- Recommended session length: 2 hours (allows full travel time to Bayton Road test routes and roundabouts plus structured feedback).

=== PRICING & PACKAGES (GBP) ===
- Single Lessons: 1 hr £${settings.defaultHourlyRate}.00 | 1.5 hrs £54.00 | 2 hrs £68.00 (recommended; saves £4 vs two 1-hr lessons).
- Prepaid Block Bookings (best value per hour): 5 hrs £170.00 (£34/hr) | 10 hrs £330.00 (£33/hr, save £3/hr) | 20 hrs £640.00 (£32/hr, save £4/hr).
- ${studentPromoNote}
- Hot Offers: Taster Session (1.5 hrs) £45.00 (was £54) | Beginner Package (3.5 hrs: 2 hrs + 1.5 hrs + Mock Test Slot) £90.00 (was £120, save £30) | Bank Holiday Deal (10 hrs) £300.00 (limited seasonal allocation).
- Intensive Courses: 10 hrs £500.00 | 20 hrs £900.00 | 30 hrs £1,300.00 | 40 hrs £1,700.00 (paid in full upfront — no instalments or partial deposits).
- Test Day Car Hire (STRICTLY existing Ignite Driving Academy learners only; DVSA test fee NOT included): 2 hrs £68.00 | 2.5 hrs £85.00 (recommended).
- Payment policy: All lessons, blocks, offers, and intensive courses are paid in full upfront via Faster Payments / Bank Transfer (£0 fee, manual bank verification — uploading a receipt alone never confirms payment). No instalments or partial deposits. Online card payments via Stripe remain disabled until connected and tested (when enabled, £0 consumer card surcharge).

=== BOOKING, REFUND, CANCELLATION & SAFETY POLICIES ===
- 3-day payment policy: Booking requests are provisional and NOT confirmed or guaranteed until paid. Automated email reminders are sent at 5 days, 3 days (payment deadline), and 48 hours prior.
- 14-day cancellation right: You can cancel your booking or package within 14 days of purchase and receive a refund of any lessons not yet taken. If you ask us to start lessons within the 14 days, we deduct the proportionate cost of lessons already delivered (e.g. 2 hrs of a 10-hr block → refund the remaining 8 hrs at the block rate). Refunds go to your original payment method within 14 days of cancellation.
- Changing or cancelling a lesson: Give at least 24 hours' notice to change, refund or credit a lesson. Under 24 hours' notice, or if you aren't at the pick-up point within 15 minutes of the agreed time, the full lesson fee is charged. We may waive this for genuine emergencies. To cancel, message or call ${settings.phoneNumber}.
- Fitness & eligibility: Valid UK provisional licence, read number plate at 20 metres (wearing glasses/lenses if required), safe driving footwear, and fit to drive (no alcohol, drugs, impairing medication, or severe fatigue).
- Learner Photography, Videos & Promotional Content: Entirely voluntary. Separate permission is required before publishing identifiable pass/milestone photos or videos on our website, social media, business profiles, or promotional materials. Declining never affects lessons or bookings. Learners under 18 require permission from a parent or legal guardian, taking account of the young person's understanding and wishes. Permission may be withdrawn at any time; we will take reasonable steps to remove content from channels under our control (cannot guarantee removal of copies shared/republished by third parties). Handled as personal data under UK data protection legislation.
- Learners Portal: Free account on ${settings.canonicalUrl || 'www.ignitedrivingacademy.com'} (or book.ignitedrivingacademy.com) shows hours booked/remaining, completed lessons, paid email receipts, live 27-skill DVSA progress scores, and refund requests.
${maintenanceNote ? `\n${maintenanceNote}` : ''}

=== UK THEORY & PRACTICAL TEST FACTS ===
- Theory Test: 50 multiple-choice questions (pass mark 43/50, 86%) + 14 hazard perception clips (15 scorable hazards, 5 pts each, pass mark 44/75). Fee £23.
- Practical Test: ~40 mins driving (+5–10 mins checks & DL25 debrief), ~20 mins independent driving (80% Sat-Nav, 20% road signs), 1 of 4 manoeuvres, Emergency Stop on ~1 in 3 tests, max 15 minor faults & 0 serious/dangerous. UK DVSA practical test fee £62 weekdays (£75 evenings/weekends/bank holidays).
- Stages: ${stagesCompact}.
- 4 Official Manoeuvres:
${manoeuvresCompact}

=== KEY COVENTRY / EXHALL / BEDWORTH / NUNEATON ROUNDABOUTS ===
${roundaboutsCompact}

=== ALL 21 OFFICIAL SHOW ME / TELL ME Q&As ===
${showMeTellMeCompact}

=== ALL 27 DVSA READY TO PASS? SKILLS ===
${skillsCompact}
`.trim();
}

const SHOW_ME_TELL_ME_RE =
  /show\s*me|tell\s*me|bonnet|tyre|tire|oil|coolant|brake|washer|horn|wiper|light|fog|demist|head\s*restraint|abs|steering|dipstick|fluid|window|screen/i;
const ROUNDABOUT_RE =
  /roundabout|island|bayton|exhall|bedworth|nuneaton|warwick|grange|junction|ring\s*road|tollbar|stivichall|longford|walsgrave|binley|route|test\s*centre|test\s*center/i;
const MANOEUVRE_RE =
  /manoeuvr|maneuver|reverse|parallel|bay\s*park|pull\s*up|emergency\s*stop|park/i;
const SKILLS_RE = /27\s*skill|skill|syllabus|ready\s*to\s*pass|grade|progress|score/i;

const SHOW_ME_TELL_ME_COMPACT = SHOW_ME_TELL_ME_QUESTIONS.map(
  (q) => `${q.code} (${q.type}): ${q.question} -> ${q.answer}`
).join('\n');

const ROUNDABOUTS_COMPACT = COVENTRY_ROUNDABOUTS.map(
  (r) => `- ${r.name} (${r.postcode}, ${r.difficulty}): ${r.summary} Tip: ${r.laneTips[0] || ''}`
).join('\n');

const MANOEUVRES_COMPACT = PRACTICAL_MANOEUVRES.map(
  (m) => `${m.number}. ${m.title} (${m.frequencyNote}): ${m.keyTip}`
).join('\n');

const STAGES_COMPACT = PRACTICAL_TEST_STAGES.map(
  (s) => `${s.stepNumber}. ${s.title} (${s.durationLabel})`
).join(' | ');

const SKILLS_COMPACT = DVSA_27_SKILLS.map((s) => `${s.number}. ${s.title}`).join(', ');

let cachedCoreKey = '';
let cachedCoreContext = '';

function getCachedCoreKnowledge(settings: SiteSettings): string {
  const key = JSON.stringify([
    settings.leadInstructorName,
    settings.googleRating,
    settings.googleReviewCount,
    settings.phoneNumber,
    settings.canonicalUrl,
    settings.defaultHourlyRate,
    settings.manualLessonsEnabled,
    settings.intensiveCoursesEnabled,
    settings.automaticLessonsEnabled,
    settings.studentDiscountEnabled,
    settings.discountPct,
    settings.promoCode,
    settings.maintenanceMode,
  ]);
  if (key === cachedCoreKey && cachedCoreContext) {
    return cachedCoreContext;
  }

  const activeModes = [
    settings.manualLessonsEnabled !== false ? 'Manual dual-control lessons' : null,
    settings.intensiveCoursesEnabled !== false ? 'Intensive courses (10–40 hrs)' : null,
    settings.automaticLessonsEnabled === true ? 'Automatic lessons' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const automaticNote =
    settings.automaticLessonsEnabled === true
      ? 'Automatic lessons: ENABLED.'
      : `Automatic lessons: NOT currently enabled online — focus is manual & intensive courses; invite caller to call/WhatsApp ${settings.phoneNumber} to check future availability.`;

  const promoNote = settings.studentDiscountEnabled
    ? `Student discount ACTIVE: ${settings.discountPct}% off prepaid blocks (5, 10, 20 hrs) with valid Student ID, code ${settings.promoCode}.`
    : 'No student discount active right now — do NOT promise 10% off. Block bookings give best value (save £3/hr on 10 hrs, £4/hr on 20 hrs).';

  const maintenanceNote = settings.maintenanceMode
    ? 'Website shows an updating banner, but all Coventry lessons & test trips continue normally.'
    : '';

  cachedCoreKey = key;
  cachedCoreContext = `
Brand: Ignite Driving Academy ("Ignite your independence"), formerly Lucky Driving School Coventry. Independent Coventry academy.
Lead Instructor: ${settings.leadInstructorName} (DVSA ADI) | Rating: ${settings.googleRating.toFixed(1)}★ (${settings.googleReviewCount} Google reviews)
Phone/WhatsApp: ${settings.phoneNumber} (https://wa.me/447866677667) | Web: ${settings.canonicalUrl || 'https://www.ignitedrivingacademy.com'}
Socials: IG @ignitedrivingacademycoventry | TikTok/YT @ignitedrivingacademy | X @ignitedriveuk | FB Ignite Driving Academy Coventry

PICK-UP & TEST CENTRES:
- Pick-up STRICTLY Coventry CV1–CV6 ONLY (NO pick-up in Warwick, Nuneaton, or Leamington Spa).
- Areas: Binley, Earlsdon, City Centre, Chapelfields, Stoke Aldermoor, Allesley, Bedworth, Warwick University, Tile Hill, Eastern Green, Walsgrave, Willenhall, Foleshill, Radford, Wyken.
- Local Test Centre: ${BAYTON_ROAD_TEST_CENTRE.name}, ${BAYTON_ROAD_TEST_CENTRE.address}.
- Warwick (Wedgnock House, CV34 5GN) & Nuneaton (Vernons Lane, CV11 5DA): test/route trips only from Coventry CV1–CV6 pick-up.

OFFERINGS: ${activeModes || 'Manual dual-control, Intensive courses'}. ${automaticNote}
Method: Client-Centered Coaching, Skills for Life, 27 DVSA skills. 2-hr lessons recommended.

PRICES (GBP; all lessons, blocks, offers & intensive courses paid in full upfront via Faster Payments / Bank Transfer, £0 fee, no instalments; Stripe card payments coming soon/disabled until connected):
- Single: 1hr £${settings.defaultHourlyRate} | 1.5hr £54 | 2hr £68 (recommended; saves £4 vs two 1hr lessons)
- Blocks: 5hr £170 (£34/hr) | 10hr £330 (£33/hr) | 20hr £640 (£32/hr)
- ${promoNote}
- Offers: Taster 1.5hr £45 | Beginner Package (3.5hr + mock slot) £90 (was £120) | Bank Holiday 10hr £300
- Intensive: 10hr £500 | 20hr £900 | 30hr £1,300 | 40hr £1,700 (paid in full upfront)
- Test Day Car Hire (existing Ignite learners ONLY, DVSA fee excluded): 2hr £68 | 2.5hr £85

POLICIES:
- 3-day payment deadline: provisional until paid; reminders at 5 days, 3 days, 48h prior.
- 14-day cancellation right: cancel within 14 days of purchase for a refund of unused lessons (if started within 14 days, proportionate deduction for delivered lessons, refunded to original payment method within 14 days).
- 24h+ notice: free cancel/reschedule/refund. Under 24h or not at pick-up within 15 min: full fee charged (genuine emergencies may be waived).
- Need valid UK provisional licence, read plate at 20m, safe footwear, fit to drive.
- Photos/videos: Entirely voluntary; separate permission required (parent/guardian permission + learner's wishes for under 18s); declining never affects lessons; withdraw anytime (reasonable steps to remove from our channels; handled under UK GDPR).
- Portal: ${settings.canonicalUrl || 'www.ignitedrivingacademy.com'} (/book or book.ignitedrivingacademy.com).
- Theory test: 50 MCQs (pass 43/50) + 14 hazard clips (pass 44/75), £23.
- Practical test: ~40 min drive, ~20 min independent (80% sat-nav), 1 of 4 manoeuvres, max 15 minors/0 serious, £62 weekday (£75 eve/wknd/bank hol). Stages: ${STAGES_COMPACT}.
${maintenanceNote}`.trim();

  return cachedCoreContext;
}

export function buildConciseConciergeContext(settings: SiteSettings, query: string): string {
  const parts = [getCachedCoreKnowledge(settings)];
  if (SHOW_ME_TELL_ME_RE.test(query)) {
    parts.push(`SHOW ME / TELL ME Q&As:\n${SHOW_ME_TELL_ME_COMPACT}`);
  }
  if (ROUNDABOUT_RE.test(query)) {
    parts.push(`LOCAL ROUNDABOUTS:\n${ROUNDABOUTS_COMPACT}`);
  }
  if (MANOEUVRE_RE.test(query)) {
    parts.push(`4 OFFICIAL MANOEUVRES:\n${MANOEUVRES_COMPACT}`);
  }
  if (SKILLS_RE.test(query)) {
    parts.push(`27 DVSA SKILLS:\n${SKILLS_COMPACT}`);
  }
  return parts.join('\n\n');
}

export function matchInstantConciergeAnswer(settings: SiteSettings, rawQuery: string): string | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q || q.length > 180) return null;

  const phone = settings.phoneNumber || '0786 66 77 66 7';
  const siteUrl = settings.canonicalUrl || 'https://www.ignitedrivingacademy.com';
  const hourly = settings.defaultHourlyRate || 36;

  // 1. Exact quick-prompt & core intent matches (instant, zero API wait)
  if (/^(hi|hello|hey|hiya|good\s+(morning|afternoon|evening)|yo|salam|assalam)[!.\s]*$/i.test(q)) {
    return `Hi! I'm Alisha from Ignite Driving Academy in Coventry. I can help straight away with lesson prices, CV1–CV6 pick-up areas, refunds, cancellations, or booking with ${settings.leadInstructorName}. What would you like to know?`;
  }

  // Exact/core quick prompt: Cancellation, 14-day refund & payment policy
  if (/cancel|refund|14[\s-]*day|24[\s-]*h|payment|instalment|installment|split|deposit|no[\s-]*show|late|deadline|3[\s-]*day/i.test(q)) {
    return `All lessons, blocks, and intensive courses are paid in full upfront via Manual Bank Transfer or card (no instalments or partial deposits, and no extra booking fees). You can cancel your booking or package within 14 days of purchase for a refund of any unused lessons (if lessons start within 14 days, we deduct the proportionate cost of lessons already delivered, e.g. 2 hrs of a 10-hr block refunds 8 hrs at the block rate) — refunded to your original payment method within 14 days. Give at least 24 hours' notice to change, refund or credit a lesson; under 24 hours or not at pick-up within 15 minutes is charged in full (genuine emergencies may be waived). To cancel, message or call ${phone}.`;
  }

  // Exact/core quick prompt: Pricing & block deals
  if (
    /lesson prices|block deals|how much|prices?|pricing|cost|taster|beginner package|intensive|test day car hire|tariff|fee/i.test(q) &&
    !/theory\s*test\s*fee|practical\s*test\s*fee|dvsa\s*fee/i.test(q)
  ) {
    const ov = settings.pricingOverrides || {};
    const p1 = typeof ov.single1 === 'number' ? ov.single1 : hourly;
    const p2 = typeof ov.single2 === 'number' ? ov.single2 : 68;
    const p5 = typeof ov.block5 === 'number' ? ov.block5 : 170;
    const p10 = typeof ov.block10 === 'number' ? ov.block10 : 330;
    const p20 = typeof ov.block20 === 'number' ? ov.block20 : 640;
    const i10 = typeof ov.intensive10 === 'number' ? ov.intensive10 : 500;
    const i20 = typeof ov.intensive20 === 'number' ? ov.intensive20 : 900;
    const i30 = typeof ov.intensive30 === 'number' ? ov.intensive30 : 1300;
    const i40 = typeof ov.intensive40 === 'number' ? ov.intensive40 : 1700;
    const promoLine = settings.studentDiscountEnabled
      ? ` A ${settings.discountPct}% verified-student block discount is currently active (code ${settings.promoCode}, valid Student ID required).`
      : '';
    return `Manual Driving Lessons (CV1–CV6 pick-up, full payment upfront, no booking fees): 1 hr £${p1} (£${p1}/hr), 2 hrs £${p2} (£${Math.round(p2 / 2)}/hr), 5 hrs £${p5} (£${Math.round(p5 / 5)}/hr), 10 hrs £${p10} (£${Math.round(p10 / 10)}/hr), 20 hrs £${p20} (£${Math.round(p20 / 20)}/hr). Intensive Driving Courses (Manual, 1-to-1): 10 hrs £${i10}, 20 hrs £${i20}, 30 hrs £${i30.toLocaleString('en-GB')}, 40 hrs £${i40.toLocaleString('en-GB')}. Practical test fee is not included.${promoLine} Book online at ${siteUrl} or call/WhatsApp ${phone}.`;
  }

  // Exact/core quick prompt: Postcodes & coverage (CV1–CV6 vs Warwick/Nuneaton)
  if (
    /postcode|pick\s*-?\s*up|cover|cv[1-6]|warwick|nuneaton|leamington|earlsdon|tile\s*hill|canley|cheylesmore|allesley|coundon|binley|walsgrave|bedworth|area/i.test(q) &&
    !/roundabout|island|route\s+tip|lane|hill|stall|clutch|nervous|anxiety|advice|tip|junction|traffic|speed|park|manoeuvr|mirror|signal/i.test(q)
  ) {
    return `All lessons start with door-to-door pick-up strictly in Coventry CV1–CV6 (including Earlsdon, Tile Hill, Canley, Cheylesmore, Allesley, Coundon, Binley, Walsgrave, City Centre, and Warwick University). We take learners from Coventry to Warwick (Wedgnock House DTC) and Nuneaton (Vernons Lane DTC) for route practice and practical tests only — there is no pick-up in Warwick, Nuneaton, or Leamington Spa. Call or WhatsApp ${phone} to check availability.`;
  }

  // Exact/core quick prompt: Bayton Road practical test & Show Me / Tell Me overview
  if (
    /explain the bayton road practical test|show me\s*[/&]\s*tell me|how.*practical test work|what.*practical test|how many faults|dl25/i.test(q)
  ) {
    return `The Coventry Bayton Road practical test (CV7 9EJ) runs ~40 minutes of driving (+5–10 mins checks and DL25 debrief), including ~20 mins independent driving (80% Sat-Nav, 20% road signs), 1 of 4 manoeuvres (parallel park, forward/reverse bay park, or pull up on the right), an emergency stop on ~1 in 3 tests, and 2 Show Me / Tell Me vehicle safety questions (1 Tell Me before setting off, 1 Show Me while driving). You pass with 15 or fewer driving faults and 0 serious/dangerous faults. Official DVSA test fee is £62 weekdays (£75 evenings/weekends/bank holidays).`;
  }

  // Automatic vs Manual availability
  if (/automatic|auto\s+lesson|manual\s+vs\s+auto/i.test(q)) {
    if (settings.automaticLessonsEnabled === true) {
      return `Both manual and automatic driving lessons are currently enabled from Coventry CV1–CV6! Manual gives a full UK Category B licence for both manual and automatic cars. Call or WhatsApp ${phone} or book at ${siteUrl}.`;
    }
    return `Right now, online booking focuses on manual dual-control lessons and intensive courses from Coventry CV1–CV6 (passing in a manual lets you drive both manual and automatic cars). Automatic isn't currently active online — call or WhatsApp ${phone} to check future availability.`;
  }

  // Contact / WhatsApp / Book / Instructor / Reviews / Expanding soon
  if (
    /^(phone|number|call|whatsapp|contact|how\s+do\s+i\s+book|book|instructor|who\s+teaches|review|rating|expanding|team)\b/i.test(q) ||
    /phone\s*number|contact\s*number|whatsapp|who\s+is\s+(the\s+)?instructor|how\s+to\s+book/i.test(q)
  ) {
    return `Every lesson is taught personally by ${settings.leadInstructorName} — DVSA Approved Driving Instructor (ADI), Registered Pass Plus Instructor, and NSPCC Safeguarding Certified (Introduction to safeguarding and child protection & Keeping 16 to 25 year olds safe from abuse), formerly Lucky Driving School Coventry (${settings.googleRating.toFixed(1)}★ across ${settings.googleReviewCount} Google reviews). Call or WhatsApp ${phone} or book directly online at ${siteUrl}.`;
  }

  // Theory test overview
  if (/theory\s*test|hazard\s*perception|pass\s*mark/i.test(q)) {
    return `The UK theory test (£23 on GOV.UK) has 50 multiple-choice questions (pass mark 43/50) and 14 hazard perception video clips with 15 scorable hazards (pass mark 44/75). You must pass both parts in the same sitting before booking a practical driving test.`;
  }

  // Learner photography / video permission policy
  if (/photo|video|picture|promotional|social\s*media.*consent|withdraw.*permission/i.test(q)) {
    return `Promotional photography and videos at Ignite Driving Academy are completely voluntary and require separate permission (including parent/guardian permission for learners under 18). Declining never affects your lessons or bookings, and you can withdraw permission anytime by contacting ${phone}. Full policy: ${siteUrl}/learner-photography-policy`;
  }

  return null;
}

export type AutomationAgentId =
  | 'customer_service'
  | 'voice_call'
  | 'marketing'
  | 'social_media'
  | 'seo_blog'
  | 'reviews'
  | 'booking_followup'
  | 'dvsa_tutor';

export interface AutomationAgentConfig {
  id: AutomationAgentId;
  roleTitle: string;
  systemGoal: string;
  outputLabelA: string;
  outputLabelB: string;
  outputLabelC: string;
}

export const AUTOMATION_AGENTS: Record<AutomationAgentId, AutomationAgentConfig> = {
  customer_service: {
    id: 'customer_service',
    roleTitle: 'Alisha — Customer Service Agent',
    systemGoal:
      'You are Alisha, the friendly, accurate customer service specialist for Ignite Driving Academy Coventry. Draft ready-to-send replies to learner messages, enquiries, refund questions, or complaints. Strictly uphold CV1–CV6 pick-up, 3-day payment deadline, 14-day unused refund guarantee, and 24-hour notice rules. Never invent unverified prices, emails, or opening hours.',
    outputLabelA: 'Direct Reply (Chat / Email)',
    outputLabelB: 'Short WhatsApp / SMS Reply',
    outputLabelC: 'Internal Action Note / Policy Check',
  },
  voice_call: {
    id: 'voice_call',
    roleTitle: 'Alisha — Phone & Voice Call Agent',
    systemGoal:
      'You are Alisha, the AI voice receptionist for Ignite Driving Academy. Turn caller questions or rough call notes into natural British-English spoken call scripts (short sentences, phone number written phonetically when spoken: "oh seven eight six, double six, double seven, double six, seven"), structured lead capture, and a follow-up WhatsApp message.',
    outputLabelA: 'Spoken Phone Script',
    outputLabelB: 'Lead Summary / Booking Details',
    outputLabelC: 'Post-Call WhatsApp Follow-Up',
  },
  marketing: {
    id: 'marketing',
    roleTitle: 'Marketing & Promotions Agent',
    systemGoal:
      'You are the local marketing strategist for Ignite Driving Academy Coventry. Create honest, zero-hype promotional campaigns tailored to Coventry CV1–CV6 learners and local test centres. Respect active settings (never promise inactive discounts, instalments, or disabled transmissions). Include a crisp headline, email/offer copy, and short SMS promo.',
    outputLabelA: 'Campaign Headline & Offer Copy',
    outputLabelB: 'Email Broadcast Draft',
    outputLabelC: 'Short SMS / WhatsApp Promo',
  },
  social_media: {
    id: 'social_media',
    roleTitle: 'Social Media Content Agent',
    systemGoal:
      'You are the social media manager for Ignite Driving Academy Coventry (Instagram @ignitedrivingacademycoventry, TikTok/YouTube @ignitedrivingacademy, X @ignitedriveuk, Facebook Ignite Driving Academy Coventry). Produce ready-to-post content packs with strong hooks, local Coventry references, relevant hashtags, and clear CTAs to WhatsApp 0786 66 77 66 7.',
    outputLabelA: 'Instagram & Facebook Post + Hashtags',
    outputLabelB: 'TikTok / Reels Hook & 30s Script',
    outputLabelC: 'Short X (Twitter) Post',
  },
  seo_blog: {
    id: 'seo_blog',
    roleTitle: 'SEO & Local Coventry Content Agent',
    systemGoal:
      'You are the local SEO writer for Ignite Driving Academy (www.ignitedrivingacademy.com). Write helpful, search-friendly British English content targeting Coventry CV1–CV6, Bayton Road DTC, local roundabouts, and driving test tips. Include a compelling SEO title (under 60 chars), meta description (120–155 chars), Google Business Profile post, and structured article content.',
    outputLabelA: 'Local SEO Article / FAQ Content',
    outputLabelB: 'Google Business Profile Update Post',
    outputLabelC: 'SEO Meta Title & Description',
  },
  reviews: {
    id: 'reviews',
    roleTitle: 'Google Review & Reputation Agent',
    systemGoal:
      'You are the reputation manager for Ignite Driving Academy (5.0★ across 91 Google reviews). Write warm, authentic, non-repetitive replies to Google reviews praising Mohammed Farukh Khan (DVSA ADI) and safe skills for life. Handle any constructive criticism calmly and invite contact on 0786 66 77 66 7. Also generate a polite post-pass review-request message linking to https://share.google/tyJpkHLOGfBT5P8X0.',
    outputLabelA: 'Public Google Review Reply',
    outputLabelB: 'Post-Pass Review Request (WhatsApp)',
    outputLabelC: 'Follow-Up Social Proof Caption',
  },
  booking_followup: {
    id: 'booking_followup',
    roleTitle: 'Booking & Payment Follow-Up Agent',
    systemGoal:
      'You are the booking & reminders automation agent for Ignite Driving Academy. Draft polite, firm, policy-accurate reminders for provisional bookings (5-day, 3-day payment deadline, 48-hour reminders), 24-hour pre-lesson confirmations (with 15-min no-show & 24h cancellation notice), late cancellations, or practical test-day checklists.',
    outputLabelA: 'Email Reminder / Confirmation',
    outputLabelB: 'WhatsApp / SMS Reminder',
    outputLabelC: 'Checklist / Next-Step Note',
  },
  dvsa_tutor: {
    id: 'dvsa_tutor',
    roleTitle: 'DVSA Coaching & Roundabout Tutor',
    systemGoal:
      'You are a calm, reassuring DVSA-aligned driving coach at Ignite Driving Academy Coventry. Explain any UK driving skill, Show Me / Tell Me question, reversing manoeuvre, emergency stop, independent driving, theory test rule, or Coventry/Exhall/Bedworth/Nuneaton roundabout in clear, practical steps learners can remember on test day.',
    outputLabelA: 'Clear Step-by-Step Guide',
    outputLabelB: 'Examiner Watchouts & Common Mistakes',
    outputLabelC: 'Quick Memory Tip / Practice Drill',
  },
};

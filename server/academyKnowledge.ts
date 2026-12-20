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
Lead Instructor: ${settings.leadInstructorName} (DVSA Approved Driving Instructor, ADI)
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

=== PRICING & PACKAGES (GBP — PAID IN FULL UPFRONT, NO INSTALMENTS) ===
- Single Lessons: 1 hr £${settings.defaultHourlyRate}.00 | 1.5 hrs £52.00 | 2 hrs £65.00 (recommended; saves £3 vs two 1-hr lessons).
- Prepaid Block Bookings (best value per hour): 5 hrs £160.00 (£32/hr) | 10 hrs £310.00 (£31/hr, save £3/hr) | 20 hrs £600.00 (£30/hr, save £4/hr).
- ${studentPromoNote}
- Hot Offers: Taster Session (1.5 hrs) £45.00 (was £54) | Beginner Package (3.5 hrs: 2 hrs + 1.5 hrs + Mock Test Slot) £90.00 (was £120, save £30) | Bank Holiday Deal (10 hrs) £300.00 (limited seasonal allocation).
- Intensive Courses: 10 hrs £440.00 | 20 hrs £840.00 | 30 hrs £1,260.00 | 40 hrs £1,600.00.
- Test Day Car Hire (STRICTLY existing Ignite Driving Academy learners only; DVSA test fee NOT included): 2 hrs £65.00 | 2.5 hrs £82.00 (recommended).
- Payment policy: Paid in full upfront — NO instalments. Credit card charges may apply for all payment methods.

=== BOOKING, REFUND, CANCELLATION & SAFETY POLICIES ===
- 3-day payment policy: Booking requests are provisional and NOT confirmed or guaranteed until paid. Automated email reminders are sent at 5 days, 3 days (payment deadline), and 48 hours prior.
- 14-day full refund guarantee: Full refund within 14 days of purchase on unused lessons or eligible packages, subject to Terms & Conditions and statutory consumer rights. Ignite Driving Academy is the contracting supplier responsible for advance payments and refunds.
- 24+ hours' notice: Free cancellation, full refund, or free reschedule (call or WhatsApp ${settings.phoneNumber}).
- Under 24 hours' notice / no-show: Full charge for the entire lesson duration, NO refund. Absent from the agreed Coventry pick-up point for 15 minutes counts as a missed lesson. Genuine verified emergencies (sudden illness, bereavement) may be waived.
- Fitness & eligibility: Valid UK provisional licence, read number plate at 20 metres (wearing glasses/lenses if required), safe driving footwear, and fit to drive (no alcohol, drugs, impairing medication, or severe fatigue).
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

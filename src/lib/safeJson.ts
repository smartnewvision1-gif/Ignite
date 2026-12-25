import type { SiteSettings } from '../types';
import { ALL_LESSON_PACKAGES, getPackagePrice } from '../data/seedData';

export async function safeReadJsonResponse<T = Record<string, unknown>>(
  res: Response
): Promise<{ data: T | null; rawText: string; parseError: boolean }> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return { data: null, rawText: '', parseError: true };
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { data: null, rawText: '', parseError: false };
  }
  try {
    return { data: JSON.parse(trimmed) as T, rawText: trimmed, parseError: false };
  } catch {
    return { data: null, rawText: trimmed, parseError: true };
  }
}

export function matchClientFaqFallback(
  settings: SiteSettings,
  rawQuery: string
): string | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q || q.length > 260) return null;

  const phone = settings.phoneNumber || '0786 66 77 66 7';
  const siteUrl = settings.canonicalUrl || 'https://www.ignitedrivingacademy.com';

  const priceFor = (id: string, fallback: number) => {
    const pkg = ALL_LESSON_PACKAGES.find((p) => p.id === id);
    return pkg ? getPackagePrice(pkg, settings) : fallback;
  };

  if (/^(hi|hello|hey|hiya|good\s+(morning|afternoon|evening)|yo|salam|assalam)[!.\s]*$/i.test(q)) {
    return `Hi! I'm Alisha from Ignite Driving Academy in Coventry. I can help straight away with lesson prices, CV1–CV6 pick-up areas, refunds, cancellations, or booking with ${settings.leadInstructorName}. What would you like to know?`;
  }

  if (
    /cancel|refund|14[\s-]*day|24[\s-]*h|payment|instalment|installment|split|deposit|no[\s-]*show|late|deadline|3[\s-]*day/i.test(
      q
    )
  ) {
    return `All lessons, blocks, and intensive courses are paid in full upfront via Manual Bank Transfer or card (no instalments or partial deposits, and no extra booking fees). You can cancel your booking or package within 14 days of purchase for a refund of any unused lessons (if lessons start within 14 days, we deduct the proportionate cost of lessons already delivered) — refunded to your original payment method within 14 days. Give at least 24 hours' notice to change, refund or credit a lesson; under 24 hours or not at pick-up within 15 minutes is charged in full (genuine emergencies may be waived). To cancel, call or WhatsApp ${phone}.`;
  }

  if (
    /lesson prices|block deals|how much|prices?|pricing|cost|intensive|test day car hire|tariff|fee/i.test(
      q
    ) &&
    !/theory\s*test\s*fee|practical\s*test\s*fee|dvsa\s*fee/i.test(q)
  ) {
    const p1 = priceFor('single1', 36);
    const p2 = priceFor('single2', 68);
    const p5 = priceFor('block5', 170);
    const p10 = priceFor('block10', 330);
    const p20 = priceFor('block20', 640);
    const i10 = priceFor('intensive10', 500);
    const i20 = priceFor('intensive20', 900);
    const i30 = priceFor('intensive30', 1300);
    const i40 = priceFor('intensive40', 1700);
    const promoLine = settings.studentDiscountEnabled
      ? ` A ${settings.discountPct}% verified-student block discount is currently active (code ${settings.promoCode}, valid Student ID required).`
      : '';
    return `Manual Driving Lessons (CV1–CV6 pick-up, full payment upfront, no booking fees):\n• 1 Hour: £${p1} (£${p1}/hr)\n• 2 Hours: £${p2} (£${Math.round(p2 / 2)}/hr)\n• 5 Hours: £${p5} (£${Math.round(p5 / 5)}/hr)\n• 10 Hours: £${p10} (£${Math.round(p10 / 10)}/hr)\n• 20 Hours: £${p20} (£${Math.round(p20 / 20)}/hr)\n\nIntensive Driving Courses (Manual, 1-to-1):\n• 10 Hours: £${i10}\n• 20 Hours: £${i20}\n• 30 Hours: £${i30.toLocaleString('en-GB')}\n• 40 Hours: £${i40.toLocaleString('en-GB')}\nPractical test fee is not included.${promoLine}\nBook online at ${siteUrl} or call/WhatsApp ${phone}.`;
  }

  if (
    /postcode|pick\s*-?\s*up|cover|cv[1-6]|warwick|nuneaton|leamington|earlsdon|tile\s*hill|canley|cheylesmore|allesley|coundon|binley|walsgrave|bedworth|area/i.test(
      q
    ) &&
    !/roundabout|island|route\s+tip|lane|hill|stall|clutch|nervous|anxiety|advice|tip|junction|traffic|speed|park|manoeuvr|mirror|signal/i.test(
      q
    )
  ) {
    return `All lessons start with door-to-door pick-up strictly in Coventry CV1–CV6 (including Earlsdon, Tile Hill, Canley, Cheylesmore, Allesley, Coundon, Binley, Walsgrave, City Centre, and Warwick University). We take learners from Coventry to Warwick (Wedgnock House DTC) and Nuneaton (Vernons Lane DTC) for route practice and practical tests only — there is no pick-up in Warwick, Nuneaton, or Leamington Spa. Call or WhatsApp ${phone} to check availability.`;
  }

  if (
    /explain the bayton road practical test|show me\s*[/&]\s*tell me|how.*practical test work|what.*practical test|how many faults|dl25/i.test(
      q
    )
  ) {
    return `The Coventry Bayton Road practical test (CV7 9EJ) runs ~40 minutes of driving (+5–10 mins checks and DL25 debrief), including ~20 mins independent driving (80% Sat-Nav, 20% road signs), 1 of 4 manoeuvres (parallel park, forward/reverse bay park, or pull up on the right), an emergency stop on ~1 in 3 tests, and 2 Show Me / Tell Me vehicle safety questions (1 Tell Me before setting off, 1 Show Me while driving). You pass with 15 or fewer driving faults and 0 serious/dangerous faults. Official DVSA test fee is £62 weekdays (£75 evenings/weekends/bank holidays).`;
  }

  if (/automatic|auto\s+lesson|manual\s+vs\s+auto/i.test(q)) {
    if (settings.automaticLessonsEnabled === true) {
      return `Both manual and automatic driving lessons are currently enabled from Coventry CV1–CV6! Manual gives a full UK Category B licence for both manual and automatic cars. Call or WhatsApp ${phone} or book at ${siteUrl}.`;
    }
    return `Right now, online booking focuses on manual dual-control lessons and intensive courses from Coventry CV1–CV6 (passing in a manual lets you drive both manual and automatic cars). Automatic isn't currently active online — call or WhatsApp ${phone} to check future availability.`;
  }

  if (
    /^(phone|number|call|whatsapp|contact|how\s+do\s+i\s+book|book|instructor|who\s+teaches|review|rating|expanding|team)\b/i.test(
      q
    ) ||
    /phone\s*number|contact\s*number|whatsapp|who\s+is\s+(the\s+)?instructor|how\s+to\s+book/i.test(
      q
    )
  ) {
    return `Every lesson is taught personally by DVSA Approved Driving Instructor (ADI) ${settings.leadInstructorName} (${settings.googleRating.toFixed(1)}★ across ${settings.googleReviewCount} Google reviews). Call or WhatsApp ${phone} or book directly online at ${siteUrl}.`;
  }

  if (/theory\s*test|hazard\s*perception|pass\s*mark/i.test(q)) {
    return `The UK theory test (£23 on GOV.UK) has 50 multiple-choice questions (pass mark 43/50) and 14 hazard perception video clips with 15 scorable hazards (pass mark 44/75). You must pass both parts in the same sitting before booking a practical driving test.`;
  }

  if (/photo|video|picture|promotional|social\s*media.*consent|withdraw.*permission/i.test(q)) {
    return `Promotional photography and videos at Ignite Driving Academy are completely voluntary and require separate permission (including parent/guardian permission for learners under 18). Declining never affects your lessons or bookings, and you can withdraw permission anytime by contacting ${phone}. Full policy: ${siteUrl}/learner-photography-policy`;
  }

  return null;
}

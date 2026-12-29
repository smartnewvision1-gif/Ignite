import {
  COVENTRY_AREA_GUIDES,
  DRIVING_GUIDE_ARTICLES,
} from '../src/data/seoContentData.ts';
import {
  HOT_OFFER_PACKAGES,
  INTENSIVE_PACKAGES,
  LESSON_PACKAGES,
  SINGLE_LESSON_PACKAGES,
  TEST_DAY_HIRE_PACKAGES,
} from '../src/data/seedData.ts';

const SITE_ORIGIN = 'https://www.ignitedrivingacademy.com';
const BUSINESS_NAME = 'Ignite Driving Academy';
const PHONE_DISPLAY = '0786 66 77 66 7';
const PHONE_E164 = '+447866677667';
const WHATSAPP_URL = 'https://wa.me/447866677667';
const GBP_URL = 'https://share.google/tyJpkHLOGfBT5P8X0';
const LEAD_INSTRUCTOR = 'Mohammed Farukh Khan';
const HERO_IMAGE_PATH = '/assets/aistudio/header_banner_v2.jpg';
const HERO_IMAGE_WIDTH = 1344;
const HERO_IMAGE_HEIGHT = 756;
const SAME_AS_URLS = [
  GBP_URL,
  'https://www.instagram.com/ignitedrivingacademycoventry/',
  'https://www.tiktok.com/@ignitedrivingacademy',
  'https://www.youtube.com/@ignitedrivingacademy',
  'https://x.com/ignitedriveuk',
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonLdScript(data: unknown): string {
  // Prevent closing </script> injection in embedded JSON-LD
  const serialized = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<script type="application/ld+json">${serialized}</script>`;
}

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoPageConfig {
  slug: string;
  navLabel: string;
  title: string;
  metaDescription: string;
  h1: string;
  eyebrow: string;
  lead: string;
  breadcrumbLabel: string;
  ogImageAlt: string;
  lastmod: string;
  priority: string;
  serviceSchema?: {
    name: string;
    serviceType: string;
    description: string;
    offers?: Array<{ name: string; price: string }>;
  };
  includePersonSchema?: boolean;
  faqs?: SeoFaqItem[];
  renderBody: () => string;
}

const ORG_NODE = {
  '@type': ['DrivingSchool', 'LocalBusiness', 'Organization'],
  '@id': `${SITE_ORIGIN}/#organization`,
  name: BUSINESS_NAME,
  alternateName: 'Formerly Lucky Driving School Coventry',
  slogan: 'Ignite your independence',
  url: `${SITE_ORIGIN}/`,
  telephone: PHONE_E164,
  image: `${SITE_ORIGIN}${HERO_IMAGE_PATH}`,
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Coventry',
    addressRegion: 'West Midlands',
    addressCountry: 'GB',
  },
  sameAs: SAME_AS_URLS,
  areaServed: [
    { '@type': 'City', name: 'Coventry' },
    { '@type': 'Place', name: 'Earlsdon, Coventry (CV5)' },
    { '@type': 'Place', name: 'Tile Hill, Coventry (CV4)' },
    { '@type': 'Place', name: 'Canley, Coventry (CV4)' },
    { '@type': 'Place', name: 'Cheylesmore, Coventry (CV3)' },
    { '@type': 'Place', name: 'Allesley, Coventry (CV5)' },
    { '@type': 'Place', name: 'Coundon, Coventry (CV6)' },
    { '@type': 'Place', name: 'Binley, Coventry (CV3)' },
    { '@type': 'Place', name: 'Walsgrave, Coventry (CV2)' },
    {
      '@type': 'AdministrativeArea',
      name: 'Warwick (practice and test journeys from Coventry pick-up only)',
    },
    {
      '@type': 'AdministrativeArea',
      name: 'Nuneaton (practice and test journeys from Coventry pick-up only)',
    },
  ],
  priceRange: '£36–£1700',
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'GB',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 14,
  },
};

const INSTRUCTOR_NODE = {
  '@type': 'Person',
  '@id': `${SITE_ORIGIN}/#instructor`,
  name: LEAD_INSTRUCTOR,
  jobTitle: 'DVSA Approved Driving Instructor (ADI)',
  worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
  telephone: PHONE_E164,
  knowsAbout: [
    'DVSA Ready to Pass Syllabus',
    'Client Centered Coaching',
    'Coventry Driving Test Preparation',
    'Manual Dual-Control Tuition',
  ],
};

function renderPriceTable(
  title: string,
  subtitle: string,
  rows: Array<{ name: string; hours: number; basePrice: number; wasPrice?: number; savingsNote?: string }>
): string {
  const rowHtml = rows
    .map((pkg) => {
      const perHour = (pkg.basePrice / pkg.hours).toFixed(2);
      const was = pkg.wasPrice ? ` <span class="was">was £${pkg.wasPrice.toFixed(2)}</span>` : '';
      const note = pkg.savingsNote ? `<div class="note">${escapeHtml(pkg.savingsNote)}</div>` : '';
      return `<tr>
        <td><strong>${escapeHtml(pkg.name)}</strong>${note}</td>
        <td>${pkg.hours} hr${pkg.hours === 1 ? '' : 's'}</td>
        <td><strong>£${pkg.basePrice.toFixed(2)}</strong>${was}</td>
        <td>£${perHour}/hr</td>
      </tr>`;
    })
    .join('');

  return `<section class="card">
    <h2>${escapeHtml(title)}</h2>
    <p class="muted">${escapeHtml(subtitle)}</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Package</th><th>Duration</th><th>Price (GBP)</th><th>Per Hour</th></tr></thead>
        <tbody>${rowHtml}</tbody>
      </table>
    </div>
  </section>`;
}

function renderCoverageNotice(): string {
  return `<section class="callout">
    <h2>Pick-Up Coverage vs Test-Centre Practice</h2>
    <ul>
      <li><strong>Coventry pick-up only (CV1–CV6):</strong> Door-to-door start points across Earlsdon, Tile Hill, Canley, Cheylesmore, Allesley, Coundon, Binley, Walsgrave, Coventry City Centre, Bedworth approaches, and Warwick University campus.</li>
      <li><strong>Warwick (Wedgnock House DTC) &amp; Nuneaton (Vernons Lane DTC):</strong> Route practice and practical test journeys <strong>starting from Coventry only</strong>. There is no learner pick-up in Warwick, Nuneaton, or Leamington Spa.</li>
      <li><strong>Transmission availability:</strong> Online booking currently covers manual dual-control lessons and intensive courses. Please call or WhatsApp ${PHONE_DISPLAY} to check future automatic lesson availability.</li>
    </ul>
  </section>`;
}

export const SEO_LANDING_PAGES: SeoPageConfig[] = [
  {
    slug: '/driving-lessons-coventry',
    navLabel: 'Driving Lessons Coventry',
    title: 'Driving Lessons Coventry | Manual & Beginner Tuition | Ignite',
    metaDescription:
      'Structured manual driving lessons in Coventry (CV1–CV6 pick-up) with a DVSA-approved ADI. 2-hour sessions, block discounts & 14-day refund. Call 0786 66 77 66 7.',
    h1: 'Driving Lessons in Coventry',
    eyebrow: 'Coventry CV1–CV6 Pick-Up Only · DVSA Approved',
    lead: 'Structured, client-centred manual driving lessons across Coventry with DVSA Approved Driving Instructor Mohammed Farukh Khan. Build real road confidence from your very first drive to your practical test.',
    breadcrumbLabel: 'Driving Lessons Coventry',
    ogImageAlt: 'Ignite Driving Academy dual-control cars serving Coventry CV1–CV6 learners',
    lastmod: '2026-12-28',
    priority: '0.95',
    serviceSchema: {
      name: 'Driving Lessons in Coventry',
      serviceType: 'Driving Instruction',
      description:
        'Manual dual-control driving lessons for beginners, nervous learners, refresher drivers, and practical test preparation starting in Coventry CV1–CV6.',
      offers: [
        { name: '1-Hour Single Manual Lesson', price: '36.00' },
        { name: '1.5-Hour Single Manual Lesson', price: '54.00' },
        { name: '2-Hour Single Manual Lesson (Recommended)', price: '68.00' },
        { name: '10-Hour Lesson Block', price: '330.00' },
        { name: '20-Hour Lesson Block', price: '640.00' },
      ],
    },
    faqs: [
      {
        question: 'Where do Coventry driving lessons start?',
        answer:
          'All lessons start from Coventry CV1–CV6 postcodes including Earlsdon, Tile Hill, Canley, Cheylesmore, Allesley, Coundon, Binley, and Walsgrave. We also drive from Coventry to Warwick and Nuneaton test centres for practice and test journeys only.',
      },
      {
        question: 'Are 2-hour driving lessons recommended?',
        answer:
          'Yes. Two-hour lessons (£68.00) save £4 compared to two 1-hour lessons and give enough time to travel to multi-lane roundabouts, dual carriageways, and Bayton Road test routes while still reviewing your progress calmly.',
      },
      {
        question: 'Can I book automatic driving lessons online right now?',
        answer:
          'Online bookings currently focus on manual dual-control driving lessons and intensive courses. Please call or WhatsApp 0786 66 77 66 7 to ask about upcoming automatic availability.',
      },
    ],
    renderBody: () => `
      <section class="grid-2">
        <article class="card">
          <h2>Beginner Driving Lessons Coventry</h2>
          <p>Never driven before? Every beginner starts on quiet Coventry residential streets with calm guidance through your provisional licence check, 20-metre eyesight test, cockpit drill, clutch control, moving off, and stopping safely.</p>
          <p>We track all 27 official DVSA <em>Ready to Pass?</em> skills step by step so you always know what you have mastered and what comes next.</p>
          <a class="text-link" href="/driving-lesson-prices-coventry">See beginner &amp; taster prices →</a>
        </article>
        <article class="card">
          <h2>Manual Driving Lessons Coventry</h2>
          <p>Passing in a manual dual-control car earns a full UK Category B licence allowing you to drive both manual and automatic vehicles. Our lessons blend calm coaching with practical Coventry traffic, roundabouts, and dual-carriageway merging.</p>
          <p>Refresher lessons are also available for full licence holders returning to driving or building motorway and parking confidence.</p>
          <a class="text-link" href="/driving-instructor-coventry">Meet your Coventry instructor →</a>
        </article>
      </section>
      <section class="card">
        <h2>Why Learners Choose Structured 2-Hour Sessions</h2>
        <ul>
          <li><strong>More meaningful driving time:</strong> Reach Bayton Road (CV7 9EJ), A45/A46 corridors, and complex roundabouts without rushing back after 40 minutes.</li>
          <li><strong>Client-centred coaching:</strong> Every session adapts to your pace, questions, and confidence level rather than following a rigid script.</li>
          <li><strong>Transparent consumer terms:</strong> Full 14-day refund guarantee on unused lessons and clear 24-hour notice for free changes or cancellations.</li>
        </ul>
      </section>
      ${renderCoverageNotice()}
      <section class="card">
        <h2>Popular Coventry Pick-Up Neighbourhoods</h2>
        <div class="chip-grid">
          ${COVENTRY_AREA_GUIDES.map(
            (area) => `<a class="area-link" href="/coventry-areas-covered#${escapeHtml(area.slug)}">${escapeHtml(area.name)} (${escapeHtml(area.postcode)})</a>`
          ).join('')}
        </div>
      </section>
    `,
  },
  {
    slug: '/driving-instructor-coventry',
    navLabel: 'Driving Instructor Coventry',
    title: 'Driving Instructor Coventry | Mohammed Farukh Khan (DVSA ADI)',
    metaDescription:
      'Learn with Mohammed Farukh Khan, a DVSA Approved Driving Instructor (ADI) in Coventry. Client-centred coaching, calm feedback & CV1–CV6 pick-up. Call 0786 66 77 66 7.',
    h1: 'DVSA-Approved Driving Instructor in Coventry',
    eyebrow: 'Meet Your Lead Instructor · Formerly Lucky Driving School Coventry',
    lead: 'Personalised, calm, and structured driving tuition led by Mohammed Farukh Khan — an independent Coventry DVSA Approved Driving Instructor (ADI) dedicated to safe Skills for Life.',
    breadcrumbLabel: 'Driving Instructor Coventry',
    ogImageAlt: 'Ignite Driving Academy Coventry lead instructor and dual-control tuition vehicle',
    lastmod: '2026-12-28',
    priority: '0.9',
    includePersonSchema: true,
    faqs: [
      {
        question: 'Is Ignite Driving Academy independent?',
        answer:
          'Yes. Ignite Driving Academy (formerly Lucky Driving School Coventry) is an independent Coventry driving academy led by Mohammed Farukh Khan, focused strictly on Coventry CV1–CV6 pick-ups and local Midlands test routes.',
      },
      {
        question: 'What is a DVSA Approved Driving Instructor (ADI)?',
        answer:
          'A qualified ADI holds a green octagonal DVSA badge confirming they have passed all three official qualifying exams and undergo regular DVSA Standards Checks for safety, risk management, and coaching quality.',
      },
    ],
    renderBody: () => `
      <section class="grid-2">
        <article class="card">
          <h2>Client-Centred Coaching Philosophy</h2>
          <p>Good instruction is calm, structured, and built around how <em>you</em> learn best. Instead of shouting directions, we ask practical questions that help you read traffic earlier, anticipate hazards, and make independent decisions safely.</p>
          <ul>
            <li>Qualified green-badge DVSA Approved Driving Instructor (ADI).</li>
            <li>Modern dual-control manual tuition car maintained for learner safety.</li>
            <li>Clear written progress tracking across all 27 official DVSA skills.</li>
            <li>Honest advice on when you are genuinely ready to sit your practical test.</li>
          </ul>
        </article>
        <article class="card">
          <h2>Choosing the Right Instructor in Coventry</h2>
          <p>When comparing local driving schools, always check for a valid DVSA ADI badge, transparent pricing, genuine local reviews, and clear cancellation and refund policies before paying for a large block.</p>
          <p>Read our full Google reviews directly on our <a class="text-link" href="${GBP_URL}" rel="noopener noreferrer">verified Google Business Profile</a> or review our academy terms online.</p>
          <p><a class="btn-primary" href="/book">Check Availability &amp; Book</a></p>
        </article>
      </section>
      <section class="card">
        <h2>Skills for Life — Beyond Passing the Test</h2>
        <p>The UK practical driving test lasts around 40 minutes, but independent driving lasts a lifetime. Our coaching covers rural bends around Allesley, multi-lane spiral roundabouts in Cheylesmore and Binley, university cycling zones in Canley, and high-speed dual carriageways so you feel genuinely prepared once your L-plates come off.</p>
      </section>
      ${renderCoverageNotice()}
    `,
  },
  {
    slug: '/intensive-driving-courses-coventry',
    navLabel: 'Intensive Driving Courses',
    title: 'Intensive Driving Courses Coventry | 10–40 Hour Crash Courses',
    metaDescription:
      'Accelerated 10, 20, 30 & 40-hour intensive driving courses starting in Coventry (CV1–CV6). Manual dual-control coaching & DL25 mock tests. Call 0786 66 77 66 7.',
    h1: 'Intensive Driving Courses in Coventry',
    eyebrow: 'Focused 10–40 Hour Accelerated Courses · Paid Upfront',
    lead: 'Need to build driving skills quickly? Our intensive manual courses compress structured DVSA tuition into focused days or weeks starting from Coventry CV1–CV6.',
    breadcrumbLabel: 'Intensive Driving Courses',
    ogImageAlt: 'Intensive driving courses in Coventry with Ignite Driving Academy',
    lastmod: '2026-12-28',
    priority: '0.9',
    serviceSchema: {
      name: 'Intensive Driving Courses in Coventry',
      serviceType: 'Intensive Driving Course',
      description: '10, 20, 30, and 40-hour intensive manual driving courses starting in Coventry CV1–CV6.',
      offers: INTENSIVE_PACKAGES.map((p) => ({ name: p.name, price: p.basePrice.toFixed(2) })),
    },
    faqs: [
      {
        question: 'Do intensive driving courses guarantee a pass?',
        answer:
          'No responsible driving school can guarantee a pass. Your test readiness depends on consistent safe driving under real road conditions, and your instructor will advise honestly before you sit a practical test.',
      },
      {
        question: 'Are DVSA theory or practical test fees included?',
        answer:
          'No. Official DVSA theory (£23) and practical test fees (£62 weekday / £75 evenings, weekends & bank holidays) are paid directly to GOV.UK. Always confirm instructor diary availability before booking a test date.',
      },
    ],
    renderBody: () => `
      ${renderPriceTable(
        'Intensive Course Packages (Manual · Coventry CV1–CV6)',
        'All intensive courses are paid in full upfront via Faster Payments / Bank Transfer (no instalments or partial deposits), covered by our 14-day cancellation right on unused hours.',
        INTENSIVE_PACKAGES
      )}
      <section class="grid-2">
        <article class="card">
          <h2>Which Intensive Course Suits You?</h2>
          <ul>
            <li><strong>10 Hours (£500):</strong> Nearly test-ready learners polishing roundabouts, manoeuvres, and Bayton Road routes.</li>
            <li><strong>20 Hours (£900):</strong> Learners already confident at basic junctions wanting focused independent driving and mock tests.</li>
            <li><strong>30 Hours (£1,300):</strong> Part-trained drivers building steady control on dual carriageways and multi-lane junctions.</li>
            <li><strong>40 Hours (£1,700):</strong> Complete beginners working through all 27 DVSA skills from cockpit drill to mock exams.</li>
          </ul>
        </article>
        <article class="card">
          <h2>Honest Guidance Before You Book</h2>
          <p>Intensive courses demand concentration and stamina. We recommend booking an initial assessment or calling us on <a class="text-link" href="tel:${PHONE_E164}">${PHONE_DISPLAY}</a> to confirm diary availability around your preferred weeks and theory test status.</p>
          <p><strong>Important:</strong> Do not book a non-refundable DVSA practical test slot until your instructor confirms both car availability and test readiness.</p>
        </article>
      </section>
      ${renderCoverageNotice()}
    `,
  },
  {
    slug: '/nervous-drivers-coventry',
    navLabel: 'Nervous Drivers Coventry',
    title: 'Driving Lessons for Nervous Drivers Coventry | Calm ADI Coaching',
    metaDescription:
      'Supportive driving lessons for nervous drivers and anxious beginners in Coventry (CV1–CV6). Patient DVSA ADI coaching at your pace. Call 0786 66 77 66 7.',
    h1: 'Driving Lessons for Nervous Drivers in Coventry',
    eyebrow: 'Patient, Calm & Unhurried Tuition · Coventry CV1–CV6',
    lead: 'Feeling anxious about roundabouts, stalling, or starting from scratch is completely normal. Our client-centred lessons move strictly at your pace so confidence grows naturally.',
    breadcrumbLabel: 'Nervous Drivers',
    ogImageAlt: 'Calm driving lessons for nervous drivers in Coventry',
    lastmod: '2026-12-28',
    priority: '0.85',
    serviceSchema: {
      name: 'Driving Lessons for Nervous Drivers in Coventry',
      serviceType: 'Driving Instruction',
      description:
        'Calm, patient manual driving tuition and refresher lessons tailored for anxious beginners and returning drivers in Coventry.',
    },
    faqs: [
      {
        question: 'Will I have to drive on busy Coventry roads on my first lesson?',
        answer:
          'Never. Your instructor drives calmly to a quiet residential street nearby where you can get comfortable with seating, pedals, and gentle moving off without pressure from city-centre traffic.',
      },
      {
        question: 'Do you offer refresher lessons if I already hold a licence?',
        answer:
          'Yes. Refresher driving lessons in Coventry help full licence holders rebuild confidence after a break from driving, after a knock to confidence, or before tackling multi-lane roundabouts and parking.',
      },
    ],
    renderBody: () => `
      <section class="grid-2">
        <article class="card">
          <h2>How We Reduce Driving Anxiety</h2>
          <ul>
            <li><strong>Step-by-step route building:</strong> Start in calm estates around Allesley, Tile Hill, or Earlsdon before stepping up to busier corridors.</li>
            <li><strong>Pause-and-reset habit:</strong> If a stall or mistake rattles you, we pull up safely, breathe, and talk it through without judgement.</li>
            <li><strong>Dual-control safety net:</strong> Modern dual controls mean your instructor can calmly assist at any moment while you build real control.</li>
            <li><strong>Clear goals every session:</strong> Knowing exactly what you are practising eliminates surprises and helps anxiety fade quickly.</li>
          </ul>
        </article>
        <article class="card">
          <h2>Refresher Lessons for Returning Drivers</h2>
          <p>Already passed years ago but feel hesitant around modern ring roads, reverse bay parking, or busy Coventry junctions? Short 2-hour refresher sessions let you rebuild safe instincts fast in a calm, supportive setting.</p>
          <p><a class="text-link" href="/coventry-driving-guides#top-tips-for-nervous-learner-drivers">Read our practical tips for nervous learners →</a></p>
        </article>
      </section>
      ${renderCoverageNotice()}
    `,
  },
  {
    slug: '/driving-lesson-prices-coventry',
    navLabel: 'Lesson Prices Coventry',
    title: 'Driving Lesson Prices Coventry | Blocks & Offers | Ignite',
    metaDescription:
      'Transparent Coventry driving lesson prices: single lessons £36–£68, 5–20 hr blocks £170–£640, intensive courses £500–£1,700 & 14-day refund. No hidden fees.',
    h1: 'Driving Lesson Prices in Coventry',
    eyebrow: 'Transparent GBP Tariffs · Paid in Full Upfront',
    lead: 'Clear, upfront pricing for single lessons, prepaid block bookings, introductory offers, intensive courses, and test-day car hire for existing Ignite learners.',
    breadcrumbLabel: 'Lesson Prices',
    ogImageAlt: 'Ignite Driving Academy Coventry lesson price guide',
    lastmod: '2026-12-28',
    priority: '0.9',
    serviceSchema: {
      name: 'Coventry Driving Lesson Packages',
      serviceType: 'Driving Lessons',
      description: 'Single lessons, prepaid block bookings, hot offers, intensive courses, and test-day car hire in Coventry.',
      offers: [...SINGLE_LESSON_PACKAGES, ...LESSON_PACKAGES, ...HOT_OFFER_PACKAGES].map((p) => ({
        name: p.name,
        price: p.basePrice.toFixed(2),
      })),
    },
    faqs: [
      {
        question: 'Are there instalment plans?',
        answer:
          'No. All lessons, block bookings, offers, and intensive courses must be paid in full upfront via Faster Payments / Bank Transfer (£0 fee, manual bank verification). Online card payments via Stripe remain disabled until connected and tested.',
      },
      {
        question: 'What is the 14-day refund guarantee?',
        answer:
          'Unused driving lessons or eligible packages purchased online qualify for a full refund within 14 days of purchase, subject to Academy terms and statutory consumer rights.',
      },
      {
        question: 'What is the cancellation notice period?',
        answer:
          'At least 24 hours’ notice is required for a free cancellation or reschedule. Cancellations under 24 hours or being absent 15 minutes from pick-up incur the full lesson charge (genuine emergencies may be waived).',
      },
    ],
    renderBody: () => `
      ${renderPriceTable(
        'Single Pay-As-You-Go Lessons',
        '2-hour lessons are recommended for steady progress and enough route time to reach Coventry test routes.',
        SINGLE_LESSON_PACKAGES
      )}
      ${renderPriceTable(
        'Prepaid Block Bookings (Best Value per Hour)',
        'Save £3/hr on the 10-hour block and £4/hr on the 20-hour block compared to single 1-hour lessons.',
        LESSON_PACKAGES
      )}
      ${renderPriceTable(
        'Introductory & Seasonal Offers',
        'Subject to active availability and diary slots. Paid in full upfront.',
        HOT_OFFER_PACKAGES
      )}
      ${renderPriceTable(
        'Intensive Driving Courses',
        'Condensed 10 to 40-hour manual courses starting in Coventry (CV1–CV6 pick-up only).',
        INTENSIVE_PACKAGES
      )}
      ${renderPriceTable(
        'Practical Test Day Car Hire (Existing Ignite Learners Only)',
        'Strictly for current Ignite Driving Academy pupils whose instructor confirms test readiness. DVSA test fee not included.',
        TEST_DAY_HIRE_PACKAGES
      )}
      <section class="callout">
        <h2>Separate Official DVSA Fees (Paid to GOV.UK)</h2>
        <p>Budget separately for UK government fees: <strong>£34</strong> provisional licence (online), <strong>£23</strong> theory test, and <strong>£62</strong> weekday practical test (<strong>£75</strong> evenings, weekends, and bank holidays).</p>
      </section>
    `,
  },
  {
    slug: '/coventry-roundabout-guides',
    navLabel: 'Coventry Roundabout Guides',
    title: 'Coventry Roundabout Guides | Bayton Road & Ring Road Tips',
    metaDescription:
      'Local guide to Coventry’s trickiest roundabouts: Longford Island, Tollbar/Stivichall, Ring Road (A4053) & Bedworth mini-roundabouts for test prep.',
    h1: 'Coventry Roundabout Guides',
    eyebrow: 'Local Test-Route Hazard & Lane Discipline Tips',
    lead: 'Practical lane-discipline, mirror-timing, and speed-control advice for the major Coventry, Exhall, and Bedworth roundabouts commonly encountered on local driving lessons and practical tests.',
    breadcrumbLabel: 'Roundabout Guides',
    ogImageAlt: 'Coventry roundabout driving guide for learner drivers',
    lastmod: '2026-12-28',
    priority: '0.85',
    renderBody: () => `
      <section class="grid-2">
        <article class="card">
          <h2>Longford Island (A444 / Bedworth Approach)</h2>
          <p>A key multi-lane junction near Bayton Road Practical Test Centre. Read overhead lane signs early, stay steady inside spiral markings, and check left and centre mirrors before signalling to exit onto the A444 or Bedworth Road.</p>
        </article>
        <article class="card">
          <h2>Stivichall &amp; Tollbar / A45–A46 Approaches</h2>
          <p>High-speed dual-carriageway transitions where late lane changes cause serious faults. Commit to your lane before the dashed merge lines begin, keep your speed balanced with traffic flow, and avoid drifting across painted chevrons.</p>
        </article>
        <article class="card">
          <h2>Coventry Ring Road (A4053)</h2>
          <p>Short slip roads require decisive mirror-and-blind-spot checks, matching traffic speed safely, and clear early signalling before exiting. Take extra care with vehicles joining from the left while others prepare to exit across your path.</p>
        </article>
        <article class="card">
          <h2>Bedworth Double Mini-Roundabouts</h2>
          <p>Approach slowly in second or first gear so you can give way to traffic from your right on the first mini-roundabout, then immediately reassess priority again for the second. Keep signals clear and never rush over painted domes.</p>
        </article>
      </section>
      <section class="card">
        <h2>Core MSPSL Roundabout Habit</h2>
        <ul>
          <li><strong>Mirrors:</strong> Centre and relevant side mirror well before braking or shifting lanes.</li>
          <li><strong>Signal:</strong> Clearly show intention only when it will not mislead other road users.</li>
          <li><strong>Position:</strong> Follow painted lane arrows and keep disciplined spacing inside spiral lanes.</li>
          <li><strong>Speed &amp; Look:</strong> Approach at a speed where you can stop comfortably or roll smoothly into a genuine safe gap.</li>
        </ul>
      </section>
      ${renderCoverageNotice()}
    `,
  },
  {
    slug: '/driving-test-preparation-coventry',
    navLabel: 'Test Preparation Coventry',
    title: 'Driving Test Preparation Coventry | Bayton Road DTC Guide',
    metaDescription:
      'Prepare for your Coventry driving test at Bayton Road (CV7 9EJ). Realistic DL25 mock tests, Show Me / Tell Me revision & Warwick/Nuneaton test trips.',
    h1: 'Driving Test Preparation in Coventry',
    eyebrow: 'Bayton Road (CV7 9EJ) · Warwick & Nuneaton Test Journeys',
    lead: 'Practical, structured preparation for the ~40-minute UK DVSA practical driving test, including DL25 mock exams, independent Sat-Nav driving, manoeuvres, and Show Me / Tell Me checks.',
    breadcrumbLabel: 'Test Preparation',
    ogImageAlt: 'Driving test preparation for Coventry Bayton Road DTC',
    lastmod: '2026-12-28',
    priority: '0.9',
    serviceSchema: {
      name: 'Driving Test Preparation in Coventry',
      serviceType: 'Driving Test Preparation',
      description:
        'Mock driving tests, Show Me / Tell Me revision, and test-day car hire for existing Ignite Driving Academy learners starting in Coventry.',
    },
    faqs: [
      {
        question: 'Can I hire the Ignite car just for my driving test if I learned elsewhere?',
        answer:
          'No. Test day car hire (£68 for 2 hours / £85 for 2.5 hours) is strictly for existing Ignite Driving Academy learners taking regular lessons whose instructor has confirmed test readiness.',
      },
      {
        question: 'How many faults are allowed on the UK practical driving test?',
        answer:
          'You pass with 15 or fewer driving faults (minors) and zero serious or dangerous faults.',
      },
    ],
    renderBody: () => `
      <section class="grid-2">
        <article class="card">
          <h2>Coventry Bayton Road Test Centre (CV7 9EJ)</h2>
          <p>Located on Bayton Road Industrial Estate in Exhall, routes mix industrial estate exits, residential meeting-traffic streets, national speed-limit bends, dual carriageways, and busy roundabouts such as Longford Island.</p>
          <p>Practice two-hour lessons from your Coventry pick-up address let you experience realistic test conditions without rushing.</p>
        </article>
        <article class="card">
          <h2>Warwick &amp; Nuneaton Test Centres (From Coventry Only)</h2>
          <p>Starting strictly from Coventry CV1–CV6, we take learners to <strong>Warwick (Wedgnock House, CV34 5GN)</strong> and <strong>Nuneaton (Vernons Lane, CV11 5DA)</strong> for route practice and practical tests only. No pick-up is offered in Warwick or Nuneaton.</p>
        </article>
      </section>
      <section class="card">
        <h2>Test-Day Checklist</h2>
        <ul>
          <li>Bring your signed UK photocard provisional driving licence (and glasses/contact lenses if required for the 20m eyesight check).</li>
          <li>Revise all 21 official DVSA Show Me / Tell Me vehicle safety questions.</li>
          <li>Sit realistic 40-minute DL25 mock tests covering Sat-Nav independent driving, emergency stop practice, and all four manoeuvres.</li>
          <li>Confirm instructor availability <strong>before</strong> booking or moving a DVSA test date.</li>
        </ul>
      </section>
    `,
  },
  {
    slug: '/coventry-areas-covered',
    navLabel: 'Coventry Areas Covered',
    title: 'Coventry Areas Covered | CV1–CV6 Driving Lessons | Ignite',
    metaDescription:
      'Door-to-door Coventry driving lessons in Earlsdon, Tile Hill, Canley, Cheylesmore, Allesley, Coundon, Binley & Walsgrave (CV1–CV6 pick-up only).',
    h1: 'Coventry Areas Covered (CV1–CV6 Pick-Up Only)',
    eyebrow: '8 Key Local Neighbourhood Guides · Door-to-Door Start Points',
    lead: 'Explore local road challenges, key practice junctions, and test-route tips across the Coventry neighbourhoods where Ignite Driving Academy provides door-to-door pick-up.',
    breadcrumbLabel: 'Coventry Areas Covered',
    ogImageAlt: 'Coventry neighbourhoods covered by Ignite Driving Academy CV1 to CV6',
    lastmod: '2026-12-28',
    priority: '0.85',
    renderBody: () => `
      ${renderCoverageNotice()}
      <section class="grid-2">
        ${COVENTRY_AREA_GUIDES.map(
          (area) => `<article class="card" id="${escapeHtml(area.slug)}">
            <h2>${escapeHtml(area.name)} <span class="badge">${escapeHtml(area.postcode)}</span></h2>
            <p>${escapeHtml(area.summary)}</p>
            <p><strong>Key practice roads:</strong> ${escapeHtml(area.keyRoads)}</p>
            <p><strong>Test preparation:</strong> ${escapeHtml(area.testPrepNote)}</p>
            <p class="tip"><strong>Instructor tip:</strong> ${escapeHtml(area.tip)}</p>
          </article>`
        ).join('')}
      </section>
    `,
  },
  {
    slug: '/coventry-driving-guides',
    navLabel: 'Driving Guides',
    title: 'Coventry Driving Guides | Costs, First Lesson & Test Tips',
    metaDescription:
      'Practical driving guides for Coventry learners: lesson costs, choosing a DVSA ADI, first lesson steps, test prep, manual vs automatic & nervous driver tips.',
    h1: 'Coventry Driving Guides &amp; Learner Advice',
    eyebrow: '9 Original Practical Guides · Updated December 2026',
    lead: 'Honest, practical answers to the questions Coventry learners ask most — written to help you prepare calmly, budget clearly, and avoid common test faults.',
    breadcrumbLabel: 'Driving Guides',
    ogImageAlt: 'Practical driving guides for Coventry learners',
    lastmod: '2026-12-28',
    priority: '0.85',
    renderBody: () => `
      <nav class="card" aria-label="Guide contents">
        <h2>Jump to a Guide</h2>
        <ul>
          ${DRIVING_GUIDE_ARTICLES.map(
            (art) => `<li><a class="text-link" href="#${escapeHtml(art.slug)}">${escapeHtml(art.title)}</a> <span class="muted">(${escapeHtml(art.category)} · ${escapeHtml(art.readTime)})</span></li>`
          ).join('')}
        </ul>
      </nav>
      ${DRIVING_GUIDE_ARTICLES.map(
        (art) => `<article class="card" id="${escapeHtml(art.slug)}">
          <div class="meta-line">${escapeHtml(art.category)} · ${escapeHtml(art.readTime)} · Updated ${escapeHtml(art.publishedDate)}</div>
          <h2>${escapeHtml(art.title)}</h2>
          <p class="lead-sm">${escapeHtml(art.summary)}</p>
          ${art.sections
            .map(
              (sec) => `<h3>${escapeHtml(sec.heading)}</h3>
              ${(sec.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
              ${sec.bullets ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}`
            )
            .join('')}
        </article>`
      ).join('')}
    `,
  },
  {
    slug: '/learner-photography-policy',
    navLabel: 'Photography Policy',
    title: 'Learner Photography & Promotional Content Policy | Ignite',
    metaDescription:
      'Read Ignite Driving Academy’s policy on voluntary learner photographs, videos, under-18 permission, UK data protection & withdrawal requests.',
    h1: 'Learner Photography, Videos and Promotional Content',
    eyebrow: 'Privacy & Data Protection · Voluntary Permission',
    lead: 'Ignite Driving Academy may occasionally take photographs or videos of learners to celebrate achievements, including successful driving tests, milestones and other memorable moments.',
    breadcrumbLabel: 'Photography Policy',
    ogImageAlt: 'Ignite Driving Academy learner photography and privacy policy',
    lastmod: '2026-12-28',
    priority: '0.5',
    renderBody: () => `
      <section class="card">
        <h2>Separate Permission for Promotional Use</h2>
        <p>With your separate permission, these photographs or videos may be used for promotional and marketing purposes, including publication on our website, social media platforms, business profiles and other advertising or promotional materials.</p>
        <h2>Your Choice and Permission</h2>
        <ul>
          <li>Participation in promotional photography is entirely voluntary.</li>
          <li>We will not publish identifiable photographs or videos for promotional purposes without the appropriate permission.</li>
          <li>You may decline photography or publication without affecting your driving lessons, bookings or the service you receive.</li>
          <li>You may withdraw your permission at any time by contacting Ignite Driving Academy.</li>
          <li>Following a withdrawal request, we will take reasonable steps to remove the relevant content from platforms and channels under our control. We cannot guarantee removal of copies independently shared, downloaded or republished by third parties.</li>
        </ul>
        <h2>Learners Under 18</h2>
        <p>Where a learner is under 18, we will obtain appropriate permission from a parent or legal guardian as well as taking account of the young person’s understanding and wishes before publishing identifiable promotional content.</p>
        <h2>Privacy and Data Protection</h2>
        <p>Photographs and videos that identify individuals are handled as personal data in accordance with applicable UK data protection legislation. We will use them only for the purposes explained in our privacy notice and retain them in accordance with our data retention policy.</p>
        <h2>Questions or Withdrawal Requests</h2>
        <p>For questions, permission withdrawal or requests relating to photographs and videos, please contact Ignite Driving Academy on <a class="text-link" href="tel:${PHONE_E164}">${PHONE_DISPLAY}</a> or via our main website contact section.</p>
      </section>
    `,
  },
];

export const SEO_LANDING_PAGE_MAP = new Map<string, SeoPageConfig>(
  SEO_LANDING_PAGES.map((page) => [page.slug, page])
);

const SHARED_CSS = `
  :root {
    --navy: #061133;
    --navy-deep: #040B20;
    --royal: #1B43B8;
    --gold: #F2C144;
    --gold-soft: #FAE392;
    --bg: #F7F8FB;
    --ink: #0F172A;
    --muted: #475569;
    --border: #CBD5E1;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Public Sans", Arial, sans-serif;
    background: var(--bg);
    color: var(--ink);
    line-height: 1.65;
  }
  a { color: inherit; }
  .topbar {
    background: var(--navy-deep);
    color: #fff;
    border-bottom: 1px solid rgba(242,193,68,0.28);
    position: sticky;
    top: 0;
    z-index: 20;
  }
  .topbar-inner {
    max-width: 1120px;
    margin: 0 auto;
    padding: 0.75rem 1.25rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .brand {
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-decoration: none;
    font-size: 1rem;
  }
  .brand span { color: var(--gold); }
  .top-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .top-link {
    text-decoration: none;
    font-size: 0.9rem;
    color: #E2E8F0;
    padding: 0.45rem 0.75rem;
    border-radius: 8px;
  }
  .top-link:hover { background: rgba(255,255,255,0.08); color: #fff; }
  .btn-primary, .btn-gold {
    display: inline-block;
    text-decoration: none;
    font-weight: 700;
    padding: 0.65rem 1.15rem;
    border-radius: 10px;
    font-size: 0.95rem;
  }
  .btn-primary { background: var(--royal); color: #fff; }
  .btn-primary:hover { background: #143391; }
  .btn-gold { background: var(--gold); color: var(--navy-deep); }
  .btn-gold:hover { background: #f8d269; }
  .btn-outline {
    display: inline-block;
    text-decoration: none;
    font-weight: 700;
    padding: 0.65rem 1.15rem;
    border-radius: 10px;
    font-size: 0.95rem;
    border: 1px solid rgba(255,255,255,0.4);
    color: #fff;
  }
  .hero {
    background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 65%, #102B72 100%);
    color: #fff;
    padding: 2rem 1.25rem 2.75rem;
  }
  .hero-inner {
    max-width: 1120px;
    margin: 0 auto;
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 2rem;
    align-items: center;
  }
  .breadcrumb {
    font-size: 0.85rem;
    color: #CBD5E1;
    margin: 0 0 1rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .breadcrumb a { color: var(--gold-soft); text-decoration: none; }
  .breadcrumb a:hover { text-decoration: underline; }
  .eyebrow {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--gold-soft);
    margin: 0 0 0.5rem;
  }
  .hero h1 {
    font-size: clamp(1.85rem, 3.6vw, 2.75rem);
    line-height: 1.15;
    margin: 0 0 0.85rem;
    font-weight: 800;
  }
  .hero .lead {
    font-size: 1.05rem;
    color: #E2E8F0;
    margin: 0 0 1.35rem;
    max-width: 60ch;
  }
  .hero-media img {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 14px;
    border: 1px solid rgba(242,193,68,0.35);
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }
  .cta-row { display: flex; flex-wrap: wrap; gap: 0.75rem; }
  main {
    max-width: 1120px;
    margin: 0 auto;
    padding: 2rem 1.25rem 3.5rem;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.25rem;
  }
  .card {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 1.5rem;
  }
  .callout {
    background: #EEF2FF;
    border: 1px solid #C7D2FE;
    border-left: 4px solid var(--royal);
    border-radius: 12px;
    padding: 1.25rem 1.5rem;
  }
  h2 { font-size: 1.35rem; line-height: 1.25; margin: 0 0 0.75rem; color: var(--navy); }
  h3 { font-size: 1.08rem; margin: 1.15rem 0 0.4rem; color: var(--navy); }
  p { margin: 0 0 0.85rem; }
  ul { margin: 0.25rem 0 0.85rem; padding-left: 1.25rem; }
  li { margin-bottom: 0.45rem; }
  .muted { color: var(--muted); font-size: 0.92rem; }
  .meta-line { font-size: 0.8rem; font-weight: 700; color: var(--royal); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.35rem; }
  .lead-sm { color: var(--muted); font-size: 1rem; }
  .badge {
    display: inline-block;
    background: #E2E8F0;
    color: var(--navy);
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.15rem 0.5rem;
    border-radius: 6px;
    vertical-align: middle;
    margin-left: 0.35rem;
  }
  .tip {
    background: #FEF9E7;
    border-left: 3px solid var(--gold);
    padding: 0.65rem 0.85rem;
    border-radius: 6px;
    font-size: 0.95rem;
  }
  .was { color: #64748B; text-decoration: line-through; font-size: 0.85rem; margin-left: 0.35rem; }
  .note { color: var(--muted); font-size: 0.82rem; font-weight: 400; }
  .text-link { color: var(--royal); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
  th, td { text-align: left; padding: 0.7rem 0.65rem; border-bottom: 1px solid #E2E8F0; }
  th { background: #F1F5F9; color: var(--navy); font-weight: 700; }
  .chip-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .area-link {
    display: inline-block;
    background: #F1F5F9;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.45rem 0.75rem;
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
    color: var(--navy);
  }
  .area-link:hover { border-color: var(--royal); color: var(--royal); }
  .faq details {
    border-top: 1px solid #E2E8F0;
    padding: 0.85rem 0;
  }
  .faq details:first-of-type { border-top: none; }
  .faq summary {
    cursor: pointer;
    font-weight: 700;
    color: var(--navy);
  }
  .faq p { margin-top: 0.55rem; margin-bottom: 0; color: var(--muted); }
  .related-nav {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.65rem;
  }
  .related-nav a {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0.7rem 0.9rem;
    text-decoration: none;
    font-weight: 600;
    font-size: 0.92rem;
    color: var(--navy);
  }
  .related-nav a:hover { border-color: var(--royal); color: var(--royal); }
  footer {
    background: var(--navy-deep);
    color: #CBD5E1;
    border-top: 1px solid rgba(242,193,68,0.28);
    padding: 2.25rem 1.25rem;
    font-size: 0.9rem;
  }
  .footer-inner {
    max-width: 1120px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 1.5rem;
  }
  footer a { color: var(--gold-soft); text-decoration: none; }
  footer a:hover { text-decoration: underline; }
  @media (max-width: 820px) {
    .hero-inner, .grid-2 { grid-template-columns: 1fr; }
  }
`;

export function renderSeoLandingPageHtml(page: SeoPageConfig): string {
  const canonical = `${SITE_ORIGIN}${page.slug}`;
  const graph: Array<Record<string, unknown>> = [
    ORG_NODE,
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: `${SITE_ORIGIN}/`,
      name: BUSINESS_NAME,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      inLanguage: 'en-GB',
    },
    {
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: page.title,
      description: page.metaDescription,
      inLanguage: 'en-GB',
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      about: { '@id': `${SITE_ORIGIN}/#organization` },
      dateModified: page.lastmod,
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: page.breadcrumbLabel, item: canonical },
      ],
    },
  ];

  if (page.includePersonSchema) {
    graph.push(INSTRUCTOR_NODE);
  }

  if (page.serviceSchema) {
    const svcNode: Record<string, unknown> = {
      '@type': 'Service',
      '@id': `${canonical}#service`,
      name: page.serviceSchema.name,
      serviceType: page.serviceSchema.serviceType,
      provider: { '@id': `${SITE_ORIGIN}/#organization` },
      areaServed: { '@type': 'City', name: 'Coventry' },
      description: page.serviceSchema.description,
    };
    if (page.serviceSchema.offers?.length) {
      svcNode.offers = page.serviceSchema.offers.map((offer) => ({
        '@type': 'Offer',
        name: offer.name,
        price: offer.price,
        priceCurrency: 'GBP',
        availability: 'https://schema.org/InStock',
        url: canonical,
      }));
    }
    graph.push(svcNode);
  }

  if (page.faqs?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: page.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    });
  }

  const faqHtml = page.faqs?.length
    ? `<section class="card faq">
        <h2>Frequently Asked Questions</h2>
        ${page.faqs
          .map(
            (faq) => `<details open>
              <summary>${escapeHtml(faq.question)}</summary>
              <p>${escapeHtml(faq.answer)}</p>
            </details>`
          )
          .join('')}
      </section>`
    : '';

  const relatedLinksHtml = SEO_LANDING_PAGES.filter((p) => p.slug !== page.slug)
    .map((p) => `<a href="${escapeHtml(p.slug)}">${escapeHtml(p.navLabel)}</a>`)
    .join('');

  return `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="theme-color" content="#040B20" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeHtml(page.metaDescription)}" />
    <link rel="canonical" href="${canonical}" />
    <link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml" />
    <link rel="alternate" type="text/plain" title="LLMs Summary" href="/llms.txt" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="en_GB" />
    <meta property="og:site_name" content="${BUSINESS_NAME}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:title" content="${escapeHtml(page.title)}" />
    <meta property="og:description" content="${escapeHtml(page.metaDescription)}" />
    <meta property="og:image" content="${SITE_ORIGIN}${HERO_IMAGE_PATH}" />
    <meta property="og:image:alt" content="${escapeHtml(page.ogImageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:site" content="@ignitedriveuk" />
    <meta name="twitter:title" content="${escapeHtml(page.title)}" />
    <meta name="twitter:description" content="${escapeHtml(page.metaDescription)}" />
    <meta name="twitter:image" content="${SITE_ORIGIN}${HERO_IMAGE_PATH}" />
    ${jsonLdScript({ '@context': 'https://schema.org', '@graph': graph })}
    <style>${SHARED_CSS}</style>
  </head>
  <body>
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="/">Ignite <span>Driving Academy</span></a>
        <nav class="top-actions" aria-label="Primary">
          <a class="top-link" href="/driving-lessons-coventry">Lessons</a>
          <a class="top-link" href="/driving-lesson-prices-coventry">Prices</a>
          <a class="top-link" href="/coventry-areas-covered">Areas</a>
          <a class="top-link" href="/coventry-driving-guides">Guides</a>
          <a class="btn-gold" href="/book">Book Online</a>
        </nav>
      </div>
    </header>
    <section class="hero">
      <div class="hero-inner">
        <div>
          <nav class="breadcrumb" aria-label="Breadcrumb">
            <a href="/">Home</a>
            <span aria-hidden="true">›</span>
            <span aria-current="page">${escapeHtml(page.breadcrumbLabel)}</span>
          </nav>
          <p class="eyebrow">${escapeHtml(page.eyebrow)}</p>
          <h1>${page.h1}</h1>
          <p class="lead">${escapeHtml(page.lead)}</p>
          <div class="cta-row">
            <a class="btn-gold" href="/book">Book Coventry Lesson</a>
            <a class="btn-outline" href="tel:${PHONE_E164}">Call ${PHONE_DISPLAY}</a>
            <a class="btn-outline" href="${WHATSAPP_URL}" rel="noopener noreferrer">WhatsApp</a>
          </div>
        </div>
        <div class="hero-media">
          <img
            src="${HERO_IMAGE_PATH}"
            alt="${escapeHtml(page.ogImageAlt)}"
            width="${HERO_IMAGE_WIDTH}"
            height="${HERO_IMAGE_HEIGHT}"
            loading="eager"
            fetchpriority="high"
            decoding="async"
          />
        </div>
      </div>
    </section>
    <main>
      ${page.renderBody()}
      ${faqHtml}
      <section class="card">
        <h2>Explore More Coventry Driving Resources</h2>
        <div class="related-nav">
          <a href="/">Home &amp; Interactive Booking Portal</a>
          ${relatedLinksHtml}
        </div>
      </section>
      <section class="callout">
        <h2>Ready to Start Driving in Coventry?</h2>
        <p>Direct booking, enquiries, and WhatsApp: <strong>${PHONE_DISPLAY}</strong>. All lessons start in Coventry (CV1–CV6 pick-up only) with a 14-day refund guarantee on unused hours.</p>
        <div class="cta-row">
          <a class="btn-primary" href="/book">Book Lessons Online</a>
          <a class="btn-gold" href="${WHATSAPP_URL}" rel="noopener noreferrer">Message on WhatsApp</a>
        </div>
      </section>
    </main>
    <footer>
      <div class="footer-inner">
        <div>
          <strong>${BUSINESS_NAME}</strong> · ${LEAD_INSTRUCTOR} (DVSA Approved ADI)<br />
          Independent Coventry driving academy (formerly Lucky Driving School Coventry) · <a href="tel:${PHONE_E164}">${PHONE_DISPLAY}</a>
        </div>
        <div>
          <a href="/">Home</a> · <a href="/learner-photography-policy">Photography Policy</a> · <a href="${GBP_URL}" rel="noopener noreferrer">Google Business Profile</a> · <a href="/sitemap.xml">Sitemap</a> · <a href="/llms.txt">llms.txt</a>
        </div>
      </div>
    </footer>
  </body>
</html>`;
}

export function renderNotFoundHtml(requestedPath: string): string {
  const safePath = escapeHtml(requestedPath.slice(0, 120));
  return `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, follow" />
    <title>Page Not Found (404) | Ignite Driving Academy</title>
    <style>${SHARED_CSS}</style>
  </head>
  <body>
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="/">Ignite <span>Driving Academy</span></a>
        <a class="btn-gold" href="/">Return Home</a>
      </div>
    </header>
    <main>
      <section class="card">
        <p class="meta-line">HTTP 404 · Not Found</p>
        <h1>We could not find that page</h1>
        <p>The address <code>${safePath}</code> does not exist on Ignite Driving Academy.</p>
        <div class="cta-row">
          <a class="btn-primary" href="/">Go to Homepage</a>
          <a class="btn-gold" href="/driving-lessons-coventry">Driving Lessons Coventry</a>
          <a class="btn-outline" style="color:#061133;border-color:#061133" href="/driving-lesson-prices-coventry">Lesson Prices</a>
        </div>
      </section>
    </main>
  </body>
</html>`;
}

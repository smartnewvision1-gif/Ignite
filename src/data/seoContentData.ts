export interface CoventryAreaGuide {
  slug: string;
  name: string;
  postcode: string;
  summary: string;
  keyRoads: string;
  testPrepNote: string;
  tip: string;
}

export interface DrivingGuideArticle {
  slug: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  category: string;
  readTime: string;
  publishedDate: string;
  summary: string;
  keywords: string[];
  sections: {
    heading: string;
    paragraphs?: string[];
    bullets?: string[];
  }[];
  relatedSectionHref: string;
  relatedSectionLabel: string;
}

export const COVENTRY_AREA_GUIDES: CoventryAreaGuide[] = [
  {
    slug: 'earlsdon',
    name: 'Earlsdon',
    postcode: 'CV5',
    summary:
      'Door-to-door Coventry driving lessons in Earlsdon for beginners, nervous learners, and test-ready drivers. Ideal for building meeting-traffic judgement and clutch control on busy residential streets before stepping up to main arterial roads.',
    keyRoads: 'Earlsdon Street, Beechwood Avenue, Kenilworth Road, Warwick Road & Coventry Ring Road (A4053)',
    testPrepNote:
      'Two-hour sessions recommended to link Earlsdon residential practice with A444 / Bayton Road Practical Test Centre routes.',
    tip: 'On narrow parked roads off Earlsdon Street, slow early, keep clearance generous, and decide your stopping point before approaching oncoming traffic.',
  },
  {
    slug: 'tile-hill',
    name: 'Tile Hill',
    postcode: 'CV4',
    summary:
      'Calm, structured driving lessons starting in Tile Hill with easy access to wide residential estates for first-time learners and dual-carriageway slip roads for progression towards independent driving.',
    keyRoads: 'Tile Hill Lane, Banner Lane, Torrington Avenue & A45 Fletchamstead Highway',
    testPrepNote:
      'Great CV4 starting point for Bayton Road (CV7 9EJ) routes as well as optional Warwick Wedgnock House test practice.',
    tip: 'Plan ahead on A45 approaches — check mirrors early before changing lanes and maintain steady national or signed speed limits when safe.',
  },
  {
    slug: 'canley',
    name: 'Canley',
    postcode: 'CV4',
    summary:
      'Popular with University of Warwick students and local Canley residents seeking flexible manual driving lessons, block-booking savings, and clear DVSA test preparation from a Coventry CV4 pick-up.',
    keyRoads: 'Charter Avenue, Sir Henry Parkes Road, Kirby Corner Road & A45 corridor',
    testPrepNote:
      'Direct links to Warwick University bus corridors, cycle lanes, and busy pedestrian crossings help learners sharpen hazard anticipation.',
    tip: 'Watch carefully for cyclists and buses near University of Warwick stops — give extra space and never rush past a stationary bus.',
  },
  {
    slug: 'cheylesmore',
    name: 'Cheylesmore',
    postcode: 'CV3',
    summary:
      'Driving lessons in Cheylesmore combining quiet residential loops for bay and parallel parking with multi-lane ring road junctions and London Road approaches.',
    keyRoads: 'Daventry Road, Quinton Park, London Road (A4114) & Stivichall / Tollbar approaches',
    testPrepNote:
      'Two-hour bookings let Cheylesmore learners practise high-speed roundabouts plus Exhall / Bayton Road mock test routes without rushing.',
    tip: 'On multi-lane roundabouts like Stivichall, commit to your lane early using road markings and stay inside your lane spiral around the junction.',
  },
  {
    slug: 'allesley',
    name: 'Allesley',
    postcode: 'CV5',
    summary:
      'Structured manual tuition across Allesley and Allesley Green, ideal for practising rural bends, hill starts, speed transitions, and confident merging along the A45.',
    keyRoads: 'Birmingham Road, Allesley Old Road, Brownshill Green Road & A45 dual carriageway',
    testPrepNote:
      'Smooth transition from calm Allesley Park roads to busier north-west Coventry routes heading towards Bayton Road DTC.',
    tip: 'When leaving 30 mph zones onto faster rural roads around Allesley, scan well ahead for bends, cyclists, and sudden speed-limit changes.',
  },
  {
    slug: 'coundon',
    name: 'Coundon',
    postcode: 'CV6 / CV1',
    summary:
      'Friendly beginner and refresher driving lessons in Coundon tailored for nervous drivers and learners preparing for their practical test at Coventry Bayton Road.',
    keyRoads: 'Holyhead Road (A4114), Moseley Avenue, Barker Butts Lane & Coundon Wedge Drive',
    testPrepNote:
      'Close to north Coventry main corridors and straight runs up to Longford Island and Exhall test routes.',
    tip: 'Stay alert near school zones and pedestrian crossings along Moseley Avenue and Barker Butts Lane — early deceleration keeps every drive smooth.',
  },
  {
    slug: 'binley',
    name: 'Binley',
    postcode: 'CV3',
    summary:
      'Door-to-door driving lessons in Binley covering both calm housing estates for steering and parking mastery and fast A46 / A428 multi-lane roundabouts.',
    keyRoads: 'Binley Road (A428), Clifford Bridge Road, Brinklow Road & A46 Coventry Eastern Bypass',
    testPrepNote:
      'Excellent base for practising progressive gear changes, roundabout lane discipline, and mock driving tests towards Bayton Road or Nuneaton.',
    tip: 'Check both centre and side mirrors well before exiting busy A428 roundabouts, and signal clearly without confusing drivers at adjacent exits.',
  },
  {
    slug: 'walsgrave',
    name: 'Walsgrave',
    postcode: 'CV2',
    summary:
      'Coventry CV2 driving lessons in Walsgrave near University Hospital Coventry and Warwickshire (UHCW), ideal for hospital staff, students, and local learners aiming for independent confidence.',
    keyRoads: 'Walsgrave Road, Clifford Bridge Road, Woodway Lane, Hinckley Road & A46 / M6 J2 approaches',
    testPrepNote:
      'Short hop across to Bedworth, Longford Island, and Bayton Road Industrial Estate (CV7 9EJ) for realistic test-day route familiarity.',
    tip: 'Near UHCW and retail junctions in Walsgrave, expect frequent buses, taxis, and emergency vehicles — keep mirrors active and leave generous following space.',
  },
];

export const DRIVING_GUIDE_ARTICLES: DrivingGuideArticle[] = [
  {
    slug: 'how-much-do-driving-lessons-cost-coventry',
    title: 'How much do driving lessons cost in Coventry?',
    seoTitle: 'Driving Lesson Prices Coventry | Cost Guide | Ignite',
    metaDescription:
      'Clear guide to driving lesson prices in Coventry: single lessons, 5–20 hr block deals, intensive courses, test-day car hire, and hidden costs to budget for.',
    category: 'Pricing & Planning',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'A transparent breakdown of what driving lessons cost in Coventry, how prepaid block bookings lower your hourly rate, and what extra DVSA fees to budget for.',
    keywords: ['affordable driving lessons Coventry', 'driving lessons Coventry', 'block bookings Coventry'],
    sections: [
      {
        heading: 'Typical lesson prices at Ignite Driving Academy (Coventry)',
        paragraphs: [
          'Understanding the true cost of learning to drive starts with transparent hourly rates and no surprise add-ons. At Ignite Driving Academy, all tuition starts in Coventry (CV1–CV6 pick-up only). All lessons, blocks, and intensive courses are paid in full upfront with £0 consumer card surcharge and no instalments or partial deposits.',
        ],
        bullets: [
          'Manual Driving Lessons: 1 hour £36 (£36/hr) | 2 hours £68 (£34/hr) | 5 hours £170 (£34/hr) | 10 hours £330 (£33/hr) | 20 hours £640 (£32/hr).',
          'Payment for Manual Lessons: Full payment upfront via Faster Payments / Bank Transfer (£0 fee, manual bank verification; Stripe card payments coming soon and disabled until connected). No instalments or partial deposits.',
          'Intensive Driving Courses (Manual · 1-to-1): 10 hours £500 | 20 hours £900 | 30 hours £1,300 | 40 hours £1,700. Practical test fee is not included.',
          'Test day car hire (strictly existing Ignite learners only): 2 hours £68.00 | 2.5 hours £85.00.',
        ],
      },
      {
        heading: 'Why 2-hour lessons often cost less overall',
        paragraphs: [
          'A 2-hour lesson costs slightly less per hour than booking single 1-hour slots, and you get far more uninterrupted driving time around Coventry roundabouts and Bayton Road test routes instead of spending half the session travelling to and from junctions.',
        ],
      },
      {
        heading: 'Official DVSA fees to budget separately',
        paragraphs: [
          'Driving school fees do not include UK government test fees paid directly to the DVSA on GOV.UK. Budget £34 for your UK provisional licence (online), £23 for your theory test, and £62 for a weekday practical driving test (£75 evenings, weekends, and bank holidays).',
        ],
      },
    ],
    relatedSectionHref: '#pricing',
    relatedSectionLabel: 'View full lesson prices & block deals',
  },
  {
    slug: 'how-to-choose-driving-instructor-coventry',
    title: 'How to choose the right driving instructor in Coventry',
    seoTitle: 'Choose a Driving Instructor in Coventry | Ignite',
    metaDescription:
      'Practical checklist for choosing a DVSA-approved driving instructor in Coventry: badges, coaching style, CV1–CV6 pickup, genuine reviews & refund terms.',
    category: 'Getting Started',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'From checking the green DVSA ADI badge to reading genuine local reviews and refund terms, here is how to pick an instructor who matches your pace.',
    keywords: ['driving instructor Coventry', 'best driving instructor Coventry', 'DVSA approved driving instructor Coventry'],
    sections: [
      {
        heading: 'Always verify DVSA approval',
        paragraphs: [
          'Every fully qualified driving instructor in Great Britain displays a green octagonal ADI (Approved Driving Instructor) badge in the windscreen. A pink badge indicates a trainee instructor (PDI). Working with a qualified DVSA-approved ADI means structured coaching, up-to-date highway knowledge, and regular DVSA standards checks.',
        ],
      },
      {
        heading: 'Look for client-centred coaching — not shouting',
        paragraphs: [
          'Ask how lessons are structured. Client-centred coaching focuses on helping you understand why a manoeuvre or decision works rather than simply barking instructions. Good instructors encourage questions, let you practise at a pace that builds genuine confidence, and track your progress across all 27 official DVSA Ready to Pass? skills.',
        ],
      },
      {
        heading: 'Compare total value, refund policy, and local coverage',
        paragraphs: [
          'Confirm pick-up coverage in your exact Coventry postcode (for example, CV1–CV6), check whether 2-hour lessons are supported, read genuine attributed Google reviews from recent Coventry learners, and review the cancellation and refund terms before paying for a large block.',
        ],
      },
    ],
    relatedSectionHref: '#reviews',
    relatedSectionLabel: 'Read verified Coventry Google reviews',
  },
  {
    slug: 'what-happens-during-first-driving-lesson',
    title: 'What happens during your first driving lesson?',
    seoTitle: 'First Driving Lesson Coventry | What to Expect | Ignite',
    metaDescription:
      'Nervous about your first lesson? Learn exactly what happens on day one: provisional licence & 20m eyesight check, cockpit drill, and calm quiet-road practice.',
    category: 'Beginners',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'Knowing the exact steps of your first driving lesson removes the anxiety. Nobody expects you to drive on busy roundabouts on day one.',
    keywords: ['beginner driving lessons Coventry', 'driving instructor for beginners Coventry', 'first driving lesson'],
    sections: [
      {
        heading: 'Step 1: Licence, eyesight, and safety check',
        paragraphs: [
          'Your instructor will pick you up from your agreed Coventry address (or start from the passenger seat if you are nervous), check your valid UK provisional driving licence, confirm safe flat footwear, and complete the legal DVSA eyesight check — reading a standard UK number plate from 20 metres (wearing glasses or contact lenses if needed).',
        ],
      },
      {
        heading: 'Step 2: Calm move to a quiet Coventry road',
        paragraphs: [
          'You will never be dropped straight into Coventry City Centre traffic. Your instructor drives to a quiet residential area nearby and walks you calmly through the cockpit drill (doors, seat, steering, mirrors, seatbelt) and basic controls — pedals, gears, indicators, and handbrake.',
        ],
      },
      {
        heading: 'Step 3: Moving off, stopping, and gentle steering',
        paragraphs: [
          'Once you feel comfortable, you will practise moving off safely, stopping under control, and turning smoothly. At the end of the lesson, you and your instructor agree on what went well and set simple goals for your next session.',
        ],
      },
    ],
    relatedSectionHref: '#pricing',
    relatedSectionLabel: 'Explore beginner lessons & taster sessions',
  },
  {
    slug: 'how-to-prepare-for-coventry-driving-test',
    title: 'How to prepare for your Coventry driving test',
    seoTitle: 'Coventry Driving Test Prep | Bayton Road Guide | Ignite',
    metaDescription:
      'Prepare effectively for your practical driving test at Coventry Bayton Road DTC (CV7 9EJ): roundabouts, mock tests, Show Me / Tell Me & test-day documents.',
    category: 'Test Preparation',
    readTime: '5 min read',
    publishedDate: '2026-12-28',
    summary:
      'Practical, step-by-step preparation for Coventry’s Bayton Road Industrial Estate test centre — from mock tests to local multi-lane roundabouts.',
    keywords: ['driving test preparation Coventry', 'Bayton Road test centre', 'Coventry driving test'],
    sections: [
      {
        heading: 'Master Coventry & Exhall local road challenges',
        paragraphs: [
          'The Coventry DVSA Practical Test Centre at Bayton Road Industrial Estate, Exhall (CV7 9EJ) tests everyday driving judgement across industrial estate exits, national speed-limit roads, dual carriageways, and busy roundabouts such as Longford Island and Bedworth double mini-roundabouts.',
        ],
      },
      {
        heading: 'Sit realistic mock driving tests under exam conditions',
        paragraphs: [
          'Ask your instructor for full 40-minute mock tests using the DVSA DL25 marking sheet criteria (maximum 15 driving faults and zero serious or dangerous faults). Practicing independent driving by Sat-Nav and road signs prepares you for the ~20-minute independent section on test day.',
        ],
      },
      {
        heading: 'Test-day essentials checklist',
        bullets: [
          'Signed UK photocard provisional driving licence (and glasses/contact lenses if required).',
          'Revise all 21 official Show Me / Tell Me vehicle safety questions.',
          'Book a pre-test warm-up (2 hrs or 2.5 hrs with Ignite for existing learners only) to settle nerves.',
          'Confirm instructor availability BEFORE booking or changing a DVSA test date.',
        ],
      },
    ],
    relatedSectionHref: '#roundabouts',
    relatedSectionLabel: 'Open Coventry roundabout aerial guide',
  },
  {
    slug: 'manual-versus-automatic-driving-lessons',
    title: 'Manual versus automatic driving lessons',
    seoTitle: 'Manual vs Automatic Driving Lessons Coventry | Ignite',
    metaDescription:
      'Honest comparison of manual and automatic driving lessons in Coventry: licence entitlements, learning curve, vehicle costs, and current availability.',
    category: 'Choosing Your Course',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'Deciding between manual and automatic? Compare licence freedom, clutch control, driving costs, and what is currently available to book at Ignite.',
    keywords: ['manual driving lessons Coventry', 'automatic driving lessons Coventry', 'manual vs automatic'],
    sections: [
      {
        heading: 'Licence entitlement: what you can drive after passing',
        paragraphs: [
          'Passing in a manual car gives you a full UK Category B licence to drive both manual and automatic cars. Passing in an automatic restricts your licence to automatic and electric vehicles unless you take another practical test in a manual car later.',
        ],
      },
      {
        heading: 'Which feels easier to learn?',
        paragraphs: [
          'Automatic removes clutch control and gear changes, allowing nervous learners to focus purely on road awareness, speed, and planning. Manual takes a little longer to coordinate at first, but once gears become automatic muscle memory, you gain lower-cost access to a far wider range of used cars and rental vehicles in the UK and abroad.',
        ],
      },
      {
        heading: 'Current booking availability in Coventry',
        paragraphs: [
          'Ignite Driving Academy currently focuses online bookings on manual dual-control driving lessons and intensive crash courses starting in Coventry (CV1–CV6). Automatic lessons are not always active for direct online booking — please call or WhatsApp 0786 66 77 66 7 to check future automatic availability.',
        ],
      },
    ],
    relatedSectionHref: '#enquiry',
    relatedSectionLabel: 'Check lesson availability with Ignite',
  },
  {
    slug: 'top-tips-for-nervous-learner-drivers',
    title: 'Top tips for nervous learner drivers',
    seoTitle: 'Driving Lessons for Nervous Drivers Coventry | Ignite',
    metaDescription:
      'Calm, practical tips for nervous learner drivers in Coventry — progressive route building, pausing safely, breathing resets, and supportive ADI coaching.',
    category: 'Confidence & Mindset',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'Feeling anxious behind the wheel is completely normal. These practical coaching habits help nervous learners build calm, lasting confidence.',
    keywords: ['driving lessons for nervous drivers Coventry', 'nervous learner driver tips', 'refresher lessons Coventry'],
    sections: [
      {
        heading: 'Progress at your pace — not someone else’s',
        paragraphs: [
          'Every learner builds confidence differently. A calm, client-centred driving instructor will break new skills into small, manageable steps — starting on quiet Coventry streets in areas like Allesley, Tile Hill, or Earlsdon before gradually introducing busier junctions when you feel ready.',
        ],
      },
      {
        heading: 'Use the pause-and-reset habit',
        paragraphs: [
          'If a stall or minor mistake rattles you, do not rush. Pull up safely when convenient, secure the handbrake, take two slow breaths, and review calmly with your instructor. Learning how to recover calmly from mistakes is one of the strongest skills a safe driver can hold.',
        ],
      },
      {
        heading: 'Stick to regular 2-hour sessions',
        paragraphs: [
          'Long gaps between lessons can make anxiety creep back. Regular weekly 2-hour lessons reinforce muscle memory quickly so each drive starts feeling familiar within minutes. Returning drivers who already hold a licence can also book calm driving refresher lessons in Coventry.',
        ],
      },
    ],
    relatedSectionHref: '#about',
    relatedSectionLabel: 'Meet your calm DVSA-approved instructor',
  },
  {
    slug: 'how-many-driving-lessons-do-beginners-need',
    title: 'How many driving lessons do beginners need?',
    seoTitle: 'How Many Driving Lessons Do Beginners Need? | Ignite',
    metaDescription:
      'DVSA averages explained honestly: how many hours most Coventry beginners need, what speeds up progress, and how to track your 27 Ready to Pass skills.',
    category: 'Beginners',
    readTime: '3 min read',
    publishedDate: '2026-12-28',
    summary:
      'There is no single magic number — every learner is different. Here is what UK DVSA guidance says and how structured tracking helps you save hours.',
    keywords: ['how many driving lessons', 'beginner driving lessons Coventry', 'intensive driving courses Coventry'],
    sections: [
      {
        heading: 'DVSA UK average learning hours',
        paragraphs: [
          'According to DVSA guidance, learners in the UK typically take around 45 hours of professional lessons with an approved instructor plus about 22 hours of private practice before passing. Some learners reach a consistently safe standard sooner; others prefer more time to feel fully confident.',
        ],
      },
      {
        heading: 'What helps you progress steadily?',
        bullets: [
          'Consistent weekly 2-hour lessons instead of sporadic 1-hour slots.',
          'Tracking all 27 official DVSA Ready to Pass? skills so weak areas are targeted early.',
          'Revising theory and hazard perception alongside practical driving lessons.',
          'Booking your practical test only when your instructor confirms you are consistently test-ready.',
        ],
      },
    ],
    relatedSectionHref: '#intensive',
    relatedSectionLabel: 'Compare weekly blocks & intensive courses',
  },
  {
    slug: 'common-driving-test-mistakes-how-to-avoid',
    title: 'Common driving test mistakes and how to avoid them',
    seoTitle: 'Common UK Driving Test Mistakes & Fixes | Ignite',
    metaDescription:
      'Avoid the most frequent DVSA practical driving test faults in Coventry: junctions, mirrors, road positioning, signals, and hesitation explained clearly.',
    category: 'Test Preparation',
    readTime: '5 min read',
    publishedDate: '2026-12-28',
    summary:
      'Understanding why learners lose marks on the UK practical test lets you fix habits weeks before test day instead of hoping for luck.',
    keywords: ['driving test mistakes', 'driving test preparation Coventry', 'DL25 faults'],
    sections: [
      {
        heading: '1. Observations at junctions and roundabouts',
        paragraphs: [
          'The number one reason for serious faults on UK driving tests is ineffective observation when emerging from junctions or entering roundabouts. Slow down early enough to look properly, lean forward slightly past obstructions, and check both directions plus blind spots before moving.',
        ],
      },
      {
        heading: '2. Missing mirrors when changing speed or direction',
        paragraphs: [
          'Always apply Mirror–Signal–Manoeuvre before changing lanes, overtaking parked cars, leaving roundabouts, or adjusting speed sharply. Examiners specifically watch whether you noticed traffic behind before acting.',
        ],
      },
      {
        heading: '3. Positioning, response to signs, and hesitation',
        paragraphs: [
          'Avoid drifting across lane markings on multi-lane roundabouts, scan far ahead for pedestrian crossings and changing speed limits, and look for safe, realistic gaps rather than waiting unnecessarily long at clear junctions. Remember: a single minor mistake does not fail your test — stay composed and focus purely on the road ahead.',
        ],
      },
    ],
    relatedSectionHref: '#examiner-sheet',
    relatedSectionLabel: 'Explore the Examiner DL25 Marking Sheet',
  },
  {
    slug: 'what-to-expect-from-dvsa-approved-instructor',
    title: 'What to expect from a DVSA-approved driving instructor',
    seoTitle: 'DVSA-Approved Driving Instructor Standards | Ignite',
    metaDescription:
      'Learn what makes a DVSA Approved Driving Instructor (ADI) different: green badge standards, dual-control safety, structured syllabus & honest feedback.',
    category: 'Trust & Standards',
    readTime: '4 min read',
    publishedDate: '2026-12-28',
    summary:
      'Choosing a DVSA-approved ADI gives you regulated training standards, a safe dual-control car, and honest feedback tailored to passing safely for life.',
    keywords: ['DVSA approved driving instructor Coventry', 'driving school Coventry', 'ADI standards'],
    sections: [
      {
        heading: 'Regulated standards & ongoing DVSA assessment',
        paragraphs: [
          'A green-badge DVSA Approved Driving Instructor (ADI) has passed three rigorous qualifying examinations and undergoes regular Standards Checks to confirm lesson planning, risk management, and teaching quality remain high.',
        ],
      },
      {
        heading: 'Professional dual-control vehicle & clear communication',
        paragraphs: [
          'You should expect a clean, roadworthy, insured dual-control tuition vehicle, punctual Coventry pick-up, calm risk management, clear written policies (such as our 14-day refund guarantee on unused lessons and 24-hour notice rules), and honest advice on when you are genuinely ready for your practical test.',
        ],
      },
      {
        heading: 'Skills for life — beyond passing the test',
        paragraphs: [
          'The best instructors never aim merely to scrape through a 40-minute route. They teach forward planning, hazard anticipation, eco-safe driving, and independent judgement so you feel confident driving solo across Coventry and the UK long after your L-plates come off.',
        ],
      },
    ],
    relatedSectionHref: '#practical-test-guide',
    relatedSectionLabel: 'Read how the ~40-minute practical test works',
  },
];

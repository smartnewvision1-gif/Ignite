import type { DvsaSkillLevel, Student } from '../types';

export type DvsaSkillCategory =
  | 'Basics & Controls'
  | 'Observations & Junctions'
  | 'Road Positioning & Speed'
  | 'Complex Roads & Hazards'
  | 'Manoeuvres & Independence';

export interface DvsaSkillLevelMeta {
  level: DvsaSkillLevel;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  activeBtnClass: string;
}

export interface DvsaSkillDefinition {
  id: string;
  number: number;
  title: string;
  category: DvsaSkillCategory;
  summary: string;
}

export interface DvsaSkillProgressSummary {
  totalPoints: number;
  maxPoints: number;
  percent: number;
  independentCount: number;
  practisingCount: number;
  introducedCount: number;
  notStartedCount: number;
}

export interface StudentBillingSummary {
  rate: number;
  expectedTotal: number;
  amountPaid: number;
  paidHours: number;
  unpaidCompletedHours: number;
  outstandingBalance: number;
  overpaidCredit: number;
  hasMismatch: boolean;
}

export const DVSA_SKILL_CATEGORIES: DvsaSkillCategory[] = [
  'Basics & Controls',
  'Observations & Junctions',
  'Road Positioning & Speed',
  'Complex Roads & Hazards',
  'Manoeuvres & Independence',
];

export const DVSA_SKILL_LEVELS: DvsaSkillLevelMeta[] = [
  {
    level: 0,
    label: 'Not started',
    shortLabel: '0',
    description: 'Topic not yet covered in lessons.',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    activeBtnClass: 'bg-slate-700 text-white border-slate-700',
  },
  {
    level: 1,
    label: 'Introduced',
    shortLabel: '1',
    description: 'Demonstrated and practised with full instructor guidance.',
    badgeClass: 'bg-amber-50 text-amber-900 border border-amber-200',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    level: 2,
    label: 'Helped',
    shortLabel: '2',
    description: 'Completing routine with regular verbal/dual prompts.',
    badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
    activeBtnClass: 'bg-amber-700 text-white border-amber-700',
  },
  {
    level: 3,
    label: 'Prompted',
    shortLabel: '3',
    description: 'Mostly independent with occasional reminders in busier traffic.',
    badgeClass: 'bg-[#EEF2FC] text-[#0F276F] border border-[#1B43B8]/30',
    activeBtnClass: 'bg-[#1B43B8] text-white border-[#1B43B8]',
  },
  {
    level: 4,
    label: 'Seldom prompted',
    shortLabel: '4',
    description: 'Safe and consistent with rare minor prompts — helps reduce recurring faults.',
    badgeClass: 'bg-[#DBEAFE] text-[#0A1B4D] border border-[#1B43B8]/40',
    activeBtnClass: 'bg-[#0F276F] text-white border-[#0F276F]',
  },
  {
    level: 5,
    label: 'Independent',
    shortLabel: '5',
    description: 'Test-ready: safe, smooth, and unprompted across varying road conditions.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
  },
];

export const DVSA_27_SKILLS: DvsaSkillDefinition[] = [
  {
    id: 'sk-1',
    number: 1,
    title: 'Cockpit checks & security',
    category: 'Basics & Controls',
    summary: 'Doors, seat, steering column, seatbelt, head restraint, and all interior/door mirrors.',
  },
  {
    id: 'sk-2',
    number: 2,
    title: 'Controls & instruments',
    category: 'Basics & Controls',
    summary: 'Clutch/accelerator/brake coordination, handbrake, gears, indicators, lights, and wipers.',
  },
  {
    id: 'sk-3',
    number: 3,
    title: 'Moving off & stopping safely',
    category: 'Basics & Controls',
    summary: 'POM routine, blind-spot checks, smooth clutch bite or auto creep, and legal kerb stops.',
  },
  {
    id: 'sk-4',
    number: 4,
    title: 'Safe road positioning',
    category: 'Basics & Controls',
    summary: 'Normal driving position, clearance past parked vehicles, cyclists, and lane discipline.',
  },
  {
    id: 'sk-5',
    number: 5,
    title: 'Use of mirrors (MSPSL)',
    category: 'Observations & Junctions',
    summary: 'Checking interior and relevant wing mirror in good time before signalling or changing speed.',
  },
  {
    id: 'sk-6',
    number: 6,
    title: 'Signals & clarity',
    category: 'Observations & Junctions',
    summary: 'Timed, accurate, and necessary indicator signals without misleading other road users.',
  },
  {
    id: 'sk-7',
    number: 7,
    title: 'Anticipation & planning',
    category: 'Observations & Junctions',
    summary: 'Scanning far ahead to read traffic lights, brake lights, pedestrians, and developing hazards early.',
  },
  {
    id: 'sk-8',
    number: 8,
    title: 'Speed management',
    category: 'Road Positioning & Speed',
    summary: 'Matching legal 20/30/40/50/70 mph limits safely to road width, visibility, and weather.',
  },
  {
    id: 'sk-9',
    number: 9,
    title: 'Other traffic & following distance',
    category: 'Road Positioning & Speed',
    summary: 'Maintaining the 2-second rule in dry conditions (4+ seconds in rain) and meeting traffic calmly.',
  },
  {
    id: 'sk-10',
    number: 10,
    title: 'T-junctions (emerging & turning)',
    category: 'Observations & Junctions',
    summary: 'Correct approach speed, peep-and-creep at closed junctions, and accurate turning lines.',
  },
  {
    id: 'sk-11',
    number: 11,
    title: 'Crossroads & box junctions',
    category: 'Observations & Junctions',
    summary: 'Priority judgement across yellow box markings and opposite turning vehicles.',
  },
  {
    id: 'sk-12',
    number: 12,
    title: 'Roundabouts & multi-lane islands',
    category: 'Complex Roads & Hazards',
    summary: 'Gap selection, spiral/lane discipline, and timely left exit signals (Longford, M6 J3, Ricoh).',
  },
  {
    id: 'sk-13',
    number: 13,
    title: 'Mini & double mini-roundabouts',
    category: 'Complex Roads & Hazards',
    summary: 'Early speed reduction, right priority observation, and clean passage around painted domes.',
  },
  {
    id: 'sk-14',
    number: 14,
    title: 'Pedestrian crossings',
    category: 'Complex Roads & Hazards',
    summary: 'Zebra, Pelican, Puffin, Toucan, and school crossing patrols — scanning pavements early.',
  },
  {
    id: 'sk-15',
    number: 15,
    title: 'One-way streets & bus lanes',
    category: 'Road Positioning & Speed',
    summary: 'Reading directional signs, lane time plates, and correct exit positioning from one-way systems.',
  },
  {
    id: 'sk-16',
    number: 16,
    title: 'Dual carriageways & fast slip roads',
    category: 'Complex Roads & Hazards',
    summary: 'Building safe merge speed on A444/A45/A46 slip roads, overtaking discipline, and early exit cues.',
  },
  {
    id: 'sk-17',
    number: 17,
    title: 'Hazard perception & vulnerable users',
    category: 'Complex Roads & Hazards',
    summary: 'Giving safe clearance to cyclists, motorcyclists, horses, buses, and delivery vans.',
  },
  {
    id: 'sk-18',
    number: 18,
    title: 'Progressive eco-safe driving',
    category: 'Road Positioning & Speed',
    summary: 'Making brisk safe progress without undue hesitation while planning smooth gear changes.',
  },
  {
    id: 'sk-19',
    number: 19,
    title: 'Weather & low-light driving',
    category: 'Road Positioning & Speed',
    summary: 'Adjusting stopping distances, dipped headlights, demisters, and puddle braking response.',
  },
  {
    id: 'sk-20',
    number: 20,
    title: 'Emergency stop procedure',
    category: 'Manoeuvres & Independence',
    summary: 'Prompt controlled stop without skidding, secured handbrake, and full 360° check before moving on.',
  },
  {
    id: 'sk-21',
    number: 21,
    title: 'Parallel parking at the roadside',
    category: 'Manoeuvres & Independence',
    summary: 'Controlled slow clutch speed, accurate S-line reference, and constant 360° observation.',
  },
  {
    id: 'sk-22',
    number: 22,
    title: 'Reverse bay parking (between lines)',
    category: 'Manoeuvres & Independence',
    summary: 'Selecting target bay safely, stopping cleanly for passing pedestrians or bay traffic.',
  },
  {
    id: 'sk-23',
    number: 23,
    title: 'Forward bay park & reverse out',
    category: 'Manoeuvres & Independence',
    summary: 'Checking clearances into a front bay and looking all round behind while reversing out straight.',
  },
  {
    id: 'sk-24',
    number: 24,
    title: 'Pull up on the right & reverse 2 car lengths',
    category: 'Manoeuvres & Independence',
    summary: 'Safe right-hand pull-up away from junctions, straight 2-car reverse, and blind-spot rejoin.',
  },
  {
    id: 'sk-25',
    number: 25,
    title: 'Independent driving (Sat-Nav)',
    category: 'Manoeuvres & Independence',
    summary: 'Following Sat-Nav route calmly for 20+ minutes while keeping primary focus on road signs.',
  },
  {
    id: 'sk-26',
    number: 26,
    title: 'Independent driving (Road signs)',
    category: 'Manoeuvres & Independence',
    summary: 'Reading directional signs early at complex Coventry and Warwick junctions.',
  },
  {
    id: 'sk-27',
    number: 27,
    title: 'Show Me, Tell Me & mock test readiness',
    category: 'Manoeuvres & Independence',
    summary: 'Confident vehicle safety answers, 20m eyesight compliance, and steady DL25 mock-test passes.',
  },
];

export function createSeedSkills(
  preset: 'almost_ready' | 'developing' | 'beginner'
): Record<string, DvsaSkillLevel> {
  const map: Record<string, DvsaSkillLevel> = {};
  DVSA_27_SKILLS.forEach((skill, idx) => {
    if (preset === 'almost_ready') {
      map[skill.id] = idx % 5 === 0 ? 4 : 5;
    } else if (preset === 'developing') {
      map[skill.id] = idx < 8 ? 4 : idx < 18 ? 3 : 2;
    } else {
      map[skill.id] = idx < 4 ? 3 : idx < 10 ? 2 : idx < 16 ? 1 : 0;
    }
  });
  return map;
}

export function calculateDvsaProgress(
  skillsMap?: Record<string, DvsaSkillLevel>
): DvsaSkillProgressSummary {
  const maxPoints = DVSA_27_SKILLS.length * 5;
  let totalPoints = 0;
  let independentCount = 0;
  let practisingCount = 0;
  let introducedCount = 0;
  let notStartedCount = 0;

  for (const skill of DVSA_27_SKILLS) {
    const lvl = skillsMap?.[skill.id] ?? 0;
    totalPoints += lvl;
    if (lvl === 5) independentCount += 1;
    else if (lvl >= 3) practisingCount += 1;
    else if (lvl >= 1) introducedCount += 1;
    else notStartedCount += 1;
  }

  const percent = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;

  return {
    totalPoints,
    maxPoints,
    percent,
    independentCount,
    practisingCount,
    introducedCount,
    notStartedCount,
  };
}

export function getStudentBilling(student: Student): StudentBillingSummary {
  const rate =
    typeof student.hourlyRate === 'number' && student.hourlyRate > 0 ? student.hourlyRate : 34;
  const expectedTotal = Number((student.hoursBooked * rate).toFixed(2));
  const amountPaid =
    typeof student.amountPaid === 'number' ? Number(student.amountPaid.toFixed(2)) : expectedTotal;
  const paidHours = Number((amountPaid / rate).toFixed(1));
  const unpaidCompletedHours = Number(Math.max(0, student.hoursCompleted - paidHours).toFixed(1));
  const outstandingBalance = Number(Math.max(0, expectedTotal - amountPaid).toFixed(2));

  return {
    rate,
    expectedTotal,
    amountPaid,
    paidHours,
    unpaidCompletedHours,
    outstandingBalance,
    overpaidCredit: Number(Math.max(0, amountPaid - expectedTotal).toFixed(2)),
    hasMismatch: outstandingBalance > 0 || unpaidCompletedHours > 0,
  };
}

import type { HazardClip, TheoryQuestion } from '../types';

export const THEORY_QUESTIONS: TheoryQuestion[] = [
  {
    id: 'tq-1',
    category: 'Alertness & Vision',
    prompt: 'What is the legal minimum eyesight requirement for taking your UK practical driving test?',
    options: [
      'Reading a standard UK vehicle number plate from 20 metres (66 feet) away',
      'Reading a motorway gantry sign from 15 metres',
      'Reading a street name plate from 30 metres in dusk light',
      'Completing a peripheral chart test inside the car',
    ],
    correctIndex: 0,
    explanation:
      'At the start of your practical test, your examiner asks you to read a clean UK number plate from 20 metres (or 20.5m for older-style plates).',
    highwayCodeRef: 'Highway Code Rule 92',
  },
  {
    id: 'tq-2',
    category: 'Road Signs',
    signKey: 'give-way',
    prompt: 'What does an inverted red-and-white triangular sign at a junction mean?',
    options: [
      'No motor vehicles past this point',
      'Give way to traffic on the major road ahead',
      'Priority over oncoming vehicles',
      'Pedestrianised zone ahead',
    ],
    correctIndex: 1,
    explanation:
      'An inverted triangle gives an instruction to Give Way to traffic on the main priority road (Highway Code Rule 172).',
    highwayCodeRef: 'Highway Code Rule 172',
  },
  {
    id: 'tq-3',
    category: 'Stopping Distances',
    prompt: 'In dry weather, what is the typical overall stopping distance when travelling at 30 mph?',
    options: [
      '12 metres (40 feet)',
      '23 metres (75 feet)',
      '36 metres (118 feet)',
      '53 metres (175 feet)',
    ],
    correctIndex: 1,
    explanation:
      'At 30 mph in dry conditions: 9m thinking distance + 14m braking distance = 23 metres (75 feet), roughly 6 car lengths.',
    highwayCodeRef: 'Highway Code Rule 126',
  },
  {
    id: 'tq-4',
    category: 'Weather & Safety',
    prompt: 'How should your following distance behind the vehicle ahead change in wet or rainy weather?',
    options: [
      'Keep the same 2-second gap as dry roads',
      'Reduce to 1 second so traffic flows faster',
      'At least double the dry 2-second rule to 4 seconds',
      'Turn on rear high-intensity fog lights whenever it drizzles',
    ],
    correctIndex: 2,
    explanation:
      'Wet tarmac reduces tyre grip — stopping distances at least double, so leave at least a 4-second gap.',
    highwayCodeRef: 'Highway Code Rules 126 & 227',
  },
  {
    id: 'tq-5',
    category: 'Vulnerable Road Users',
    prompt: 'When overtaking a cyclist at up to 30 mph, how much lateral clearance should you leave?',
    options: [
      'At least 0.5 metres',
      'At least 1.0 metre',
      'At least 1.5 metres',
      'Only move if oncoming lanes are three wide',
    ],
    correctIndex: 2,
    explanation:
      'The Highway Code requires leaving cyclists at least 1.5 metres of room at speeds up to 30 mph, and even more space at higher speeds.',
    highwayCodeRef: 'Highway Code Rule 163',
  },
  {
    id: 'tq-6',
    category: 'Road Signs',
    signKey: 'national-speed',
    prompt:
      'You see this white circular sign with a black diagonal stripe on a single carriageway road. What is the car speed limit?',
    options: ['50 mph', '60 mph', '70 mph', '40 mph'],
    correctIndex: 1,
    explanation:
      'The National Speed Limit for a car is 60 mph on single carriageways (unless local signs indicate otherwise) and 70 mph on dual carriageways with a central reservation.',
    highwayCodeRef: 'Highway Code Rule 124',
  },
  {
    id: 'tq-7',
    category: 'Road Signs',
    signKey: 'no-overtaking',
    prompt: 'What does a red circular sign showing a red car alongside a black car prohibit?',
    options: [
      'Dual carriageway ends',
      'Two-way traffic ahead',
      'No overtaking',
      'Clearway — no stopping',
    ],
    correctIndex: 2,
    explanation:
      'A red circle always gives an order: here, a red car and black car side by side strictly prohibits overtaking.',
    highwayCodeRef: 'Highway Code Rule 162',
  },
  {
    id: 'tq-8',
    category: 'Road Signs',
    signKey: 'mini-roundabout',
    prompt:
      'When approaching a blue circle showing three white arrows in a loop, how should you pass the painted central dome?',
    options: [
      'Drive straight across the white circle to save fuel',
      'Give way to traffic from the right and drive round the painted marking unless physically impossible',
      'Indicate right when leaving the first exit',
      'Flash headlights to claim priority',
    ],
    correctIndex: 1,
    explanation:
      'Treat a mini-roundabout just like a normal roundabout: give priority from the right and pass around the painted circle unless forced by road layout or large vehicle geometry.',
    highwayCodeRef: 'Highway Code Rule 188',
  },
  {
    id: 'tq-9',
    category: 'Safety & Alcohol',
    prompt:
      'What happens if you overtake in a slow queue and cross a solid white line along the centre of the road?',
    options: [
      'Legal if you use hazard warning lights',
      'Prohibited unless entering a side road or avoiding a stationary obstacle',
      'Permitted whenever visibility is over 50 yards',
      'Only restricted for lorries over 7.5 tonnes',
    ],
    correctIndex: 1,
    explanation:
      'You must not cross or straddle a solid white line nearest you except to turn into premises/side roads, avoid a stationary obstruction, or pass a cyclist/roadwork vehicle travelling 10 mph or less safely.',
    highwayCodeRef: 'Highway Code Rule 129',
  },
  {
    id: 'tq-10',
    category: 'Motorway & Breakdown',
    prompt:
      'You break down inside a live lane on a smart motorway with no hard shoulder. If safe to exit, what is the safest action?',
    options: [
      'Sit in the driver seat with seatbelt on until traffic stops',
      'Exit via the left passenger doors carefully, move behind the crash barrier safely, and call 999',
      'Walk along the live lane to place a warning triangle 45 metres behind',
      'Wait on the bonnet waving a hi-vis vest',
    ],
    correctIndex: 1,
    explanation:
      'Switch on hazard lights, leave the vehicle carefully from the side away from moving traffic if safe, move over/behind the barrier up the embankment, and dial 999 / National Highways.',
    highwayCodeRef: 'Highway Code Rule 275',
  },
  {
    id: 'tq-11',
    category: 'Road Signs',
    signKey: 'school-crossing',
    prompt: 'What does a red triangular warning sign showing two children walking mean?',
    options: [
      'Playground private entrance',
      'Pedestrianised shopping precinct',
      'Children going to or from school ahead',
      'Toucan cycle bridge',
    ],
    correctIndex: 2,
    explanation:
      'Triangular signs warn of hazards: slow down, watch parked cars carefully, and be ready to stop for children or a school crossing patrol.',
    highwayCodeRef: 'Highway Code Rule 208',
  },
  {
    id: 'tq-12',
    category: 'Vehicle Maintenance',
    prompt:
      'What is the UK legal minimum tyre tread depth across the central three-quarters of a passenger car tyre?',
    options: ['1.0 mm', '1.6 mm', '2.5 mm', '3.0 mm'],
    correctIndex: 1,
    explanation:
      '1.6 mm across the central 3/4 breadth around the entire circumference — failing tyres risk 3 penalty points and up to £2,500 fine per tyre.',
    highwayCodeRef: 'Highway Code Annex 3',
  },
  {
    id: 'tq-13',
    category: 'Junctions & Hierarchy',
    prompt:
      'Under the updated Highway Code Hierarchy of Road Users, who has priority when you turn into a side road where pedestrians are waiting to cross?',
    options: [
      'Turning motor vehicles clear the main road first',
      'You should give way to pedestrians waiting to cross or already crossing the side road',
      'Only give way if there is a zebra crossing painted',
      'Sound horn once so pedestrians wait on the kerb',
    ],
    correctIndex: 1,
    explanation:
      'Rule H2 states that drivers turning into or out of a junction should give way to pedestrians crossing or waiting to cross.',
    highwayCodeRef: 'Highway Code Rule H2',
  },
  {
    id: 'tq-14',
    category: 'Lighting & Fog',
    prompt: 'When must you switch OFF your rear high-intensity fog lights?',
    options: [
      'When daylight begins even in heavy mist',
      'As soon as visibility improves beyond 100 metres so you do not dazzle drivers behind',
      'Never in winter months',
      'Only when parked off-road',
    ],
    correctIndex: 1,
    explanation:
      'Fog lights must only be used when visibility drops seriously (generally below 100m), and turned off promptly when clearer so brake lights stay clearly visible.',
    highwayCodeRef: 'Highway Code Rules 226 & 236',
  },
];

export const HAZARD_CLIPS: HazardClip[] = [
  {
    id: 'residential-cyclist',
    title: 'Earlsdon Parked Streets & Emerging Cyclist',
    roadType: '30 mph Residential Coventry Street',
    speedMph: 26,
    durationSec: 16,
    windowStartSec: 6.5,
    windowEndSec: 11.5,
    hazardLabel: 'Parked car door opening / cyclist moving out around van ahead',
    examinerFeedback:
      'Spotting the van indicators & cyclist early lets you ease off the gas smoothly before meeting oncoming traffic.',
  },
  {
    id: 'school-bus',
    title: 'Foleshill Road School Bus & Crossing Pedestrian',
    roadType: '20–30 mph Urban Bus Corridor',
    speedMph: 24,
    durationSec: 16,
    windowStartSec: 7,
    windowEndSec: 12,
    hazardLabel: 'Stationary bus pulling indicator + pedestrian stepping toward zebra',
    examinerFeedback:
      'Buses pulling away and pedestrians shielded by high vehicles are top local Coventry test-route hazards.',
  },
  {
    id: 'wet-dual-carriageway',
    title: 'A444 Wet Dual Carriageway Slip-Road Merge',
    roadType: '50–70 mph A444 Exhall / Bayton Approach',
    speedMph: 48,
    durationSec: 16,
    windowStartSec: 6,
    windowEndSec: 11,
    hazardLabel: 'Heavy spray ahead and delivery truck drifting out across lanes',
    examinerFeedback:
      'Check mirrors early and hold a full 4-second wet-road safety cushion when vehicles spray and merge ahead.',
  },
];

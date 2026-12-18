export interface PracticalTestKeyFact {
  label: string;
  value: string;
  note: string;
}

export interface PracticalTestStage {
  id: string;
  stepNumber: string;
  title: string;
  durationLabel: string;
  summary: string;
  whatYouDo: string[];
  examinerWording: string;
  passTip: string;
}

export interface PracticalManoeuvre {
  id: string;
  number: number;
  title: string;
  frequencyNote: string;
  examinerWording: string;
  whatExaminerChecks: string[];
  keyTip: string;
}

export interface ExaminerWordingItem {
  id: string;
  situation: string;
  examinerSays: string;
  whatItMeans: string;
}

export interface ShowMeTellMeItem {
  id: string;
  code: string;
  type: 'Tell Me' | 'Show Me';
  category: string;
  question: string;
  answer: string;
  instructorTip: string;
}

export const PRACTICAL_TEST_KEY_FACTS: PracticalTestKeyFact[] = [
  {
    label: 'Total Drive Time',
    value: '~40 mins',
    note: 'Plus ~5–10 mins eyesight check, Tell Me check, and post-drive Form DL25 debrief.',
  },
  {
    label: 'Independent Driving',
    value: '~20 mins',
    note: '4 out of 5 tests use a Sat-Nav supplied by the examiner; 1 in 5 follows road signs.',
  },
  {
    label: 'Reversing Manoeuvres',
    value: '1 of 4 Picked',
    note: 'Parallel, Reverse Bay, Forward Bay, or Pull Up on the Right (never all 4 on one test).',
  },
  {
    label: 'Emergency Stop Rate',
    value: '1 in 3 Tests',
    note: 'Briefed calmly beforehand while parked — stop fast & controlled on raised hand + "STOP!".',
  },
  {
    label: 'DL25 Pass Threshold',
    value: '0–15 Minors',
    note: 'Zero Serious & zero Dangerous faults; repeated identical minor faults can upgrade to Serious.',
  },
];

export const PRACTICAL_TEST_STAGES: PracticalTestStage[] = [
  {
    id: 'stage-arrival',
    stepNumber: '01',
    title: 'Waiting Room, Licence Check & Insurance Declaration',
    durationLabel: '0–4 mins',
    summary:
      'Your examiner greets you in the Bayton Road waiting area, checks your signed UK photocard provisional licence, and asks you to sign the residence & insurance declaration on their iPad.',
    whatYouDo: [
      'Present your valid UK photocard provisional licence (plus glasses/contact lenses if worn).',
      'Sign the digital tablet declaration confirming the car is insured and you meet UK residency rules.',
      'Your instructor can accompany you to the start or sit in the back if you wish.',
    ],
    examinerWording:
      '“Good morning! May I check your driving licence please, and could you confirm your signature and read this declaration on the screen?”',
    passTip:
      'Arrive at Bayton Road 10–15 minutes early (warm-up drives with Ignite handle this calmly). Double-check your provisional licence is inside your wallet the night before.',
  },
  {
    id: 'stage-eyesight',
    stepNumber: '02',
    title: '20-Metre Eyesight Test & “Tell Me” Safety Question',
    durationLabel: '4–7 mins',
    summary:
      'Walking out to the car park, the examiner pauses 20 metres from a parked vehicle and asks you to read its number plate cleanly. Next, at the car, they ask one static “Tell Me” safety check.',
    whatYouDo: [
      'Read the requested number plate clearly while standing still (wear glasses/lenses if needed — failing the eyesight check ends the test immediately).',
      'Answer 1 pre-drive “Tell Me” question (from the official 14 below — usually explaining checks, rarely opening the bonnet on recent routines).',
      'Take your time adjusting your seat, steering column, and mirrors before starting the engine.',
    ],
    examinerWording:
      '“Would you read the registration number on that white car over there? Thank you. Now tell me how you would check that the brakes are working before starting a journey.”',
    passTip:
      'Wrong “Tell Me” answers only score 1 minor driving fault — stay calm even if you stumble slightly, adjust your seat fully, and breathe before setting off.',
  },
  {
    id: 'stage-general',
    stepNumber: '03',
    title: 'General Driving, Junctions, Speed & Stopped Pull-Ups',
    durationLabel: '7–22 mins',
    summary:
      'Following examiner turn directions around Exhall, Longford Island, Bedworth, Foleshill, or A444 approaches. You will also be asked to pull up cleanly at the left kerb a couple of times (including behind a parked vehicle or on a gentle hill).',
    whatYouDo: [
      'Drive safely on 20 mph streets, 30 mph residential avenues, 40–70 mph dual carriageways, and busy Coventry roundabouts.',
      'Pull up safely away from driveways, dropped kerbs, junctions, and bus stops using full blind-spot checks to move off.',
      'Execute clean hill starts and angled pull-outs behind parked traffic without interfering with oncoming drivers.',
    ],
    examinerWording:
      '“When it’s safe, please pull up on the left just before the next corner… Now drive on when you’re ready. At the end of the road turn right, and at the roundabout follow signs for Bedworth.”',
    passTip:
      'If you mishear or take a wrong turn safely (following traffic rules cleanly), you CANNOT fail for going the wrong way — never panic or swerve late across solid lanes!',
  },
  {
    id: 'stage-independent',
    stepNumber: '04',
    title: 'Independent Driving (~20 Minutes) + “Show Me” Switch',
    durationLabel: '18–38 mins',
    summary:
      'Around half your drive is unassisted: 80% of learners follow a dashboard TomTom Sat-Nav mounted by the examiner; 20% follow road signs. Somewhere along this stretch you’ll be asked 1 “Show Me” switch question on the move.',
    whatYouDo: [
      'Follow the Sat-Nav directions (or destination road signs) smoothly for ~20 minutes without turn-by-turn reminders.',
      'Continue prioritising real road signs and speed limits over Sat-Nav assumptions (e.g., temporary roadworks 20/30 limits).',
      'Answer 1 “Show Me” switch demonstration while moving safely (e.g., wash front screen, dip headlights, rear demister, or horn when stationary/clear).',
    ],
    examinerWording:
      '“For the next 20 minutes or so I’d like you to follow the directions from the Sat-Nav… When it is safe to do so, can you show me how you would wash and clean the front windscreen?”',
    passTip:
      'Practice finding every wiper, washer, demister, and window button in your Ignite car before test morning so you never wander off-line looking down.',
  },
  {
    id: 'stage-manoeuvre',
    stepNumber: '05',
    title: '1 Reversing Manoeuvre (+ Optional 1-in-3 Emergency Stop)',
    durationLabel: '25–36 mins',
    summary:
      'The examiner tests ONE of the 4 official manoeuvres cleanly (either in Bayton Road test car park or on a quiet residential street), plus an Emergency Stop on roughly 1 in every 3 tests.',
    whatYouDo: [
      'Demonstrate unhurried, slow clutch/footbrake control and continuous 360-degree observation (checking over both shoulders cleanly).',
      'Pause calmly whenever a pedestrian, cyclist, or passing vehicle enters your danger zone — examiners love patience during parking.',
      'If selected for the Emergency Stop, brake decisively in a straight line when the hand rises and “STOP!” is called, then do full left+right blind-spot checks before moving on.',
    ],
    examinerWording:
      '“I’d like you to pull up on the right-hand side of the road opposite this lamp post, reverse back about two car lengths keeping reasonably close to the kerb, and then move off when you’re ready.”',
    passTip:
      'It is completely normal to shunt forward cleanly once to straighten up a bay park — taking a corrective shunt safely scores zero or at most 1 minor fault instead of hitting a line or kerb!',
  },
  {
    id: 'stage-debrief',
    stepNumber: '06',
    title: 'Return to Bayton Road DTC, Result & Form DL25 Feedback',
    durationLabel: '38–45 mins',
    summary:
      'Pulling back into Bayton Road Industrial Estate, you switch off the engine and hear immediately whether you have passed or need another attempt, with a concise review of any marked Form DL25 faults.',
    whatYouDo: [
      'Apply handbrake, engage neutral/park, turn engine off, and invite your Ignite instructor over if you’d like them to hear the feedback.',
      'Receive immediate pass/fail result plus emailed PDF copy of Form DL25.',
      'If successful, hand over your provisional photocard (if no change needed) so your new pink UK full licence arrives automatically by post — and drive away insured to wait or celebrate!',
    ],
    examinerWording:
      '“Please switch off the engine now. I am pleased to tell you that you have passed your practical driving test today — here are a couple of points to keep mindful of…”',
    passTip:
      'Stay mentally switched on all the way until the handbrake is applied inside Bayton Road bay — don’t drop mirror checks inside the final car-park gateway!',
  },
];

export const PRACTICAL_MANOEUVRES: PracticalManoeuvre[] = [
  {
    id: 'parallel-park',
    number: 1,
    title: 'Parallel Park at the Side of the Road',
    frequencyNote: 'Asked on quiet residential streets',
    examinerWording:
      '“Would you pull up on the left well before that parked car… Now drive alongside the car ahead and reverse park into a space of around two car lengths behind it, finishing close and parallel to the kerb.”',
    whatExaminerChecks: [
      'Positioning smoothly ~0.5–1m alongside the target parked car without clipping wing mirrors.',
      '360° check over left & right blind spots before turning the wheel or swinging front nose out.',
      'Ending tidy within ~30cm of the kerb without mounting the pavement.',
    ],
    keyTip:
      'Use full lock gently at walking pace. If your front nose swings near oncoming traffic or a passerby walks close, stop dead until clear.',
  },
  {
    id: 'reverse-bay',
    number: 2,
    title: 'Reverse into a Parking Bay (and Drive Out)',
    frequencyNote: 'Bayton Road car park or supermarket bay',
    examinerWording:
      '“Please drive forward into the car park, choose a convenient bay on either side, and reverse neatly between the white lines.”',
    whatExaminerChecks: [
      'Controlled slow creep with continuous blind-spot sweeps left, right, and rear window.',
      'Stopping cleanly if another test car enters the car-park aisle.',
      'Finishing fully within both side boundary lines with straight wheels.',
    ],
    keyTip:
      'Pulling forward slightly to straighten your alignment only loses at most 1 minor if kept under control — never scrape or sit astride a white bay line.',
  },
  {
    id: 'forward-bay',
    number: 3,
    title: 'Drive Forward into a Bay & Reverse Out',
    frequencyNote: 'Most common bay check at Exhall DTC',
    examinerWording:
      '“I’d like you to drive forward into a convenient parking bay between the white lines, and once parked, reverse cleanly out to either the left or right.”',
    whatExaminerChecks: [
      'Clean swing into the bay without clipping neighbouring cars or kerb stops.',
      'Checking rear window, both wing mirrors, and BOTH rear-quarter blind spots while reversing out.',
      'Clear left/right indicator signalling when turning tail out toward an exit path.',
    ],
    keyTip:
      'Open your steering angle wide early before entering the bay so you don’t end crooked; pause and check both side aisles thoroughly while reversing back.',
  },
  {
    id: 'pull-up-right',
    number: 4,
    title: 'Pull Up on the Right, Reverse 2 Car Lengths & Rejoin',
    frequencyNote: 'Common road-side Exhall / Bedworth ask',
    examinerWording:
      '“Pull up on the right-hand side of the road when it’s safe, reverse straight back around two car lengths keeping close to the kerb, then drive on when ready.”',
    whatExaminerChecks: [
      'Checking oncoming traffic gaps cleanly before crossing onto the right kerb away from junctions/driveways.',
      'Steady straight reverse using left/interior mirrors and glancing back without letting nose swing into oncoming lane.',
      'Right-shoulder blind spot check and clear mirror-signal routine before pulling back left into traffic.',
    ],
    keyTip:
      'Remember you are parked facing oncoming traffic — wait patiently until oncoming cars and behind traffic are clear before rejoining left!',
  },
];

export const EXAMINER_WORDINGS: ExaminerWordingItem[] = [
  {
    id: 'ew-wrong-way',
    situation: 'Going the “Wrong Way”',
    examinerSays:
      '“Don’t worry if you miss a turning — carry on safely and the Sat-Nav (or I) will put us back on track.”',
    whatItMeans:
      'Taking a wrong turn while staying legal scores ZERO faults. Making a sudden unsafe lane switch trying to correct it can cause a Serious fail.',
  },
  {
    id: 'ew-pull-up-behind',
    situation: 'Pulling Up Behind Parked Cars',
    examinerSays:
      '“When it’s safe, please pull up on the left shortly behind that parked blue car… Thank you, now drive on when you are ready.”',
    whatItMeans:
      'Leave enough room behind the parked car so you can still see its rear tyres hitting the tarmac, then use mirrors + right blind-spot before moving out.',
  },
  {
    id: 'ew-hill-start',
    situation: 'Designated Hill Start',
    examinerSays:
      '“Pull up on the left just past this lamp post on the slope… Now continue on up the hill whenever it is safe.”',
    whatItMeans:
      'Examiner is assessing clutch biting control / auto hill-hold and checking blind spots smoothly without rolling backward.',
  },
  {
    id: 'ew-e-stop',
    situation: 'Controlled Emergency Stop Briefing',
    examinerSays:
      '“Shortly I shall ask you to carry out an emergency stop. When I give this signal [raises hand] and say ‘Stop’, stop as quickly and safely as possible.”',
    whatItMeans:
      'Do NOT tense up or crawl at 15 mph waiting — drive normally, brake hard immediately when prompted, then check all 360° angles before restarting.',
  },
  {
    id: 'ew-satnav',
    situation: 'Independent Driving Switch-Over',
    examinerSays:
      '“For the next twenty minutes or so I want you to drive independently following the directions on the Sat-Nav screen — if you aren’t sure, ask me.”',
    whatItMeans:
      'Focus 90% on road signs, markings, and hazards; glance cleanly at the Sat-Nav only when safe. If roadworks block the Sat-Nav route, follow diversions legally.',
  },
  {
    id: 'ew-show-me',
    situation: '“Show Me” Question While Moving',
    examinerSays:
      '“When it is safe to do so, can you show me how you would demist the front windscreen?”',
    whatItMeans:
      'You do NOT have to answer in the next 2 seconds on a tricky roundabout — wait until a straight calm road stretch, glance quickly, operate the dial, and keep eyes back up.',
  },
];

export const SHOW_ME_TELL_ME_QUESTIONS: ShowMeTellMeItem[] = [
  {
    id: 'tm-1',
    code: 'TM01',
    type: 'Tell Me',
    category: 'Brakes & Safety',
    question: 'Tell me how you’d check that the brakes are working before starting a journey.',
    answer:
      'Brakes should not feel spongy or slack. Brakes should be tested as you set off. Vehicle should not pull to one side.',
    instructorTip: 'Three clean sentences cover all examiner points concisely.',
  },
  {
    id: 'tm-2',
    code: 'TM02',
    type: 'Tell Me',
    category: 'Tyres',
    question:
      'Tell me where you’d find the information for the recommended tyre pressures for this car and how tyre pressures should be checked.',
    answer:
      'Manufacturer’s guide (handbook, driver door pillar sticker, or fuel flap). Use a reliable pressure gauge, check and adjust pressures when tyres are cold, don’t forget the spare tyre/repair kit, and remember to refit valve caps.',
    instructorTip: 'Crucial keyword: check pressures when tyres are COLD.',
  },
  {
    id: 'tm-3',
    code: 'TM03',
    type: 'Tell Me',
    category: 'Seating & Ergonomics',
    question:
      'Tell me how you make sure your head restraint is correctly adjusted so it provides the best protection in the event of a crash.',
    answer:
      'The head restraint should be adjusted so the rigid part of the head restraint is at least as high as the eye or top of the ears, and as close to the back of the head as is comfortable. (Some restraints might not be adjustable.)',
    instructorTip: 'Point roughly level with your eyes / top of ears as you explain.',
  },
  {
    id: 'tm-4',
    code: 'TM04',
    type: 'Tell Me',
    category: 'Tyres',
    question:
      'Tell me how you’d check the tyres to ensure that they have sufficient tread depth and that their general condition is safe to use on the road.',
    answer:
      'No cuts and bulges on the sidewalls. 1.6mm of tread depth across the central three-quarters of the breadth of the tyre, and around the entire outer circumference of the tyre.',
    instructorTip: 'Mention BOTH 1.6mm tread depth AND zero cuts/bulges.',
  },
  {
    id: 'tm-5',
    code: 'TM05',
    type: 'Tell Me',
    category: 'Lights & Visibility',
    question:
      'Tell me how you’d check that the headlights and tail lights are working. You don’t need to exit the vehicle.',
    answer:
      'Explain you’d operate the switch (turn on ignition if necessary), then walk round the vehicle (or check reflections in windows/garage doors) to confirm headlights and tail lights work. As this is a Tell Me question, no need to physically exit.',
    instructorTip: 'Don’t forget turning ignition/light switch on first!',
  },
  {
    id: 'tm-6',
    code: 'TM06',
    type: 'Tell Me',
    category: 'Dashboard Warnings',
    question: 'Tell me how you’d know if there was a problem with your anti-lock braking system (ABS).',
    answer:
      'A warning light should illuminate on the dashboard instrument panel if there is a fault with the anti-lock braking system (it stays lit instead of going out after engine start).',
    instructorTip: 'Simple & direct: ABS warning light stays illuminated on the dashboard.',
  },
  {
    id: 'tm-7',
    code: 'TM07',
    type: 'Tell Me',
    category: 'Lights & Visibility',
    question:
      'Tell me how you’d check the direction indicators are working. You don’t need to exit the vehicle.',
    answer:
      'Explain you’d apply the indicators or switch on the hazard warning lights (ignition may be required) and walk round the vehicle checking all indicator bulbs flash properly.',
    instructorTip: 'Mention hazard switch + walking around — easiest way to check all four corners.',
  },
  {
    id: 'tm-8',
    code: 'TM08',
    type: 'Tell Me',
    category: 'Brakes & Safety',
    question: 'Tell me how you’d check the brake lights are working on this car.',
    answer:
      'Operate the brake pedal (turning ignition on if needed) and make use of reflections in windows or doors behind, or ask someone (like the examiner/instructor) to check behind the car.',
    instructorTip: 'Notice you can ask someone to look OR use shop/window reflections.',
  },
  {
    id: 'tm-9',
    code: 'TM09',
    type: 'Tell Me',
    category: 'Steering',
    question:
      'Tell me how you’d check the power-assisted steering is working before starting a journey.',
    answer:
      'If the steering becomes heavy, the system may not be working properly. Before starting a journey, two simple checks can be made: gentle pressure on the steering wheel maintained while the engine is started should result in a slight but noticeable movement as the system begins to operate; alternatively, turning the steering wheel just after moving off will give an immediate indication that the power assistance is functioning.',
    instructorTip: 'Explain gentle pressure as engine starts -> wheel moves slightly lighter.',
  },
  {
    id: 'tm-10',
    code: 'TM10',
    type: 'Tell Me',
    category: 'Lights & Visibility',
    question:
      'Tell me how you’d switch on the rear fog light(s) and explain when you’d use it/them. You don’t need to exit the vehicle.',
    answer:
      'Operate the fog light switch (after turning dipped headlights on and switching ignition on if needed), check the amber warning light illuminates on the dashboard, and explain you ONLY use fog lights when visibility is seriously reduced (generally below 100 metres), switching them off as soon as visibility improves.',
    instructorTip: 'Always state the 100-metre visibility rule AND switching off afterwards!',
  },
  {
    id: 'tm-11',
    code: 'TM11',
    type: 'Tell Me',
    category: 'Lights & Visibility',
    question:
      'Tell me how you switch your headlight from dipped to main beam and explain how you’d know the main beam is on.',
    answer:
      'With dipped headlights switched on, pull or push the indicator/light stalk to select main beam. A blue warning light on the dashboard instrument panel confirms main beam is illuminated.',
    instructorTip: 'Know which stalk direction flashes vs latches main beam in your Ignite car.',
  },
  {
    id: 'tm-12',
    code: 'TM12',
    type: 'Tell Me',
    category: 'Under the Bonnet',
    question: 'Open the bonnet and tell me how you’d check that the engine has sufficient oil.',
    answer:
      'Identify the dipstick (usually yellow loop/handle), explain you remove it, wipe it clean, reinsert it fully, pull it out again, and check the oil mark sits safely between the minimum and maximum markers (when cold/level ground).',
    instructorTip: 'Remember to mention wiping the dipstick clean before checking!',
  },
  {
    id: 'tm-13',
    code: 'TM13',
    type: 'Tell Me',
    category: 'Under the Bonnet',
    question: 'Open the bonnet and tell me how you’d check that the engine has sufficient engine coolant.',
    answer:
      'Identify the translucent coolant expansion reservoir tank and check the fluid level against the Min and Max markings on the side (top up with coolant/antifreeze mix ONLY when the engine is cool).',
    instructorTip: 'Warn never to unscrew the pressure cap while the engine is hot.',
  },
  {
    id: 'tm-14',
    code: 'TM14',
    type: 'Tell Me',
    category: 'Under the Bonnet',
    question:
      'Open the bonnet and tell me how you’d check that you have a safe level of hydraulic brake fluid.',
    answer:
      'Identify the sealed brake fluid reservoir (typically labelled with brake symbol near bulkhead) and confirm the fluid level sits cleanly between the High/Max and Low/Min markings.',
    instructorTip: 'Point directly to the reservoir cap without unscrewing it.',
  },
  {
    id: 'sm-1',
    code: 'SM01',
    type: 'Show Me',
    category: 'Windscreen Washers',
    question: 'When it’s safe to do so, can you show me how you wash and clean the rear windscreen?',
    answer:
      'On the right wiper stalk, rotate or push to activate the rear screen wash & wipe function briefly, keeping your eyes ahead on the road.',
    instructorTip: 'Wait until you’re moving straight down an unobstructed road first.',
  },
  {
    id: 'sm-2',
    code: 'SM02',
    type: 'Show Me',
    category: 'Windscreen Washers',
    question: 'When it’s safe to do so, can you show me how you wash and clean the front windscreen?',
    answer:
      'Pull the right-hand windscreen wiper stalk firmly toward you for 1–2 seconds so washer fluid sprays and wipers sweep cleanly across the front screen.',
    instructorTip: 'Keep firm hands on the wheel — practise without glancing away from traffic.',
  },
  {
    id: 'sm-3',
    code: 'SM03',
    type: 'Show Me',
    category: 'Headlights',
    question: 'When it’s safe to do so, can you show me how you’d switch on your dipped headlights?',
    answer:
      'Turn the main rotary light dial (or left stalk collar depending on car model) directly to the dipped headlight symbol (green dipped beam indicator illuminates) and verify dashboard light.',
    instructorTip: 'Most modern dual-control cars auto-light; manually turn past Auto onto the dipped beam icon.',
  },
  {
    id: 'sm-4',
    code: 'SM04',
    type: 'Show Me',
    category: 'Demisters',
    question: 'When it’s safe to do so, can you show me how you’d set the rear demister?',
    answer:
      'Press the rectangular rear demister switch on the climate control console (amber indicator light activates) while keeping primary focus ahead.',
    instructorTip: 'Rectangular shape = Rear demister; curved fan shape = Front.',
  },
  {
    id: 'sm-5',
    code: 'SM05',
    type: 'Show Me',
    category: 'Warning Controls',
    question: 'When it’s safe to do so, can you show me how you’d operate the horn?',
    answer:
      'Wait for a quiet clear stretch with NO pedestrians/cyclists near the kerb who might think you’re warning them, then press the centre steering wheel horn pad cleanly once.',
    instructorTip: 'Examiner wants a short clean tap when safe — never sound it aggressively near another car.',
  },
  {
    id: 'sm-6',
    code: 'SM06',
    type: 'Show Me',
    category: 'Demisters',
    question: 'When it’s safe to do so, can you show me how you’d demist the front windscreen?',
    answer:
      'Press the curved fan-shaped Front Demister / Max-Defrost button on the climate panel (or switch airflow dial directly to the windscreen icon with warm fan & A/C on).',
    instructorTip: 'Curved windscreen symbol sends full heat & air directly onto the glass.',
  },
  {
    id: 'sm-7',
    code: 'SM07',
    type: 'Show Me',
    category: 'Windows & Ventilation',
    question: 'When it’s safe to do so, can you show me how you’d open and close the side window?',
    answer:
      'Press the driver’s door window switch gently downward to crack/open the driver window cleanly, then pull it back up to close it safely.',
    instructorTip:
      'Check your car’s switch position ahead of the test so one quick finger press lowers & raises it without looking down.',
  },
];

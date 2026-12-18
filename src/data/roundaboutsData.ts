import { ACADEMY_ASSETS } from '../lib/assets';

export type RoundaboutArea = 'All' | 'Bedworth' | 'Exhall' | 'Coventry' | 'Nuneaton';

export interface RoundaboutGuideItem {
  id: string;
  name: string;
  area: Exclude<RoundaboutArea, 'All'>;
  postcode: string;
  location: string;
  difficulty: 'High' | 'Medium-High' | 'Medium';
  satelliteImage?: string;
  mapQuery: string;
  searchQuery?: string;
  lat: number;
  lng: number;
  defaultZoom: number;
  summary: string;
  laneTips: string[];
  examinerWatchouts: string[];
}

export const BAYTON_ROAD_TEST_CENTRE = {
  name: 'Coventry DVSA Practical Test Centre',
  address: 'Bayton Road Industrial Estate, Exhall, Coventry CV7 9EJ',
  postcode: 'CV7 9EJ',
  photo: ACADEMY_ASSETS.baytonRoadTestCentre,
  mapQuery: 'Coventry DVSA Practical Test Centre Bayton Road Industrial Estate Exhall CV7 9EJ',
  directionsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=Bayton+Road+Industrial+Estate,+Exhall,+Coventry+CV7+9EJ',
  mapsSearchUrl:
    'https://www.google.com/maps/search/?api=1&query=Bayton+Road+Industrial+Estate+Exhall+CV7+9EJ',
  embedUrl:
    'https://www.google.com/maps?q=Coventry+Practical+Test+Centre+Bayton+Road+Exhall+CV7+9EJ&t=&z=16&ie=UTF8&iwloc=&output=embed',
};

export function getGoogleMapsSearchUrl(mapQuery: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
}

export function getSatelliteEmbedUrl(mapQuery: string, zoom = 18): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=k&z=${zoom}&ie=UTF8&iwloc=&output=embed`;
}

export function getOpenStreetMapEmbedUrl(lat: number, lng: number, span = 0.0038): string {
  const minLng = (lng - span).toFixed(5);
  const minLat = (lat - span * 0.65).toFixed(5);
  const maxLng = (lng + span).toFixed(5);
  const maxLat = (lat + span * 0.65).toFixed(5);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${lat}%2C${lng}`;
}

export const COVENTRY_ROUNDABOUTS: RoundaboutGuideItem[] = [
  {
    id: 'bedworth-double-mini',
    name: 'Bedworth Double Mini-Roundabout (Coventry Road / Mill Street)',
    area: 'Bedworth',
    postcode: 'CV12 8NG',
    location: 'Bedworth Town Centre approach from Bayton Road Test Centre',
    difficulty: 'High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.bedworthDoubleMini,
    mapQuery: '52.4765,-1.4716',
    searchQuery: 'Coventry Road Mill Street Double Mini Roundabout Bedworth CV12 8NG',
    lat: 52.4765,
    lng: -1.4716,
    defaultZoom: 19,
    summary:
      'Frequent practical test hazard just minutes from Bayton Road. Two closely linked mini-roundabouts require early 1st/2nd gear readiness and separate MSPSL checks for each dome.',
    laneTips: [
      'Drop down to 2nd or 1st gear early so you can read both domes separately without rushing.',
      'Treat the two mini-roundabouts as two individual priority junctions — always check right on BOTH.',
      'Never cut straight over the painted white dome centre unless genuinely forced by road width.',
    ],
    examinerWatchouts: [
      'Failing to stop or check right before entering the second mini-roundabout.',
      'Forgetting left indicator on exit when pedestrians are waiting near Mill Street crossing.',
    ],
  },
  {
    id: 'longford-island',
    name: 'Longford Island (Bedworth Road / Hurst Road / Lady Lane)',
    area: 'Exhall',
    postcode: 'CV6 6BP',
    location: 'Between Longford, Exhall and Coventry Bayton Road test centre',
    difficulty: 'High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.longfordIsland,
    mapQuery: '52.4561,-1.4878',
    searchQuery: 'Longford Island Bedworth Road Coventry CV6 6BP',
    lat: 52.4561,
    lng: -1.4878,
    defaultZoom: 18,
    summary:
      'Busy multi-exit junction connecting Longford, Alderman’s Green, and Exhall. Heavy commuter & bus flow demands crisp mirror checks before drifting left to exit.',
    laneTips: [
      'Read faded lane arrows early and hold your chosen lane steadily around the painted apron.',
      'Watch right aggressively — vehicles approaching off the dual-carriageway approach arrive briskly.',
      'Check interior and left mirror cleanly before switching into your exit path.',
    ],
    examinerWatchouts: [
      'Cutting from inner lane straight across Exit 1 traffic without a left mirror check.',
      'Missing pedestrian crossings situated immediately past the exits.',
    ],
  },
  {
    id: 'm6-j3-exhall',
    name: 'M6 Junction 3 / A444 Exhall Roundabout',
    area: 'Exhall',
    postcode: 'CV7 9EH',
    location: 'A444 / Bedworth Bypass / Exhall Industrial approach',
    difficulty: 'High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.m6Exhall,
    mapQuery: '52.4673,-1.4828',
    searchQuery: 'M6 Junction 3 A444 Exhall Coventry CV7 9EH',
    lat: 52.4673,
    lng: -1.4828,
    defaultZoom: 17,
    summary:
      'High-speed spiral traffic-light roundabout minutes from Bayton Road DTC. Note: learners are not taken on the M6 itself, but test routes routinely cross J3 along the A444/B4113.',
    laneTips: [
      'Identify the A444 Coventry vs Bedworth vs Exhall lanes 150 yards back before the solid white lines.',
      'Never follow sat-nav blindly onto the M6 slip road — confirm overhead green/white direction boards.',
      'Follow the spiral lane markings smoothly around to the right lane rather than cutting straight.',
    ],
    examinerWatchouts: [
      'Straying into an M6-only filter lane by ignoring overhead gantries.',
      'Stopping past advanced stop lines or rolling forward during red light phases.',
    ],
  },
  {
    id: 'three-spires',
    name: 'Three Spires / A444 Blue Ribbon Island (Foleshill Road)',
    area: 'Coventry',
    postcode: 'CV6 5NX',
    location: 'Coventry Arena / A444 / Foleshill Road',
    difficulty: 'Medium-High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.threeSpires,
    mapQuery: '52.4446,-1.4959',
    searchQuery: 'Blue Ribbon Roundabout A444 Foleshill Road Coventry CV6 5NX',
    lat: 52.4446,
    lng: -1.4959,
    defaultZoom: 18,
    summary:
      'Major Coventry multi-lane junction featuring bus lanes, high-speed A444 exits, and close pedestrian crossings toward Longford & Foleshill.',
    laneTips: [
      'Stay out of active bus lanes on approach — read blue/white time plates cleanly.',
      'Maintain clean gap discipline as lanes flare from two lanes into three on the island.',
      'Check left mirror and shoulder before committing to left-curve exits.',
    ],
    examinerWatchouts: [
      'Undue hesitation on green lights or misreading the dashed white guide lines.',
      'Entering a bus lane prematurely to take a left turn too early.',
    ],
  },
  {
    id: 'ricoh-roundabout',
    name: 'Coventry Building Society Arena (Ricoh) / Jimmy Hill Way Roundabout',
    area: 'Coventry',
    postcode: 'CV6 6GE',
    location: 'Phoenix Way / A444 / Rowleys Green Lane',
    difficulty: 'Medium-High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.ricohRoundabout,
    mapQuery: '52.4488,-1.4957',
    searchQuery: 'Jimmy Hill Way Rowleys Green Roundabout Coventry CV6 6GE',
    lat: 52.4488,
    lng: -1.4957,
    defaultZoom: 18,
    summary:
      'Key spiral roundabout linking Rowleys Green, Bayton Road Industrial Estate, and the A444 dual carriageway.',
    laneTips: [
      'For Rowleys Green / Bayton Road return legs, select the lane shown by road stencils well ahead.',
      'Watch closely for HGVs swinging wider from neighbouring industrial entrances.',
      'Build brisk acceleration safely once entering the A444 dual-carriageway slip.',
    ],
    examinerWatchouts: [
      'Late lane swerves across hatched chevron areas on exit.',
      'Hesitating after clear gaps open from the traffic-controlled sections.',
    ],
  },
  {
    id: 'gallagher-roundabout',
    name: 'Gallagher Retail Park / Stoney Stanton Road Roundabout',
    area: 'Coventry',
    postcode: 'CV6 5QL',
    location: 'Foleshill / A444 / Austin Drive Retail Entrance',
    difficulty: 'Medium-High',
    satelliteImage: ACADEMY_ASSETS.roundabouts.gallagherRoundabout,
    mapQuery: '52.4326,-1.4912',
    searchQuery: 'Gallagher Retail Park Stoney Stanton Road Roundabout Coventry CV6 5QL',
    lat: 52.4326,
    lng: -1.4912,
    defaultZoom: 18,
    summary:
      'Busy retail park roundabout where shoppers change lanes unpredictably and pedestrians cross near traffic-light feeder lanes.',
    laneTips: [
      'Keep clear buffer distance behind vehicles that may brake suddenly for retail park entrances.',
      'Check left blind spot before leaving toward Stoney Stanton Road due to cyclists.',
    ],
    examinerWatchouts: [
      'Not reacting early enough to vehicles switching lanes from the retail exit.',
      'Stopping over yellow junction markings during busy weekend queues.',
    ],
  },
  {
    id: 'nuneaton-roanne-ringway',
    name: 'Nuneaton Roanne Ringway / Coton Arches Roundabout',
    area: 'Nuneaton',
    postcode: 'CV11 4AQ',
    location: 'A444 Griff Way & Nuneaton Town Ring Road (Practice & test route from Coventry)',
    difficulty: 'High',
    mapQuery: '52.5177,-1.4671',
    searchQuery: 'Coton Arches Roundabout Roanne Ringway Nuneaton CV11 4AQ',
    lat: 52.5177,
    lng: -1.4671,
    defaultZoom: 17,
    summary:
      'Used on Nuneaton route practice trips starting from Coventry (CV1–CV6 pickup only). Features multi-lane traffic lights and spiral lane switches heading onto the A444.',
    laneTips: [
      'Check overhead directional boards before joining Coton Arches from Griff Way.',
      'Follow curved lane lines gently without drifting over dashed boundaries.',
    ],
    examinerWatchouts: [
      'Accelerating too late onto the A444 Nuneaton bypass section.',
      'Crossing solid white lane lines near the signalised arms.',
    ],
  },
];

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Pause,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { HAZARD_CLIPS, THEORY_QUESTIONS } from '../data/theoryData';
import type { HazardClip, TheoryQuestion } from '../types';

type SimulatorSection = 'mcq' | 'hazard';
type QuizMode = 'practice' | 'exam';

interface ClipAttempt {
  flags: number[];
  score: number;
  cheated: boolean;
  cheatReason?: string;
  completed: boolean;
}

function UkRoadSign({ signKey }: { signKey: NonNullable<TheoryQuestion['signKey']> }) {
  if (signKey === 'give-way') {
    return (
      <svg viewBox="0 0 120 110" className="w-24 h-22 shrink-0" role="img" aria-label="UK Give Way road sign">
        <polygon points="10,12 110,12 60,98" fill="#FFFFFF" stroke="#C8102E" strokeWidth="10" strokeLinejoin="round" />
        <text x="60" y="38" textAnchor="middle" fontSize="12" fontWeight="700" fill="#111827" fontFamily="sans-serif">
          GIVE
        </text>
        <text x="60" y="53" textAnchor="middle" fontSize="12" fontWeight="700" fill="#111827" fontFamily="sans-serif">
          WAY
        </text>
      </svg>
    );
  }
  if (signKey === 'no-overtaking') {
    return (
      <svg viewBox="0 0 110 110" className="w-24 h-24 shrink-0" role="img" aria-label="UK No Overtaking road sign">
        <circle cx="55" cy="55" r="46" fill="#FFFFFF" stroke="#C8102E" strokeWidth="10" />
        <rect x="25" y="47" width="24" height="14" rx="4" fill="#C8102E" />
        <rect x="29" y="41" width="16" height="8" rx="2" fill="#C8102E" />
        <circle cx="30" cy="63" r="3.5" fill="#111827" />
        <circle cx="44" cy="63" r="3.5" fill="#111827" />
        <rect x="61" y="47" width="24" height="14" rx="4" fill="#111827" />
        <rect x="65" y="41" width="16" height="8" rx="2" fill="#111827" />
        <circle cx="66" cy="63" r="3.5" fill="#111827" />
        <circle cx="80" cy="63" r="3.5" fill="#111827" />
      </svg>
    );
  }
  if (signKey === 'national-speed') {
    return (
      <svg viewBox="0 0 110 110" className="w-24 h-24 shrink-0" role="img" aria-label="UK National Speed Limit road sign">
        <circle cx="55" cy="55" r="46" fill="#FFFFFF" stroke="#111827" strokeWidth="4" />
        <line x1="25" y1="85" x2="85" y2="25" stroke="#111827" strokeWidth="16" />
      </svg>
    );
  }
  if (signKey === 'mini-roundabout') {
    return (
      <svg viewBox="0 0 110 110" className="w-24 h-24 shrink-0" role="img" aria-label="UK Mini-Roundabout road sign">
        <circle cx="55" cy="55" r="48" fill="#005EB8" />
        <path d="M55 24 A31 31 0 0 1 82 40" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
        <polygon points="85,44 85,30 72,38" fill="#FFFFFF" />
        <path d="M81 71 A31 31 0 0 1 42 83" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
        <polygon points="36,81 48,89 48,74" fill="#FFFFFF" />
        <path d="M26 64 A31 31 0 0 1 40 28" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
        <polygon points="46,24 32,24 40,36" fill="#FFFFFF" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 110" className="w-24 h-22 shrink-0" role="img" aria-label="UK Children Crossing warning sign">
      <polygon points="60,12 110,96 10,96" fill="#FFFFFF" stroke="#C8102E" strokeWidth="10" strokeLinejoin="round" />
      <circle cx="50" cy="49" r="5" fill="#111827" />
      <path d="M50 55 L48 73 L41 85 M48 73 L56 85 M42 62 L64 62" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
      <circle cx="70" cy="55" r="4" fill="#111827" />
      <path d="M70 60 L69 74 L63 85 M69 74 L76 85" stroke="#111827" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

function evaluateFlags(clip: HazardClip, flags: number[]): { score: number; cheated: boolean; cheatReason?: string } {
  if (flags.length > 10) {
    return {
      score: 0,
      cheated: true,
      cheatReason: 'Too many clicks detected (over 10 in one clip). Real DVSA software awards 0 points for continuous clicking.',
    };
  }
  for (let i = 0; i <= flags.length - 5; i++) {
    if (flags[i + 4] - flags[i] < 1.5) {
      return {
        score: 0,
        cheated: true,
        cheatReason: 'Rapid rhythmic clicking pattern detected (5 clicks within 1.5 seconds). Click purposefully when a hazard develops.',
      };
    }
  }
  const windowLen = clip.windowEndSec - clip.windowStartSec;
  let best = 0;
  for (const t of flags) {
    if (t >= clip.windowStartSec && t <= clip.windowEndSec) {
      const ratio = (t - clip.windowStartSec) / windowLen;
      const pts = Math.max(1, Math.min(5, 5 - Math.floor(ratio * 5)));
      if (pts > best) best = pts;
    }
  }
  return { score: best, cheated: false };
}

function drawDashcamFrame(ctx: CanvasRenderingContext2D, clip: HazardClip, t: number, w: number, h: number) {
  const horizonY = h * 0.44;
  const centerX = w * 0.5;
  const isWet = clip.id === 'wet-dual-carriageway';

  // Sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (isWet) {
    sky.addColorStop(0, '#475569');
    sky.addColorStop(1, '#94a3b8');
  } else {
    sky.addColorStop(0, '#60a5fa');
    sky.addColorStop(0.65, '#bfdbfe');
    sky.addColorStop(1, '#e2e8f0');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY);

  // Ground / verge
  ctx.fillStyle = isWet ? '#334155' : '#cbd5e1';
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Road trapezoid
  const roadTopW = isWet ? 128 : 96;
  const roadBotW = isWet ? w * 1.18 : w * 0.96;
  ctx.fillStyle = isWet ? '#1e293b' : '#2d3748';
  ctx.beginPath();
  ctx.moveTo(centerX - roadTopW / 2, horizonY);
  ctx.lineTo(centerX + roadTopW / 2, horizonY);
  ctx.lineTo(centerX + roadBotW / 2, h);
  ctx.lineTo(centerX - roadBotW / 2, h);
  ctx.closePath();
  ctx.fill();

  // Kerb lines
  ctx.strokeStyle = isWet ? '#64748b' : '#f1f5f9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(centerX - roadTopW / 2, horizonY);
  ctx.lineTo(centerX - roadBotW / 2, h);
  ctx.moveTo(centerX + roadTopW / 2, horizonY);
  ctx.lineTo(centerX + roadBotW / 2, h);
  ctx.stroke();

  // Left slip road in wet dual-carriageway clip
  if (isWet) {
    ctx.fillStyle = '#263348';
    ctx.beginPath();
    ctx.moveTo(centerX - roadTopW / 2 - 60, horizonY);
    ctx.lineTo(centerX - roadTopW / 2, horizonY);
    ctx.lineTo(centerX - roadBotW / 2, h);
    ctx.lineTo(0, h);
    ctx.lineTo(0, horizonY + 95);
    ctx.closePath();
    ctx.fill();
  }

  // Animated receding dashed lane divider
  const speedFactor = clip.speedMph / 18;
  const numDashes = 10;
  ctx.fillStyle = '#f8fafc';
  for (let i = 0; i < numDashes; i++) {
    const rawZ = ((i / numDashes) + (t * speedFactor * 0.14)) % 1;
    const p1 = rawZ * rawZ;
    const p2 = Math.min(1, (rawZ + 0.048) * (rawZ + 0.048));
    const y1 = horizonY + p1 * (h - horizonY);
    const y2 = horizonY + p2 * (h - horizonY);
    const w1 = 2 + p1 * 8;
    const w2 = 2 + p2 * 8;
    ctx.beginPath();
    ctx.moveTo(centerX - w1 / 2, y1);
    ctx.lineTo(centerX + w1 / 2, y1);
    ctx.lineTo(centerX + w2 / 2, y2);
    ctx.lineTo(centerX - w2 / 2, y2);
    ctx.closePath();
    ctx.fill();
  }

  // Side environment: buildings / trees
  for (let i = 0; i < 6; i++) {
    const rawZ = ((i / 6) + (t * speedFactor * 0.08)) % 1;
    const p = rawZ * rawZ;
    const yBase = horizonY + p * (h - horizonY) * 0.45;
    const scale = 0.22 + p * 1.4;
    if (isWet) {
      // Highway greenery & lampposts
      const lx = centerX - roadTopW / 2 - 40 - p * 350;
      const rx = centerX + roadTopW / 2 + 24 + p * 340;
      ctx.fillStyle = '#3f6212';
      ctx.beginPath();
      ctx.arc(lx, yBase - 18 * scale, 22 * scale, 0, Math.PI * 2);
      ctx.arc(rx, yBase - 18 * scale, 22 * scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // UK pale brick / limestone terrace facades
      const bW = 70 * scale;
      const bH = 92 * scale;
      const lx = centerX - roadTopW / 2 - 14 - p * 340 - bW;
      const rx = centerX + roadTopW / 2 + 14 + p * 340;
      ctx.fillStyle = i % 2 === 0 ? '#e5e0d5' : '#d8d1c2';
      ctx.fillRect(lx, yBase - bH, bW, bH);
      ctx.fillRect(rx, yBase - bH, bW, bH);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(lx + bW * 0.22, yBase - bH * 0.72, bW * 0.22, bH * 0.26);
      ctx.fillRect(lx + bW * 0.56, yBase - bH * 0.72, bW * 0.22, bH * 0.26);
      ctx.fillRect(rx + bW * 0.22, yBase - bH * 0.72, bW * 0.22, bH * 0.26);
      ctx.fillRect(rx + bW * 0.56, yBase - bH * 0.72, bW * 0.22, bH * 0.26);
    }
  }

  // Scenario-specific moving actors
  if (clip.id === 'residential-cyclist') {
    const approach = Math.max(0, Math.min(1.15, (t - 1.2) / 11.8));
    const pCar = approach * approach;
    const carScale = 0.26 + pCar * 1.18;
    const carX = centerX - roadTopW * 0.38 - pCar * 195;
    const carY = horizonY + 10 + pCar * (h - horizonY - 45);

    // Parked dark estate on nearside left
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(carX - 58 * carScale, carY - 56 * carScale, 92 * carScale, 54 * carScale, 6 * carScale);
    ctx.fill();
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(carX - 48 * carScale, carY - 50 * carScale, 70 * carScale, 20 * carScale);

    // Brake/hazard alert lights start flashing just before door cracks open
    if (t >= 5.7 && Math.floor(t * 4) % 2 === 0) {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(carX - 54 * carScale, carY - 26 * carScale, 14 * carScale, 7 * carScale);
      ctx.fillRect(carX + 16 * carScale, carY - 26 * carScale, 14 * carScale, 7 * carScale);
    }

    // Developing hazard: offside driver door swings open from t = 6.2s
    const doorOpen = Math.max(0, Math.min(1, (t - 6.2) / 2.2));
    if (doorOpen > 0) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(carX + 32 * carScale, carY - 46 * carScale);
      ctx.lineTo(carX + (32 + 34 * doorOpen) * carScale, carY - 38 * carScale);
      ctx.lineTo(carX + (32 + 34 * doorOpen) * carScale, carY - 12 * carScale);
      ctx.lineTo(carX + 32 * carScale, carY - 10 * carScale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Cyclist riding ahead on left swerving right around the open door
    const cycZ = Math.max(0.08, Math.min(1.06, 0.22 + (t / 14.5) * 0.8));
    const pCyc = cycZ * cycZ;
    const cycScale = 0.34 + pCyc * 1.1;
    const swerve = Math.max(0, Math.min(1, (t - 6.8) / 2.4));
    const cycX = centerX - 38 - pCyc * 98 + swerve * (115 * cycScale);
    const cycY = horizonY + 18 + pCyc * (h - horizonY - 58);

    // Bicycle rear wheel & frame
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3 * cycScale;
    ctx.beginPath();
    ctx.moveTo(cycX, cycY);
    ctx.lineTo(cycX, cycY - 30 * cycScale);
    ctx.stroke();
    // High-vis amber jacket rider
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.roundRect(cycX - 11 * cycScale, cycY - 54 * cycScale, 22 * cycScale, 28 * cycScale, 5 * cycScale);
    ctx.fill();
    // Helmet
    ctx.fillStyle = '#1b43b8';
    ctx.beginPath();
    ctx.arc(cycX, cycY - 62 * cycScale, 8.5 * cycScale, 0, Math.PI * 2);
    ctx.fill();
  } else if (clip.id === 'school-bus') {
    const approach = Math.max(0.05, Math.min(1.12, (t - 0.6) / 12.2));
    const p = approach * approach;
    const scale = 0.25 + p * 1.25;
    const zebraY = horizonY + 16 + p * (h - horizonY - 52);
    const zebraW = roadTopW + p * (roadBotW - roadTopW);

    // Zebra crossing white stripes
    const stripes = 7;
    const stripeW = zebraW / (stripes * 2);
    ctx.fillStyle = '#f8fafc';
    for (let s = 0; s < stripes; s++) {
      const sx = centerX - zebraW / 2 + s * stripeW * 2 + stripeW * 0.4;
      ctx.fillRect(sx, zebraY - 8 * scale, stripeW, 18 * scale);
    }

    // Flashing amber Belisha beacons
    const beaconGlow = Math.floor(t * 2.5) % 2 === 0;
    const leftBeaconX = centerX - zebraW / 2 - 8;
    const rightBeaconX = centerX + zebraW / 2 + 8;
    [leftBeaconX, rightBeaconX].forEach((bx) => {
      ctx.fillStyle = '#111827';
      ctx.fillRect(bx - 2, zebraY - 78 * scale, 4, 78 * scale);
      ctx.fillStyle = beaconGlow ? '#f59e0b' : '#b45309';
      ctx.beginPath();
      ctx.arc(bx, zebraY - 82 * scale, 8.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    });

    // Stationary red double-decker bus stopped on nearside just before crossing
    const busW = 104 * scale;
    const busH = 112 * scale;
    const busX = centerX - zebraW * 0.44;
    const busY = zebraY + 8 * scale;
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.roundRect(busX, busY - busH, busW, busH, 6 * scale);
    ctx.fill();
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(busX + 10 * scale, busY - busH + 14 * scale, busW - 20 * scale, 26 * scale);
    ctx.fillRect(busX + 10 * scale, busY - busH + 54 * scale, busW - 20 * scale, 24 * scale);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(busX + busW * 0.3, busY - 16 * scale, busW * 0.4, 8 * scale);

    // Developing hazard: pedestrian stepping out from behind the bus starting at 5.8s
    const stepOut = Math.max(0, Math.min(1, (t - 5.8) / 3.4));
    if (stepOut > 0) {
      const pedX = busX + busW - 4 * scale + stepOut * (zebraW * 0.34);
      const pedY = zebraY;
      // Legs
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.5 * scale;
      ctx.beginPath();
      ctx.moveTo(pedX - 3 * scale, pedY - 20 * scale);
      ctx.lineTo(pedX - 7 * scale, pedY);
      ctx.moveTo(pedX + 3 * scale, pedY - 20 * scale);
      ctx.lineTo(pedX + 7 * scale, pedY);
      ctx.stroke();
      // Navy blazer & bright amber backpack
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(pedX - 9 * scale, pedY - 44 * scale, 18 * scale, 25 * scale);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(pedX - 13 * scale, pedY - 41 * scale, 7 * scale, 18 * scale);
      // Head
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(pedX, pedY - 52 * scale, 7.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Wet dual-carriageway: lorry ahead in left lane + merging white van from slip road
    const lorryScale = 0.42 + Math.min(0.65, (t / 15) * 0.55);
    const lorryX = centerX - 64 * lorryScale;
    const lorryY = horizonY + 42 + Math.min(115, t * 7.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(lorryX - 48 * lorryScale, lorryY - 92 * lorryScale, 96 * lorryScale, 82 * lorryScale);
    ctx.fillStyle = '#334155';
    ctx.fillRect(lorryX - 44 * lorryScale, lorryY - 12 * lorryScale, 16 * lorryScale, 14 * lorryScale);
    ctx.fillRect(lorryX + 28 * lorryScale, lorryY - 12 * lorryScale, 16 * lorryScale, 14 * lorryScale);

    // Lorry brake lights flare from t = 6.5s
    const braking = t >= 6.5;
    ctx.fillStyle = braking ? '#ef4444' : '#7f1d1d';
    ctx.fillRect(lorryX - 44 * lorryScale, lorryY - 22 * lorryScale, 18 * lorryScale, 8 * lorryScale);
    ctx.fillRect(lorryX + 26 * lorryScale, lorryY - 22 * lorryScale, 18 * lorryScale, 8 * lorryScale);
    if (braking) {
      ctx.fillStyle = 'rgba(239,68,68,0.28)';
      ctx.beginPath();
      ctx.arc(lorryX - 35 * lorryScale, lorryY - 18 * lorryScale, 20 * lorryScale, 0, Math.PI * 2);
      ctx.arc(lorryX + 35 * lorryScale, lorryY - 18 * lorryScale, 20 * lorryScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // White delivery van entering from slip road on left & cutting right after t = 6.5s
    const vanApproach = Math.max(0, Math.min(1.05, (t - 2.0) / 10.5));
    const pVan = vanApproach * vanApproach;
    const vanScale = 0.28 + pVan * 1.05;
    const merge = Math.max(0, Math.min(1, (t - 6.5) / 3.4));
    const vanX = centerX - 245 * vanScale + merge * (185 * vanScale);
    const vanY = horizonY + 26 + pVan * (h - horizonY - 62);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(vanX - 50 * vanScale, vanY - 68 * vanScale, 92 * vanScale, 62 * vanScale, 6 * vanScale);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(vanX - 42 * vanScale, vanY - 60 * vanScale, 76 * vanScale, 22 * vanScale);

    // Offside amber indicator flashing rapidly from t = 6.5s
    if (t >= 6.5 && Math.floor(t * 5) % 2 === 0) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(vanX + 28 * vanScale, vanY - 24 * vanScale, 13 * vanScale, 9 * vanScale);
    }

    // Rain streaks
    ctx.strokeStyle = 'rgba(226,232,240,0.45)';
    ctx.lineWidth = 1.2;
    for (let r = 0; r < 55; r++) {
      const rx = ((r * 97 + t * 180) % (w + 60)) - 30;
      const ry = (r * 61 + t * 620) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 18);
      ctx.stroke();
    }

    // Subtle animated wiper arc
    const sweep = Math.sin(t * 3.1) * 0.65 - 0.55;
    ctx.strokeStyle = 'rgba(15,23,42,0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, h);
    ctx.lineTo(w * 0.34 + Math.cos(sweep - Math.PI / 2) * 230, h + Math.sin(sweep - Math.PI / 2) * 230);
    ctx.stroke();
  }

  // Subtle car bonnet silhouette at bottom of dashcam frame
  ctx.fillStyle = '#0f276f';
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h);
  ctx.quadraticCurveTo(centerX, h - 38, w * 0.86, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle dashcam top bar scrim
  ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
  ctx.fillRect(14, 14, 210, 30);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 12px "IBM Plex Mono", monospace';
  ctx.fillText(`UK DASHCAM · ${clip.speedMph} MPH · ${t.toFixed(1)}s`, 24, 33);
}

export function TheoryTestSimulator() {
  const [section, setSection] = useState<SimulatorSection>('mcq');

  // Multiple-choice state
  const [quizMode, setQuizMode] = useState<QuizMode>('practice');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);

  // Hazard perception state
  const [clipIdx, setClipIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [attempts, setAttempts] = useState<Record<string, ClipAttempt>>({});
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastFrameRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);

  const currentQuestion = THEORY_QUESTIONS[currentIdx];
  const selectedAnswer = answers[currentQuestion.id];
  const answeredCount = Object.keys(answers).length;
  const correctCount = THEORY_QUESTIONS.reduce(
    (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const passThresholdMcq = 13; // 86% matching real DVSA 43/50
  const showFeedbackNow = quizMode === 'practice' ? selectedAnswer !== undefined : examSubmitted;

  const currentClip = HAZARD_CLIPS[clipIdx];
  const currentAttempt: ClipAttempt = attempts[currentClip.id] || {
    flags: [],
    score: 0,
    cheated: false,
    completed: false,
  };
  const totalHazardScore = HAZARD_CLIPS.reduce((sum, c) => sum + (attempts[c.id]?.score || 0), 0);
  const completedClipsCount = HAZARD_CLIPS.filter((c) => attempts[c.id]?.completed).length;

  // Exam timer
  useEffect(() => {
    if (section !== 'mcq' || quizMode !== 'exam' || examSubmitted) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setExamSubmitted(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [section, quizMode, examSubmitted]);

  // Render canvas whenever clip or elapsed time updates
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawDashcamFrame(ctx, currentClip, elapsedSec, canvas.width, canvas.height);
  }, [currentClip, elapsedSec, section]);

  // Animation loop for playing hazard clip
  useEffect(() => {
    if (!isPlaying || section !== 'hazard') {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const step = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;
      const next = elapsedRef.current + delta;
      if (next >= currentClip.durationSec) {
        elapsedRef.current = currentClip.durationSec;
        setElapsedSec(currentClip.durationSec);
        setIsPlaying(false);
        setAttempts((prev) => {
          const existing = prev[currentClip.id]?.flags || [];
          const evalResult = evaluateFlags(currentClip, existing);
          return {
            ...prev,
            [currentClip.id]: {
              flags: existing,
              ...evalResult,
              completed: true,
            },
          };
        });
        return;
      }
      elapsedRef.current = next;
      setElapsedSec(next);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, section, currentClip]);

  const recordHazardFlag = useCallback(() => {
    if (!isPlaying) return;
    const stamp = Number(elapsedRef.current.toFixed(2));
    setAttempts((prev) => {
      const existing = prev[currentClip.id]?.flags || [];
      const nextFlags = [...existing, stamp];
      const evalResult = evaluateFlags(currentClip, nextFlags);
      return {
        ...prev,
        [currentClip.id]: {
          flags: nextFlags,
          ...evalResult,
          completed: false,
        },
      };
    });
  }, [isPlaying, currentClip]);

  // Spacebar shortcut while clip plays
  useEffect(() => {
    if (!isPlaying || section !== 'hazard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        recordHazardFlag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, section, recordHazardFlag]);

  function startOrRestartClip(resetFlags: boolean) {
    if (resetFlags || elapsedRef.current >= currentClip.durationSec) {
      elapsedRef.current = 0;
      setElapsedSec(0);
    }
    if (resetFlags) {
      setAttempts((prev) => ({
        ...prev,
        [currentClip.id]: { flags: [], score: 0, cheated: false, completed: false },
      }));
    }
    setIsPlaying(true);
  }

  function selectClip(index: number) {
    setIsPlaying(false);
    setClipIdx(index);
    elapsedRef.current = 0;
    setElapsedSec(0);
  }

  function resetQuiz(nextMode: QuizMode) {
    setQuizMode(nextMode);
    setAnswers({});
    setFlagged({});
    setCurrentIdx(0);
    setExamSubmitted(false);
    setSecondsLeft(15 * 60);
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <section id="theory-simulator" className="py-16 md:py-24 border-t border-slate-200 bg-[#F7F8FB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-base font-medium text-[#1B43B8] mb-2">
              Free DVLA / DVSA theory preparation · Instant scoring &amp; feedback
            </p>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
              Interactive Theory Test &amp; Hazard Perception Simulator.
            </h2>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg self-start lg:self-auto">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSection('mcq');
              }}
              className={`min-h-[44px] px-4 py-2.5 text-base font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                section === 'mcq'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Multiple Choice ({THEORY_QUESTIONS.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('hazard')}
              className={`min-h-[44px] px-4 py-2.5 text-base font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                section === 'hazard'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Hazard Perception ({HAZARD_CLIPS.length} Clips)
            </button>
          </div>
        </div>

        {section === 'mcq' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 leading-[1.5]">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
              <div className="flex items-center gap-3 text-[13px] sm:text-sm text-slate-600">
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  Question {currentIdx + 1} / {THEORY_QUESTIONS.length}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.category}</span>
                {quizMode === 'exam' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-medium text-[#1B43B8] tabular-nums">
                      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')} left
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => resetQuiz('practice')}
                    className={`min-h-[44px] px-3.5 py-2 text-base font-medium rounded-sm transition-colors whitespace-nowrap ${
                      quizMode === 'practice' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-700'
                    }`}
                  >
                    Instant Feedback
                  </button>
                  <button
                    type="button"
                    onClick={() => resetQuiz('exam')}
                    className={`min-h-[44px] px-3.5 py-2 text-base font-medium rounded-sm transition-colors whitespace-nowrap ${
                      quizMode === 'exam' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-700'
                    }`}
                  >
                    Timed Mock
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => resetQuiz(quizMode)}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-base font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>

            {examSubmitted && (
              <div className="mt-6 pb-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p
                    className={`text-base font-semibold ${
                      correctCount >= passThresholdMcq ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {correctCount >= passThresholdMcq
                      ? 'Pass mark achieved (86%+ DVSA standard)'
                      : `Below pass mark — aim for at least ${passThresholdMcq}/${THEORY_QUESTIONS.length}`}
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {correctCount} / {THEORY_QUESTIONS.length} correct (
                    {Math.round((correctCount / THEORY_QUESTIONS.length) * 100)}%)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resetQuiz('exam')}
                  className="min-h-[44px] px-5 py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  Retake Mock Exam
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
              <div className="lg:col-span-8 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  {currentQuestion.signKey && <UkRoadSign signKey={currentQuestion.signKey} />}
                  <h3 className="text-lg md:text-xl font-semibold text-slate-900 leading-snug">
                    {currentQuestion.prompt}
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {currentQuestion.options.map((opt, idx) => {
                    const isSelected = selectedAnswer === idx;
                    const isCorrect = idx === currentQuestion.correctIndex;
                    let style = 'border-slate-200 bg-white hover:border-[#1B43B8]/50 text-slate-800';
                    if (showFeedbackNow) {
                      if (isCorrect) {
                        style = 'border-emerald-600 bg-emerald-50/70 text-emerald-950 font-medium';
                      } else if (isSelected && !isCorrect) {
                        style = 'border-red-600 bg-red-50/70 text-red-950';
                      }
                    } else if (isSelected) {
                      style = 'border-[#1B43B8] bg-[#EEF2FC] text-[#0A1B4D] font-medium';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={quizMode === 'exam' && examSubmitted}
                        onClick={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion.id]: idx,
                          }))
                        }
                        className={`w-full min-h-[44px] text-left px-4 py-3.5 rounded-lg border text-base leading-[1.5] transition-colors flex items-center justify-between gap-3 ${style}`}
                      >
                        <span>
                          <span className="font-mono text-[13px] text-slate-600 mr-2.5">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          {opt}
                        </span>
                        {showFeedbackNow && isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        )}
                        {showFeedbackNow && isSelected && !isCorrect && (
                          <XCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {showFeedbackNow && (
                  <div className="p-4 rounded-lg bg-[#F7F8FB] border border-slate-200 text-base leading-[1.5] space-y-1">
                    <p
                      className={`font-semibold ${
                        selectedAnswer === currentQuestion.correctIndex
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {selectedAnswer === currentQuestion.correctIndex
                        ? 'Correct'
                        : `Correct answer: ${String.fromCharCode(65 + currentQuestion.correctIndex)}`}{' '}
                      · <span className="font-normal text-slate-600">{currentQuestion.highwayCodeRef}</span>
                    </p>
                    <p className="text-slate-700 leading-[1.5]">{currentQuestion.explanation}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFlagged((prev) => ({
                        ...prev,
                        [currentQuestion.id]: !prev[currentQuestion.id],
                      }))
                    }
                    className={`min-h-[44px] inline-flex items-center gap-2 text-base font-medium px-3.5 py-2 rounded-md border transition-colors ${
                      flagged[currentQuestion.id]
                        ? 'border-[#D98A00] text-[#B47100] bg-[#FEF6E6]'
                        : 'border-slate-200 text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" aria-hidden="true" />
                    {flagged[currentQuestion.id] ? 'Flagged for review' : 'Flag question'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentIdx === 0}
                      onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                      className="min-h-[44px] inline-flex items-center gap-1 px-4 py-2 text-base font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      Previous
                    </button>
                    {currentIdx < THEORY_QUESTIONS.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setCurrentIdx((i) => Math.min(THEORY_QUESTIONS.length - 1, i + 1))}
                        className="min-h-[44px] inline-flex items-center gap-1 px-4 py-2 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                      >
                        Next
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    ) : (
                      quizMode === 'exam' &&
                      !examSubmitted && (
                        <button
                          type="button"
                          onClick={() => setExamSubmitted(true)}
                          className="min-h-[44px] px-4 py-2 text-base font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                        >
                          Submit Mock Exam
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4 lg:border-l lg:border-slate-200 lg:pl-8 space-y-5">
                <div>
                  <p className="text-[13px] font-medium text-slate-600">Live progress</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {quizMode === 'practice' || examSubmitted
                      ? `${correctCount} / ${THEORY_QUESTIONS.length}`
                      : `${answeredCount} / ${THEORY_QUESTIONS.length} answered`}
                  </p>
                  <p className="text-[13px] text-slate-600 mt-1">
                    Pass mark: {passThresholdMcq}/{THEORY_QUESTIONS.length} (86% · DVSA standard)
                  </p>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden mt-3">
                    <div
                      className="h-full bg-[#1B43B8] transition-all duration-200"
                      style={{
                        width: `${
                          ((quizMode === 'practice' || examSubmitted ? correctCount : answeredCount) /
                            THEORY_QUESTIONS.length) *
                          100
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <p className="text-[13px] font-medium text-slate-600 mb-2.5">Jump to question</p>
                  <div className="grid grid-cols-5 gap-2">
                    {THEORY_QUESTIONS.map((q, idx) => {
                      const ans = answers[q.id];
                      const reveal = quizMode === 'practice' ? ans !== undefined : examSubmitted;
                      let btnClass = 'bg-slate-100 text-slate-700 hover:bg-slate-200';
                      if (reveal && ans !== undefined) {
                        btnClass =
                          ans === q.correctIndex
                            ? 'bg-emerald-700 text-white'
                            : 'bg-red-700 text-white';
                      } else if (ans !== undefined) {
                        btnClass = 'bg-[#1B43B8] text-white';
                      }
                      const ring =
                        idx === currentIdx
                          ? 'ring-2 ring-offset-1 ring-slate-900'
                          : flagged[q.id]
                            ? 'ring-2 ring-offset-1 ring-[#D98A00]'
                            : '';
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCurrentIdx(idx)}
                          className={`min-h-[44px] min-w-[44px] rounded-md text-base font-mono font-medium tabular-nums transition-colors ${btnClass} ${ring}`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'hazard' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6 leading-[1.5]">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                {HAZARD_CLIPS.map((clip, idx) => {
                  const att = attempts[clip.id];
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => selectClip(idx)}
                      className={`min-h-[44px] px-4 py-2 text-base font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        clipIdx === idx
                          ? 'border-[#1B43B8] bg-[#EEF2FC] text-[#0A1B4D]'
                          : 'border-slate-200 text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      Clip {idx + 1}
                      {att?.completed ? ` · ${att.score}/5` : ''}
                    </button>
                  );
                })}
              </div>

              <div className="text-[13px] sm:text-sm text-slate-600 font-mono tabular-nums">
                Total score: <span className="font-semibold text-slate-900">{totalHazardScore} / 15</span> ·{' '}
                <span>Pass mark 9/15 (60%)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                  <canvas
                    ref={canvasRef}
                    width={800}
                    height={450}
                    onClick={recordHazardFlag}
                    className={`w-full aspect-video block ${isPlaying ? 'cursor-crosshair' : 'cursor-pointer'}`}
                  />
                  {!isPlaying && elapsedSec === 0 && (
                    <div className="absolute inset-0 bg-slate-950/60 flex flex-col items-center justify-center text-center p-6 text-white">
                      <p className="text-[13px] font-mono text-[#F59E0B] mb-1">{currentClip.roadType}</p>
                      <h3 className="text-lg sm:text-xl font-semibold max-w-md">{currentClip.title}</h3>
                      <p className="text-base text-slate-200 max-w-md mt-1.5 leading-[1.5]">
                        Click the video or press Spacebar as soon as you spot a developing hazard that would require you to slow down, stop, or change direction.
                      </p>
                      <button
                        type="button"
                        onClick={() => startOrRestartClip(true)}
                        className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-base font-medium bg-[#1B43B8] hover:bg-[#153594] text-white rounded-lg transition-colors"
                      >
                        <Play className="w-4 h-4" aria-hidden="true" />
                        Play Dashcam Clip
                      </button>
                    </div>
                  )}
                </div>

                {/* Timeline with flag markers and post-clip 5→1 scoring overlay */}
                <div className="space-y-2">
                  <div className="relative h-7 bg-slate-100 border border-slate-200 rounded-md overflow-hidden">
                    {currentAttempt.completed && (
                      <div
                        className="absolute top-0 bottom-0 opacity-80"
                        style={{
                          left: `${(currentClip.windowStartSec / currentClip.durationSec) * 100}%`,
                          width: `${
                            ((currentClip.windowEndSec - currentClip.windowStartSec) /
                              currentClip.durationSec) *
                            100
                          }%`,
                          background:
                            'linear-gradient(90deg, #15803d 0%, #22c55e 25%, #eab308 55%, #f97316 80%, #ef4444 100%)',
                        }}
                        title="DVSA 5 to 1 point scoring window"
                      />
                    )}
                    <div
                      className="absolute top-0 bottom-0 left-0 bg-[#1B43B8]/20 pointer-events-none"
                      style={{ width: `${(elapsedSec / currentClip.durationSec) * 100}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#0F276F]"
                      style={{ left: `${(elapsedSec / currentClip.durationSec) * 100}%` }}
                    />
                    {currentAttempt.flags.map((flagSec, i) => (
                      <div
                        key={`${flagSec}-${i}`}
                        style={{ left: `${(flagSec / currentClip.durationSec) * 100}%` }}
                        title={`Flag placed at ${flagSec.toFixed(1)}s`}
                        className="absolute top-0.5 bottom-0.5 w-1 -ml-0.5 bg-red-600 rounded-xs"
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[13px] text-slate-600 font-mono tabular-nums">
                    <span>0.0s</span>
                    <span>Flags placed: {currentAttempt.flags.length}</span>
                    <span>{currentClip.durationSec.toFixed(1)}s</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => (isPlaying ? setIsPlaying(false) : startOrRestartClip(false))}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-base font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
                    {isPlaying ? 'Pause' : elapsedSec > 0 && elapsedSec < currentClip.durationSec ? 'Resume' : 'Play'}
                  </button>
                  <button
                    type="button"
                    disabled={!isPlaying}
                    onClick={recordHazardFlag}
                    className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" />
                    Flag Hazard (Space)
                  </button>
                  <button
                    type="button"
                    onClick={() => startOrRestartClip(true)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2.5 text-base font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    Replay Clean
                  </button>
                </div>
              </div>

              <div className="lg:col-span-4 lg:border-l lg:border-slate-200 lg:pl-8 space-y-5">
                <div>
                  <p className="text-[13px] font-medium text-slate-600">Current clip</p>
                  <h4 className="text-base font-semibold text-slate-900 mt-0.5">{currentClip.title}</h4>
                  <p className="text-[13px] text-slate-600 mt-1">{currentClip.roadType}</p>
                </div>

                {currentAttempt.completed ? (
                  <div className="space-y-3 pt-4 border-t border-slate-200">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[13px] font-medium text-slate-600">Clip score</span>
                      <span
                        className={`text-3xl font-bold font-mono tabular-nums ${
                          currentAttempt.score >= 4
                            ? 'text-emerald-700'
                            : currentAttempt.score >= 2
                              ? 'text-[#B47100]'
                              : 'text-red-700'
                        }`}
                      >
                        {currentAttempt.score} / 5
                      </span>
                    </div>
                    {currentAttempt.cheated ? (
                      <div className="flex items-start gap-2 text-base text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 leading-[1.5]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-1" aria-hidden="true" />
                        <span>{currentAttempt.cheatReason}</span>
                      </div>
                    ) : (
                      <p className="text-[13px] font-medium text-slate-700">
                        Window: {currentClip.windowStartSec.toFixed(1)}s–{currentClip.windowEndSec.toFixed(1)}s (shown green → red on timeline)
                      </p>
                    )}
                    <p className="text-base text-slate-700 leading-[1.5]">{currentClip.examinerFeedback}</p>
                    {clipIdx < HAZARD_CLIPS.length - 1 && (
                      <button
                        type="button"
                        onClick={() => selectClip(clipIdx + 1)}
                        className="w-full min-h-[44px] py-2.5 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                      >
                        Next Hazard Clip
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="pt-4 border-t border-slate-200 text-base text-slate-600 space-y-2 leading-[1.5]">
                    <p className="font-medium text-slate-900">How scoring works</p>
                    <p>
                      Each clip contains one developing hazard scored from 5 points (earliest reaction) down to 1 point. Avoid rapid or repetitive clicking—more than 10 clicks zeroes the clip.
                    </p>
                    <p className="text-[13px] text-slate-600">
                      Complete the clip to reveal the coloured 5→1 scoring window and examiner debrief.
                    </p>
                  </div>
                )}

                {completedClipsCount === HAZARD_CLIPS.length && (
                  <div className="pt-4 border-t border-slate-200 text-base">
                    <p
                      className={`font-semibold ${
                        totalHazardScore >= 9 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {totalHazardScore >= 9
                        ? `Hazard perception passed (${totalHazardScore}/15)`
                        : `Keep practising (${totalHazardScore}/15 — need 9+)`}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

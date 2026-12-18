export type HubIconKind =
  | 'test_hire'
  | 'prices'
  | 'policy'
  | 'theory'
  | 'roundabouts'
  | 'marking_sheet'
  | 'portal'
  | 'practical_test'
  | 'show_me';

const CONTAINER_STYLES: Record<HubIconKind, string> = {
  test_hire:
    'from-sky-500 via-blue-600 to-indigo-700 ring-sky-300/60 shadow-[0_10px_22px_-6px_rgba(37,99,235,0.55)]',
  prices:
    'from-emerald-500 via-teal-500 to-cyan-600 ring-emerald-300/60 shadow-[0_10px_22px_-6px_rgba(16,185,129,0.55)]',
  policy:
    'from-violet-500 via-purple-600 to-fuchsia-600 ring-violet-300/60 shadow-[0_10px_22px_-6px_rgba(139,92,246,0.55)]',
  theory:
    'from-amber-400 via-orange-500 to-rose-500 ring-amber-300/70 shadow-[0_10px_22px_-6px_rgba(245,158,11,0.55)]',
  roundabouts:
    'from-cyan-500 via-sky-500 to-blue-600 ring-cyan-300/60 shadow-[0_10px_22px_-6px_rgba(6,182,212,0.55)]',
  marking_sheet:
    'from-rose-500 via-pink-500 to-orange-500 ring-rose-300/60 shadow-[0_10px_22px_-6px_rgba(244,63,94,0.55)]',
  portal:
    'from-[#1B43B8] via-[#2563EB] to-[#D49617] ring-[#F2C144]/70 shadow-[0_10px_22px_-6px_rgba(27,67,184,0.55)]',
  practical_test:
    'from-fuchsia-500 via-indigo-500 to-cyan-500 ring-fuchsia-300/60 shadow-[0_10px_22px_-6px_rgba(192,38,211,0.5)]',
  show_me:
    'from-lime-500 via-emerald-500 to-teal-600 ring-lime-300/70 shadow-[0_10px_22px_-6px_rgba(101,163,13,0.5)]',
};

export function AnimatedHubIcon({ kind }: { kind: HubIconKind }) {
  return (
    <div
      data-animated-icon={kind}
      aria-hidden="true"
      className={`relative w-14 h-14 rounded-2xl bg-gradient-to-br ${CONTAINER_STYLES[kind]} ring-2 flex items-center justify-center overflow-hidden shrink-0 transition-transform duration-300 group-hover:scale-110`}
    >
      {/* Colourful animated sheen sweep */}
      <span className="hub-icon-sheen pointer-events-none absolute inset-0" />

      {kind === 'test_hire' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          {/* Glowing road line */}
          <line x1="6" y1="36" x2="42" y2="36" stroke="#FDE68A" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 4">
            <animate attributeName="stroke-dashoffset" values="0;18" dur="1.1s" repeatCount="indefinite" />
          </line>
          {/* Animated gliding car */}
          <g className="hub-anim-bob">
            <path d="M11 25 L16 17 H31 L36 25 H39 C40.5 25 41.5 26 41.5 27.5 V31 H7.5 V27.5 C7.5 26 8.5 25 11 25 Z" fill="#FACC15" stroke="#0F172A" strokeWidth="1.5" />
            <path d="M17.5 19 H29.5 L33 24 H14.5 Z" fill="#E0F2FE" />
            {/* Roof L-plate */}
            <rect x="20" y="13" width="8" height="4" rx="1" fill="#FFFFFF" />
            <text x="24" y="16.3" textAnchor="middle" fontSize="3.8" fontWeight="900" fill="#DC2626">L</text>
            {/* Pulsing headlights */}
            <circle cx="38.5" cy="27.5" r="2.2" fill="#FEF08A">
              <animate attributeName="opacity" values="0.65;1;0.65" dur="0.9s" repeatCount="indefinite" />
            </circle>
            {/* Spinning wheels */}
            <circle cx="15" cy="31.5" r="3.6" fill="#0F172A" stroke="#F8FAFC" strokeWidth="1.2" />
            <circle cx="33" cy="31.5" r="3.6" fill="#0F172A" stroke="#F8FAFC" strokeWidth="1.2" />
          </g>
        </svg>
      )}

      {kind === 'prices' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          {/* Orbiting colourful sparkles */}
          <circle cx="10" cy="13" r="2" fill="#FDE047">
            <animate attributeName="r" values="1.2;2.6;1.2" dur="1.4s" repeatCount="indefinite" />
          </circle>
          <circle cx="39" cy="14" r="1.8" fill="#F9A8D4">
            <animate attributeName="r" values="2.4;1.1;2.4" dur="1.6s" repeatCount="indefinite" />
          </circle>
          {/* Floating vibrant gold coin & tag */}
          <g className="hub-anim-bob">
            <circle cx="24" cy="25" r="13" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="24" cy="25" r="9.5" fill="#FEF08A" opacity="0.65" />
            <text x="24" y="30" textAnchor="middle" fontSize="16" fontWeight="900" fill="#064E3B">£</text>
          </g>
        </svg>
      )}

      {kind === 'policy' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          <g className="hub-anim-bob">
            <rect x="11" y="9" width="23" height="29" rx="4" fill="#FFFFFF" />
            <rect x="15" y="15" width="14" height="2.6" rx="1.3" fill="#8B5CF6" />
            <rect x="15" y="20.5" width="11" height="2.6" rx="1.3" fill="#C4B5FD" />
            <rect x="15" y="26" width="9" height="2.6" rx="1.3" fill="#C4B5FD" />
            {/* Animated green verification seal */}
            <circle cx="33" cy="32" r="8" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.8">
              <animate attributeName="r" values="7.3;8.5;7.3" dur="1.5s" repeatCount="indefinite" />
            </circle>
            <path d="M29.5 32.2 L32 34.7 L36.8 29.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      )}

      {kind === 'theory' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          <g className="hub-anim-bob">
            {/* Colourful UK warning triangle sign */}
            <path d="M24 8 L40 35 H8 Z" fill="#FFFFFF" stroke="#DC2626" strokeWidth="3.5" strokeLinejoin="round" />
            <rect x="22.4" y="18" width="3.2" height="8.5" rx="1.6" fill="#0F172A" />
            <circle cx="24" cy="30.2" r="2" fill="#0F172A" />
          </g>
          {/* Colourful animated pulse dot */}
          <circle cx="38" cy="12" r="4" fill="#4ADE80" stroke="#FFFFFF" strokeWidth="1.4">
            <animate attributeName="opacity" values="0.45;1;0.45" dur="1.1s" repeatCount="indefinite" />
          </circle>
        </svg>
      )}

      {kind === 'roundabouts' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          {/* Outer swirling roundabout arrows */}
          <g className="hub-anim-spin">
            <circle cx="24" cy="24" r="14" fill="none" stroke="#E0F2FE" strokeWidth="3.2" strokeDasharray="18 7" strokeLinecap="round" />
            <polygon points="24,6 29,11 22,12" fill="#FACC15" />
            <polygon points="41,28 35,31 36,24" fill="#4ADE80" />
            <polygon points="10,33 13,26 18,31" fill="#F472B6" />
          </g>
          {/* Central painted mini dome */}
          <circle cx="24" cy="24" r="5.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
        </svg>
      )}

      {kind === 'marking_sheet' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          <g className="hub-anim-bob">
            <rect x="11" y="10" width="26" height="30" rx="3.5" fill="#FFFFFF" />
            <rect x="18" y="7" width="12" height="5.5" rx="2" fill="#FACC15" />
            {/* Animated ticks & fault dots */}
            <circle cx="16.5" cy="19" r="2.1" fill="#10B981" />
            <rect x="21" y="17.8" width="11" height="2.4" rx="1.2" fill="#CBD5E1" />
            <circle cx="16.5" cy="25.5" r="2.1" fill="#F59E0B">
              <animate attributeName="opacity" values="0.5;1;0.5" dur="1.2s" repeatCount="indefinite" />
            </circle>
            <rect x="21" y="24.3" width="11" height="2.4" rx="1.2" fill="#CBD5E1" />
            <path d="M15 32.5 L17 34.5 L20.5 30" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="23" y="31.2" width="9" height="2.4" rx="1.2" fill="#10B981" />
          </g>
        </svg>
      )}

      {kind === 'portal' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          <g className="hub-anim-bob">
            <path d="M24 8 L38 14 V25 C38 33.5 31.5 38.5 24 41 C16.5 38.5 10 33.5 10 25 V14 Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="24" cy="21" r="4" fill="#0A1B4D" />
            <path d="M17 32 C17.5 27.8 20.5 26 24 26 C27.5 26 30.5 27.8 31 32" fill="#0A1B4D" />
          </g>
          <circle cx="37" cy="12" r="2.5" fill="#67E8F9">
            <animate attributeName="r" values="1.5;2.8;1.5" dur="1.3s" repeatCount="indefinite" />
          </circle>
        </svg>
      )}

      {kind === 'practical_test' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          {/* Animated steering wheel */}
          <g className="hub-anim-wiggle">
            <circle cx="24" cy="25" r="13.5" fill="none" stroke="#FFFFFF" strokeWidth="3.5" />
            <circle cx="24" cy="25" r="4" fill="#FACC15" />
            <line x1="12" y1="24" x2="20" y2="24" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
            <line x1="28" y1="24" x2="36" y2="24" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
            <line x1="24" y1="29" x2="24" y2="37" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          </g>
          {/* Floating timer badge */}
          <circle cx="37" cy="12" r="5" fill="#22D3EE" stroke="#FFFFFF" strokeWidth="1.4">
            <animate attributeName="r" values="4.3;5.4;4.3" dur="1.4s" repeatCount="indefinite" />
          </circle>
        </svg>
      )}

      {kind === 'show_me' && (
        <svg viewBox="0 0 48 48" className="w-10 h-10 relative z-10">
          <g className="hub-anim-bob">
            {/* Back gold speech bubble */}
            <rect x="20" y="9" width="19" height="15" rx="5" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.4" />
            <path d="M27 17 L29.5 19.5 L34 14.5" fill="none" stroke="#0F172A" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
            {/* Front bright white speech bubble with Q */}
            <path d="M9 19 C9 16 11.5 14 14.5 14 H26.5 C29.5 14 32 16 32 19 V29 C32 32 29.5 34 26.5 34 H17 L11 39 V34 C9.8 33.2 9 31.2 9 29 Z" fill="#FFFFFF" />
            <text x="20.5" y="28" textAnchor="middle" fontSize="13" fontWeight="900" fill="#059669">?</text>
          </g>
        </svg>
      )}
    </div>
  );
}

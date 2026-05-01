import { cn } from "@/lib/utils";

/**
 * Atlas mascot system — Wave 1.
 *
 * Procedural-SVG character that anchors empty states, onboarding,
 * celebrations, the tutor "thinking" indicator, lecture-copilot whisper
 * cards, and the public marketing hero. Eight poses, three optional
 * accessories. Colors come from the Duolingo-warm token system so the
 * mascot recolors automatically with the theme.
 *
 * Anatomy: a soft round head (cream `--accent-summit-soft` base, warm
 * outline) with crescent/dot eyes, a gentle blush, and per-pose body
 * details (arms, books, lanterns, flags). One optimized SVG per pose;
 * each renders inline so it can be CSS-styled and animated.
 */

export type MascotPose =
  | "thinking"
  | "celebrating"
  | "encouraging"
  | "focused"
  | "lost"
  | "climbing"
  | "summit-flag"
  | "waving";

export type MascotAccessory = "graduation-cap" | "pointer" | "magnifier" | null;

export type MascotProps = {
  pose: MascotPose;
  accessory?: MascotAccessory;
  /** Pixel size of the rendered character (square). Default 96. */
  size?: number;
  /** Optional class for the wrapping <span>. */
  className?: string;
  /** Optional aria-label override. Defaults to a pose-appropriate label. */
  label?: string;
  /** When true, the mascot gently breathes on a 4s loop. */
  animate?: boolean;
};

const POSE_LABEL: Record<MascotPose, string> = {
  thinking: "Atlas is thinking",
  celebrating: "Atlas is celebrating",
  encouraging: "Atlas is encouraging you",
  focused: "Atlas is focused",
  lost: "Atlas is puzzled",
  climbing: "Atlas is climbing",
  "summit-flag": "Atlas planted a flag at the summit",
  waving: "Atlas is waving hello",
};

export function AtlasMascot({
  pose,
  accessory = null,
  size = 96,
  className,
  label,
  animate = false,
}: MascotProps) {
  return (
    <span
      className={cn(
        "inline-block shrink-0",
        animate && "animate-mascot-breath",
        className,
      )}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? POSE_LABEL[pose]}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="atlas-mascot-head" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="var(--accent-summit-soft)" />
            <stop offset="100%" stopColor="var(--accent-summit)" />
          </radialGradient>
          <linearGradient id="atlas-mascot-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-progress)" />
            <stop offset="100%" stopColor="var(--accent-progress-deep)" />
          </linearGradient>
          <linearGradient id="atlas-mascot-cape" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--accent-momentum)" />
            <stop offset="100%" stopColor="var(--accent-momentum-deep)" />
          </linearGradient>
        </defs>
        <PoseBody pose={pose} />
        <PoseHead pose={pose} />
        {accessory && <Accessory kind={accessory} pose={pose} />}
      </svg>
      <style>{`
        @keyframes mascot-breath {
          0%, 100% { transform: translateY(0) scale(1); }
          50%      { transform: translateY(-1.5px) scale(1.015); }
        }
        .animate-mascot-breath {
          animation: mascot-breath 4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-mascot-breath { animation: none; }
        }
      `}</style>
    </span>
  );
}

/* ── Body shapes per pose ─────────────────────────────────────────── */

function PoseBody({ pose }: { pose: MascotPose }) {
  switch (pose) {
    case "celebrating":
      return (
        <g>
          {/* Cape billowing */}
          <path
            d="M30 60 Q22 75 28 92 L72 92 Q78 75 70 60 Z"
            fill="url(#atlas-mascot-cape)"
            opacity="0.9"
          />
          <ellipse cx="50" cy="78" rx="22" ry="14" fill="url(#atlas-mascot-body)" />
          {/* Arms up */}
          <path
            d="M28 64 Q18 50 22 38"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M72 64 Q82 50 78 38"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          {/* Tiny flag in hand */}
          <rect x="78" y="32" width="2" height="14" fill="var(--ink-strong)" />
          <path d="M80 32 L92 36 L80 40 Z" fill="var(--accent-momentum)" />
        </g>
      );
    case "summit-flag":
      return (
        <g>
          <ellipse cx="50" cy="80" rx="22" ry="13" fill="url(#atlas-mascot-body)" />
          {/* Flagpole + pennant */}
          <rect x="63" y="20" width="3" height="44" fill="var(--ink-strong)" />
          <path d="M66 20 L88 28 L66 36 Z" fill="var(--accent-summit)" />
          <path d="M66 28 L82 32 L66 36 Z" fill="var(--accent-momentum-deep)" opacity="0.6" />
          <path
            d="M68 60 Q60 52 60 42"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "encouraging":
      return (
        <g>
          <ellipse cx="50" cy="78" rx="22" ry="14" fill="url(#atlas-mascot-body)" />
          {/* One arm pointing forward */}
          <path
            d="M70 66 Q86 60 92 56"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="92" cy="56" r="4" fill="var(--accent-summit-soft)" />
          {/* Left arm relaxed */}
          <path
            d="M30 66 Q22 70 24 80"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "focused":
      return (
        <g>
          <ellipse cx="50" cy="80" rx="22" ry="13" fill="url(#atlas-mascot-body)" />
          {/* Open book in front */}
          <path
            d="M30 72 Q50 64 70 72 L70 86 Q50 78 30 86 Z"
            fill="var(--accent-summit-soft)"
            stroke="var(--accent-summit)"
            strokeWidth="1.5"
          />
          <path
            d="M50 72 L50 86"
            stroke="var(--accent-summit)"
            strokeWidth="1.2"
          />
          <line x1="36" y1="76" x2="46" y2="74" stroke="var(--ink-muted)" strokeWidth="0.8" />
          <line x1="36" y1="80" x2="46" y2="78" stroke="var(--ink-muted)" strokeWidth="0.8" />
          <line x1="54" y1="74" x2="64" y2="76" stroke="var(--ink-muted)" strokeWidth="0.8" />
          <line x1="54" y1="78" x2="64" y2="80" stroke="var(--ink-muted)" strokeWidth="0.8" />
        </g>
      );
    case "lost":
      return (
        <g>
          <ellipse cx="50" cy="80" rx="22" ry="13" fill="url(#atlas-mascot-body)" />
          {/* Question mark above head */}
          <text
            x="78"
            y="20"
            fontSize="20"
            fontWeight="800"
            fill="var(--accent-momentum)"
            fontFamily="var(--font-sans, system-ui)"
          >
            ?
          </text>
          {/* Arms shrugged */}
          <path
            d="M28 64 Q18 56 14 60"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M72 64 Q82 56 86 60"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "climbing":
      return (
        <g>
          {/* Triangle mountain behind */}
          <path
            d="M-2 92 L40 50 L70 80 L102 56 L102 100 L-2 100 Z"
            fill="var(--accent-progress-soft)"
            opacity="0.65"
          />
          <ellipse cx="48" cy="68" rx="20" ry="12" fill="url(#atlas-mascot-body)" />
          {/* Climbing arm reaching up */}
          <path
            d="M64 56 Q72 42 76 30"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          {/* Trailing leg */}
          <path
            d="M40 78 Q34 86 26 90"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "waving":
      return (
        <g>
          <ellipse cx="50" cy="80" rx="22" ry="13" fill="url(#atlas-mascot-body)" />
          <path
            d="M70 64 Q82 50 78 36"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          {/* Hand at wave height */}
          <circle cx="78" cy="36" r="5" fill="var(--accent-summit-soft)" />
          <path
            d="M30 66 Q22 70 24 78"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "thinking":
    default:
      return (
        <g>
          <ellipse cx="50" cy="80" rx="22" ry="13" fill="url(#atlas-mascot-body)" />
          {/* Hand to chin */}
          <path
            d="M62 60 Q56 52 50 50"
            stroke="var(--accent-progress-deep)"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          {/* Three thought dots above */}
          <circle cx="76" cy="22" r="2.2" fill="var(--accent-thinking)" opacity="0.45" />
          <circle cx="83" cy="16" r="2.6" fill="var(--accent-thinking)" opacity="0.7" />
          <circle cx="91" cy="10" r="3.2" fill="var(--accent-thinking)" />
        </g>
      );
  }
}

/* ── Head ─────────────────────────────────────────────────────────── */

function PoseHead({ pose }: { pose: MascotPose }) {
  const tilt =
    pose === "thinking"
      ? "rotate(-6 50 36)"
      : pose === "lost"
        ? "rotate(8 50 36)"
        : undefined;

  return (
    <g transform={tilt}>
      {/* Round head */}
      <circle
        cx="50"
        cy="36"
        r="20"
        fill="url(#atlas-mascot-head)"
        stroke="color-mix(in oklab, var(--accent-summit) 45%, transparent)"
        strokeWidth="0.8"
      />
      {/* Subtle blush */}
      <ellipse cx="38" cy="42" rx="3" ry="2" fill="var(--accent-momentum)" opacity="0.30" />
      <ellipse cx="62" cy="42" rx="3" ry="2" fill="var(--accent-momentum)" opacity="0.30" />
      {/* Eyes — crescent for thinking/focused, dot otherwise */}
      <Eyes pose={pose} />
      {/* Mouth */}
      <Mouth pose={pose} />
    </g>
  );
}

function Eyes({ pose }: { pose: MascotPose }) {
  if (pose === "thinking" || pose === "focused") {
    return (
      <g fill="none" stroke="var(--ink-strong)" strokeWidth="2.2" strokeLinecap="round">
        <path d="M40 36 Q43 33 46 36" />
        <path d="M54 36 Q57 33 60 36" />
      </g>
    );
  }
  if (pose === "celebrating" || pose === "summit-flag") {
    return (
      <g fill="none" stroke="var(--ink-strong)" strokeWidth="2.2" strokeLinecap="round">
        <path d="M40 36 Q43 39 46 36" />
        <path d="M54 36 Q57 39 60 36" />
      </g>
    );
  }
  return (
    <g fill="var(--ink-strong)">
      <circle cx="43" cy="36" r="2.2" />
      <circle cx="57" cy="36" r="2.2" />
    </g>
  );
}

function Mouth({ pose }: { pose: MascotPose }) {
  switch (pose) {
    case "celebrating":
    case "summit-flag":
    case "encouraging":
    case "waving":
      return (
        <path
          d="M44 46 Q50 52 56 46"
          fill="none"
          stroke="var(--ink-strong)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case "lost":
      return (
        <path
          d="M44 49 Q50 47 56 49"
          fill="none"
          stroke="var(--ink-strong)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case "focused":
    case "climbing":
      return (
        <line
          x1="46"
          y1="48"
          x2="54"
          y2="48"
          stroke="var(--ink-strong)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case "thinking":
    default:
      return (
        <path
          d="M45 48 Q50 50 55 48"
          fill="none"
          stroke="var(--ink-strong)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      );
  }
}

/* ── Accessories ──────────────────────────────────────────────────── */

function Accessory({
  kind,
  pose,
}: {
  kind: NonNullable<MascotAccessory>;
  pose: MascotPose;
}) {
  const tilt =
    pose === "thinking"
      ? "rotate(-6 50 36)"
      : pose === "lost"
        ? "rotate(8 50 36)"
        : undefined;
  if (kind === "graduation-cap") {
    return (
      <g transform={tilt}>
        <path d="M30 22 L50 14 L70 22 L50 30 Z" fill="var(--ink-strong)" />
        <rect x="48" y="22" width="4" height="8" fill="var(--ink-strong)" />
        <path d="M52 24 L66 28" stroke="var(--accent-momentum)" strokeWidth="1.2" />
        <circle cx="66" cy="28" r="1.6" fill="var(--accent-momentum)" />
      </g>
    );
  }
  if (kind === "pointer") {
    return (
      <g>
        <rect x="86" y="56" width="3" height="22" rx="1.2" fill="var(--ink-strong)" />
        <circle cx="87.5" cy="56" r="2" fill="var(--accent-summit)" />
      </g>
    );
  }
  if (kind === "magnifier") {
    return (
      <g>
        <circle
          cx="78"
          cy="58"
          r="9"
          fill="none"
          stroke="var(--ink-strong)"
          strokeWidth="2.2"
        />
        <circle cx="78" cy="58" r="6" fill="var(--accent-thinking-soft)" opacity="0.6" />
        <line
          x1="84"
          y1="64"
          x2="92"
          y2="72"
          stroke="var(--ink-strong)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return null;
}

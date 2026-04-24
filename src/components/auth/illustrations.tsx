/**
 * Inline SVG illustrations used above the form card on each auth page.
 * Keeps the auth pages themselves short and the visual language consistent.
 *
 * Each illustration is ~112×112, uses the teal/blue brand palette, and
 * centers around a single glyph (shield, envelope, padlock, etc.).
 */

import { cn } from "@/lib/utils";

type IllustrationProps = {
  className?: string;
};

const WRAP = "relative h-28 w-28 flex items-center justify-center";

function OrbBackground() {
  return (
    <>
      <div className="absolute inset-0 rounded-[32%] bg-gradient-to-br from-teal-200/70 via-blue-200/60 to-blue-300/40 dark:from-teal-500/30 dark:via-blue-600/25 dark:to-blue-700/20 blur-[2px]" />
      <div className="absolute inset-4 rounded-full bg-gradient-to-br from-white/90 to-white/40 dark:from-white/10 dark:to-white/5 backdrop-blur-sm ring-1 ring-white/50 dark:ring-white/10" />
    </>
  );
}

export function ShieldIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 h-14 w-14 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="shield-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#36BBC7" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        <path
          d="M32 6l20 7v14c0 13-8.5 22-20 25C20.5 49 12 40 12 27V13l20-7z"
          fill="url(#shield-g)"
        />
        <path
          d="M22 32l7 7 13-13"
          stroke="#fff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function GradCapIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 h-14 w-14 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="cap-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#36BBC7" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        <path d="M32 14L6 26l26 12 26-12-26-12z" fill="url(#cap-g)" />
        <path
          d="M16 32v9c0 3.3 7.2 7 16 7s16-3.7 16-7v-9"
          stroke="#0047AB"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="56" cy="28" r="2.5" fill="#0047AB" />
        <path
          d="M56 30v8"
          stroke="#0047AB"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M54 38c0 2 1 3 2 3s2-1 2-3"
          stroke="#17A2B8"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  );
}

export function EnvelopeIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 h-14 w-14 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="env-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#4D8AF8" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        <rect
          x="8"
          y="16"
          width="48"
          height="34"
          rx="4"
          fill="url(#env-g)"
        />
        <path
          d="M8 20l24 16 24-16"
          stroke="#fff"
          strokeWidth="2.5"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cx="50" cy="46" r="9" fill="#16A34A" />
        <path
          d="M46 46l3 3 6-6"
          stroke="#fff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function PadlockIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 h-14 w-14 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="lock-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#36BBC7" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        <path
          d="M20 28v-6a12 12 0 0124 0v6"
          stroke="#0047AB"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
        <rect
          x="12"
          y="28"
          width="40"
          height="28"
          rx="5"
          fill="url(#lock-g)"
        />
        <circle cx="32" cy="40" r="3.5" fill="#fff" />
        <path
          d="M32 40v6"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function KeyIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 h-14 w-14 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="key-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#36BBC7" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        <circle
          cx="22"
          cy="32"
          r="12"
          stroke="url(#key-g)"
          strokeWidth="5"
          fill="none"
        />
        <path
          d="M34 32h22"
          stroke="url(#key-g)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M48 32v7M54 32v5"
          stroke="url(#key-g)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="22" cy="32" r="3.5" fill="#0047AB" />
      </svg>
    </div>
  );
}

export function RocketIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, "h-32 w-32", className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 80 80"
        className="relative z-10 h-20 w-20 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="rocket-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#4D8AF8" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
          <linearGradient id="flame-g" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#DC2626" />
          </linearGradient>
        </defs>
        <path
          d="M40 8c10 4 18 14 18 28l-6 8H28l-6-8c0-14 8-24 18-28z"
          fill="url(#rocket-g)"
        />
        <circle cx="40" cy="30" r="6" fill="#E8F8FB" />
        <circle cx="40" cy="30" r="3" fill="#0047AB" />
        <path
          d="M28 44l-8 12 8-2 2 8 10-18"
          fill="#17A2B8"
          opacity="0.85"
        />
        <path
          d="M52 44l8 12-8-2-2 8-10-18"
          fill="#17A2B8"
          opacity="0.85"
        />
        <path
          d="M34 56l2 10-4-2-2 6-2-8z"
          fill="url(#flame-g)"
          opacity="0.9"
        />
        <path
          d="M46 56l2 8-2-6-4 2 2-10z"
          fill="url(#flame-g)"
          opacity="0.9"
        />
      </svg>
    </div>
  );
}

export function SatelliteIllustration({ className }: IllustrationProps) {
  return (
    <div className={cn(WRAP, "h-36 w-36", className)}>
      <OrbBackground />
      <svg
        viewBox="0 0 96 96"
        className="relative z-10 h-24 w-24 drop-shadow-md"
        fill="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="sat-g" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#36BBC7" />
            <stop offset="100%" stopColor="#0047AB" />
          </linearGradient>
        </defs>
        {/* Dish */}
        <path
          d="M20 66c0-14 12-26 26-26s26 12 26 26H20z"
          fill="url(#sat-g)"
        />
        <path
          d="M46 40l-4-22"
          stroke="#0047AB"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <rect
          x="40"
          y="14"
          width="10"
          height="8"
          rx="2"
          fill="#0047AB"
        />
        {/* Broken-connection X */}
        <circle cx="74" cy="22" r="9" fill="#DC2626" />
        <path
          d="M70 18l8 8M78 18l-8 8"
          stroke="#fff"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Waves (muted) */}
        <path
          d="M56 34c4-4 10-4 14 0"
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
        <path
          d="M52 30c6-6 14-6 20 0"
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

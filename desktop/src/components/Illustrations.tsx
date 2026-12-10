import React from 'react';

/**
 * WorkingTable brand mark — "book & pen".
 * A terracotta tile with a cream, hand-drawn open book and a pen writing on it.
 * Kept in sync with desktop/assets/logo.svg (used for app / tray / extension icons).
 */
export const LogoMark: React.FC<{ size?: number; className?: string }> = ({
  size = 32,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    className={className}
    role="img"
    aria-label="WorkingTable"
  >
    <rect width="64" height="64" rx="16" fill="#D97757" />
    <g fill="none" stroke="#FBF5EC" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 23.5c6.5-3.2 13.5-3.2 21 0.8V47c-7.5-3.8-14.5-3.8-21-0.6Z" />
      <path d="M32 24.3c7.5-4 14.5-4 21-0.8v22.9c-6.5-3.2-13.5-3.2-21 0.6" />
      <path d="M17 31.5c3.2-1 6.4-0.8 9.5 0.4M17 37c3.2-1 6.4-0.8 9.5 0.4" strokeWidth="2.2" opacity="0.7" />
      <path d="M36 37.6c1.4-1.5 2.6 0.4 3.8-0.9" strokeWidth="2.2" />
    </g>
    {/* pen with clay knockout outline */}
    <g strokeLinejoin="round">
      <path
        d="M41.6 34.4 L46.4 30 L56 13.6 L51.2 10.8 L41.6 27.2 Z"
        fill="#FBF5EC"
        stroke="#D97757"
        strokeWidth="3.4"
      />
      <path d="M41.6 34.4 L46.4 30 L56 13.6 L51.2 10.8 L41.6 27.2 Z" fill="#FBF5EC" />
      <path d="M46.4 30 L41.6 27.2" stroke="#D97757" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  </svg>
);

type IllustrationProps = { className?: string; animate?: boolean };

const strokeProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Hero illustration: a quiet desk with lamp, books and a warm cup. */
export const DeskIllustration: React.FC<IllustrationProps & { night?: boolean }> = ({
  className = '',
  animate = true,
  night = false,
}) => (
  <svg viewBox="0 0 220 140" className={className} aria-hidden="true">
    {/* organic warm blobs */}
    <path
      d="M38 104c-14-20 4-52 34-60 30-9 48 6 70 2s44 8 44 34-24 40-62 40-72 4-86-16Z"
      fill="var(--accent)"
      opacity="0.14"
    />
    {night ? (
      <path d="M182 26a12 12 0 1 1-13-13 9.5 9.5 0 0 0 13 13Z" fill="#C8913A" opacity="0.55" />
    ) : (
      <circle cx="176" cy="24" r="10" fill="#C8913A" opacity="0.45" />
    )}
    <g className={animate ? 'wt-draw' : ''} {...strokeProps}>
      {/* desk line */}
      <path pathLength={1} d="M22 118c40-2 130-2 178 0" />
      {/* lamp */}
      <path pathLength={1} d="M60 118h22M71 118V92l-14-22 22-16" />
      <path pathLength={1} d="M76 50c6-6 18-6 22 2l-14 10c-6-2-9-7-8-12Z" />
      {/* books */}
      <path pathLength={1} d="M104 118v-14h46v14M108 104V92h40v12M112 92V82h30v10" />
      {/* cup */}
      <path pathLength={1} d="M164 118c-4 0-6-3-6-6v-14h20v14c0 3-2 6-6 6Z M178 101c6 0 6 9 0 9" />
      <path pathLength={1} d="M164 90c-2-4 2-6 0-10M171 90c-2-4 2-6 0-10" />
    </g>
    {/* lamp glow */}
    <path d="M86 62l-10 40h40Z" fill="#C8913A" opacity="0.12" />
  </svg>
);

/** Empty state: checklist paper with pencil and a small sprout. */
export const EmptyTasksIllustration: React.FC<IllustrationProps> = ({
  className = '',
  animate = true,
}) => (
  <svg viewBox="0 0 160 120" className={className} aria-hidden="true">
    <path
      d="M30 86c-8-22 10-48 40-54s52 8 58 28-10 40-44 42-46 6-54-16Z"
      fill="var(--accent)"
      opacity="0.13"
    />
    <g className={animate ? 'wt-draw' : ''} {...strokeProps}>
      <path pathLength={1} d="M52 22h48l8 8v66H52Z" />
      <path pathLength={1} d="M62 42l4 4 7-8M80 42h18M62 60l4 4 7-8M80 60h18M62 78h4M80 78h12" />
      <path pathLength={1} d="M118 30l10 10-26 30-12 3 3-12Z" />
      <path pathLength={1} d="M28 102c8-1 12-6 12-14 0 8 5 12 12 13M40 88c-2-6 1-10 6-12" />
    </g>
  </svg>
);

/** Empty state: a screen with a play mark and a steaming cup. */
export const EmptyCoursesIllustration: React.FC<IllustrationProps> = ({
  className = '',
  animate = true,
}) => (
  <svg viewBox="0 0 160 120" className={className} aria-hidden="true">
    <path
      d="M26 80c-6-24 16-46 46-50s56 10 58 32-18 38-50 40-48 2-54-22Z"
      fill="#7D9A78"
      opacity="0.14"
    />
    <g className={animate ? 'wt-draw' : ''} {...strokeProps}>
      <path pathLength={1} d="M36 30h80c3 0 5 2 5 5v46c0 3-2 5-5 5H36c-3 0-5-2-5-5V35c0-3 2-5 5-5Z" />
      <path pathLength={1} d="M68 46v24l20-12Z" />
      <path pathLength={1} d="M60 98h32M76 86v12" />
      <path pathLength={1} d="M126 100c-3 0-5-2-5-5v-9h15v9c0 3-2 5-5 5ZM136 89c4 0 4 6 0 6" />
      <path pathLength={1} d="M126 80c-1-3 1-4 0-7M131 80c-1-3 1-4 0-7" />
    </g>
  </svg>
);

/** Sync illustration: two softly connected nodes. */
export const SyncIllustration: React.FC<IllustrationProps> = ({
  className = '',
  animate = true,
}) => (
  <svg viewBox="0 0 160 90" className={className} aria-hidden="true">
    <ellipse cx="80" cy="50" rx="66" ry="30" fill="var(--accent)" opacity="0.1" />
    <g className={animate ? 'wt-draw' : ''} {...strokeProps}>
      <path pathLength={1} d="M22 34h30c2 0 4 2 4 4v20c0 2-2 4-4 4H22c-2 0-4-2-4-4V38c0-2 2-4 4-4ZM28 70h18M37 62v8" />
      <path pathLength={1} d="M110 30h32c2 0 4 2 4 4v26H106V34c0-2 2-4 4-4ZM100 60h52" />
    </g>
    <g {...strokeProps} strokeDasharray="2 4" opacity="0.8">
      <path d="M58 44c14-14 32-14 44-4" />
      <path d="M102 56c-14 14-32 14-44 4" />
    </g>
    <circle cx="80" cy="34" r="3" fill="var(--accent)" />
    <circle cx="80" cy="66" r="3" fill="#7D9A78" />
  </svg>
);

/** Course cover fallback — warm abstract tile with a hand-drawn play mark. */
export const CoverArt: React.FC<{ seed?: string; className?: string; label?: string }> = ({
  seed = '',
  className = '',
  label,
}) => {
  const palettes = [
    ['#F6E0D5', '#D97757'],
    ['#F3E5C8', '#C8913A'],
    ['#E0E8DE', '#7D9A78'],
    ['#DCE5EC', '#6B8CA6'],
    ['#E5E1EE', '#8E82A8'],
  ];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const [bg, fg] = palettes[h % palettes.length];
  return (
    <div
      className={`relative overflow-hidden dark:brightness-[0.82] dark:saturate-[0.85] ${className}`}
      style={{ background: bg }}
    >
      <svg viewBox="0 0 160 100" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M-10 80c30-30 60 10 90-20s60-10 90-30v80H-10Z" fill={fg} opacity="0.18" />
        <circle cx="128" cy="24" r="14" fill={fg} opacity="0.22" />
        <path
          d="M70 36v28l24-14Z"
          fill="none"
          stroke={fg}
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      {label && (
        <span className="absolute bottom-1.5 left-2 text-[10px] font-medium" style={{ color: fg }}>
          {label}
        </span>
      )}
    </div>
  );
};

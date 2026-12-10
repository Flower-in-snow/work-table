import React from 'react';

/** Soft organic colour blobs + paper grain behind the main content. */
export const Atmosphere: React.FC = () => (
  <div className="wt-atmosphere" aria-hidden="true">
    <div
      className="wt-blob"
      style={{ width: 420, height: 380, top: -140, right: -80, background: 'var(--blob-a)' }}
    />
    <div
      className="wt-blob"
      style={{
        width: 360,
        height: 320,
        bottom: -160,
        left: '18%',
        background: 'var(--blob-b)',
        animationDelay: '-9s',
        animationDuration: '34s',
      }}
    />
    <div
      className="wt-blob"
      style={{
        width: 280,
        height: 260,
        top: '38%',
        right: '-6%',
        background: 'var(--blob-c)',
        animationDelay: '-17s',
        animationDuration: '40s',
      }}
    />
    <div className="wt-grain" />
  </div>
);

/** Shared page header: serif title, quiet subtitle, optional illustration + actions. */
export const PageHeader: React.FC<{
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  illustration?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ eyebrow, title, subtitle, illustration, actions }) => (
  <div className="shrink-0 flex flex-wrap items-end justify-between gap-4">
    <div className="flex items-end gap-4 min-w-0">
      {illustration && (
        <div className="hidden md:block w-24 h-16 shrink-0 text-[var(--text-secondary)]">{illustration}</div>
      )}
      <div className="min-w-0">
        {eyebrow && <div className="wt-eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="wt-title text-[28px] leading-tight">{title}</h1>
        {subtitle && <p className="text-[13px] text-[var(--text-muted)] mt-1.5">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </div>
);

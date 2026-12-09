import React from 'react';
import { Image, Sparkles } from 'lucide-react';

interface VisualPlaceholderProps {
  variant: 'empty' | 'cover';
  slot: string;
  label?: string;
  className?: string;
}

export const VisualPlaceholder: React.FC<VisualPlaceholderProps> = ({
  variant,
  slot,
  label,
  className = '',
}) => {
  if (variant === 'cover') {
    return (
      <div
        data-polish-slot={slot}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-muted)] select-none ${className}`}
      >
        <Image className="w-5 h-5 opacity-60" />
        <span className="text-[10px] mt-1">{label ?? '封面占位'}</span>
      </div>
    );
  }

  return (
    <div
      data-polish-slot={slot}
      className={`mx-auto mb-3 w-14 h-14 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-muted)] flex items-center justify-center text-[var(--text-muted)] select-none ${className}`}
      title="视觉插画占位"
    >
      <Sparkles className="w-5 h-5 opacity-60" />
    </div>
  );
};

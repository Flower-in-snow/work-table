import React from 'react';
import { CoverArt, EmptyCoursesIllustration, EmptyTasksIllustration } from './Illustrations.js';

interface VisualPlaceholderProps {
  variant: 'empty' | 'cover';
  slot: string;
  label?: string;
  className?: string;
  /** Used to pick a stable cover palette. */
  seed?: string;
}

export const VisualPlaceholder: React.FC<VisualPlaceholderProps> = ({
  variant,
  slot,
  label,
  className = '',
  seed,
}) => {
  if (variant === 'cover') {
    return (
      <div data-polish-slot={slot} className={`select-none overflow-hidden ${className}`}>
        <CoverArt seed={seed ?? label ?? slot} className="w-full h-full" />
      </div>
    );
  }

  const Illustration = slot.includes('bilibili') ? EmptyCoursesIllustration : EmptyTasksIllustration;
  return (
    <div
      data-polish-slot={slot}
      className={`mx-auto mb-4 w-40 h-28 text-[var(--text-secondary)] select-none ${className}`}
      aria-hidden="true"
    >
      <Illustration className="w-full h-full" />
    </div>
  );
};

import React from 'react';
import { motion } from 'motion/react';

interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  disabled = false,
  label,
  onChange,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-soft)] disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--accent-strong)] justify-end' : 'bg-[var(--border-strong)] justify-start'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        className="pointer-events-none inline-block h-5 w-5 rounded-full bg-[#fffaf5] shadow-[0_1px_3px_rgba(60,40,20,0.25)]"
      />
    </button>
  );
};

import React, { useEffect, useRef } from 'react';
import { animate, motion, useInView, useMotionValue, useReducedMotion, type Variants } from 'motion/react';

/** Gentle ease used across the app — slow out, no bounce. */
export const EASE_GENTLE = [0.22, 1, 0.36, 1] as const;

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE_GENTLE } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.22, ease: 'easeIn' } },
};

export const staggerParent: Variants = {
  initial: {},
  animate: { transition: { staggerChildren: 0.05, delayChildren: 0.06 } },
};

export const staggerChild: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_GENTLE } },
};

/** Fade + rise wrapper for page sections. */
export const Reveal: React.FC<
  React.PropsWithChildren<{ delay?: number; className?: string; y?: number }>
> = ({ children, delay = 0, className = '', y = 12 }) => (
  <motion.div
    className={className}
    initial={{ opacity: 0, y }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.6, ease: EASE_GENTLE, delay }}
  >
    {children}
  </motion.div>
);

/** Rolling number counter for KPI figures. */
export const AnimatedNumber: React.FC<{ value: number; className?: string; duration?: number }> = ({
  value,
  className = '',
  duration = 1.1,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const mv = useMotionValue(0);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      mv.set(value);
      if (ref.current) ref.current.textContent = String(value);
      return;
    }
    const controls = animate(mv, value, {
      duration,
      ease: EASE_GENTLE,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = String(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [value, inView, reduce, duration, mv]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      0
    </span>
  );
};

/** Animated check mark that draws itself when `checked` flips on. */
export const DrawCheck: React.FC<{ checked: boolean; size?: number; className?: string }> = ({
  checked,
  size = 18,
  className = '',
}) => (
  <span
    className={`relative inline-flex items-center justify-center rounded-full border transition-colors duration-300 ${
      checked
        ? 'bg-sage-500 border-sage-500 text-white'
        : 'border-[var(--border-strong)] text-transparent hover:border-[var(--accent)]'
    } ${className}`}
    style={{ width: size, height: size }}
  >
    <svg viewBox="0 0 24 24" width={size * 0.66} height={size * 0.66} fill="none" aria-hidden="true">
      <motion.path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
        transition={{ duration: 0.4, ease: EASE_GENTLE }}
      />
    </svg>
  </span>
);

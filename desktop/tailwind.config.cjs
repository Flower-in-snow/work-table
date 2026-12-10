/** @type {import('tailwindcss').Config} */
const palette = require('./theme/palette.cjs');

module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ...palette,
        accent: {
          DEFAULT: 'var(--accent)',
          strong: 'var(--accent-strong)',
          soft: 'var(--accent-soft)',
          ink: 'var(--accent-ink)',
        },
      },
      fontFamily: {
        sans: [
          '"Inter"',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
        serif: [
          '"Source Serif 4"',
          '"Noto Serif SC"',
          '"Songti SC"',
          'STSong',
          'serif',
        ],
        mono: ['ui-monospace', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      borderRadius: {
        '4xl': '2rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(60, 40, 20, 0.04), 0 4px 16px -6px rgba(60, 40, 20, 0.08)',
        lift: '0 2px 4px rgba(60, 40, 20, 0.05), 0 12px 32px -10px rgba(60, 40, 20, 0.18)',
      },
      transitionTimingFunction: {
        gentle: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};

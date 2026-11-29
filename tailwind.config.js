/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#111418', 2: '#2A2F36', 3: '#5B626B', 4: '#8A9099' },
        paper: { DEFAULT: '#FAFAF8', 2: '#F3F3F0' },
        line: { DEFAULT: '#E4E4E0', 2: '#D2D2CC' },
        accent: { DEFAULT: '#1F4FFF', ink: '#1838C4', soft: '#EEF2FF' },
        ok: { DEFAULT: '#127A4B', soft: '#EAF6EF' },
        bad: { DEFAULT: '#B42318', soft: '#FDEFEC' },
        warn: { DEFAULT: '#A15C07', soft: '#FDF4E6' },
      },
      fontFamily: {
        sans: ['Inter', '"Segoe UI"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'ui-monospace', 'monospace'],
      },
      boxShadow: { card: '0 1px 0 rgba(17,20,24,0.04)', pop: '0 12px 32px -8px rgba(17,20,24,0.18)' },
    },
  },
  plugins: [],
};

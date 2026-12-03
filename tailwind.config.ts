import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Seat states. Each is ALSO distinguished by border style and glyph,
        // so colour is never the only channel carrying meaning.
        seat: {
          available: '#e2e8f0',
          availableBorder: '#64748b',
          selected: '#0f766e',
          selectedBorder: '#134e4a',
          recommended: '#b45309',
          booked: '#475569',
          held: '#cbd5e1',
        },
        category: {
          standard: '#2563eb',
          premium: '#7c3aed',
          recliner: '#c2410c',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;

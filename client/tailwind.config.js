/**
 * Дизайн-токены Tailwind. Сами значения цветов живут в CSS-переменных
 * (src/index.css), поэтому тёмная тема переключается классом .dark на <html>.
 * Подключается в index.css через директиву @config (Tailwind v4).
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        text: 'var(--text)',
        muted: 'var(--text-muted)',
        debit: 'var(--debit)',
        credit: 'var(--credit)',
        brand: 'var(--brand)',
        success: 'var(--success)',
        error: 'var(--error)',
        warning: 'var(--warning)',
        border: 'var(--border)',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        h1: ['32px', { lineHeight: '40px', fontWeight: '700' }],
        h2: ['24px', { lineHeight: '32px', fontWeight: '600' }],
        body: ['16px', { lineHeight: '24px', fontWeight: '400' }],
        small: ['14px', { lineHeight: '20px', fontWeight: '500' }],
        money: ['16px', { lineHeight: '24px', fontWeight: '500' }],
      },
      borderRadius: {
        btn: '8px',
        card: '12px',
        modal: '16px',
      },
      transitionTimingFunction: {
        ui: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      transitionDuration: {
        DEFAULT: '200ms',
      },
    },
  },
  plugins: [],
};

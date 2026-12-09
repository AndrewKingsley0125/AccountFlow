/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          950: '#0B1530',
          900: '#0F1D40',
          800: '#14254F',
          700: '#1B3063',
          600: '#243C78',
          500: '#30498A',
        },
        brand: {
          50: '#EEF4FF',
          100: '#DCE7FE',
          200: '#BBD0FD',
          300: '#8DB1FB',
          400: '#5B8AF6',
          500: '#3469EE',
          600: '#1D57E0',
          700: '#1846BD',
          800: '#1A3C98',
          900: '#1B3778',
        },
        canvas: '#F6F8FC',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.06)',
        lift: '0 12px 28px -8px rgba(16, 24, 40, 0.22), 0 4px 10px -4px rgba(16, 24, 40, 0.12)',
        drawer: '-12px 0 32px -12px rgba(16, 24, 40, 0.18)',
      },
      borderRadius: { xl: '0.75rem', '2xl': '1rem' },
      keyframes: {
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        'slide-in-left': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(0)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(.97)' }, to: { opacity: '1', transform: 'scale(1)' } },
      },
      animation: {
        'slide-in-right': 'slide-in-right .22s cubic-bezier(.2,.8,.2,1)',
        'fade-in': 'fade-in .15s ease-out',
        'scale-in': 'scale-in .16s ease-out',
      },
    },
  },
  plugins: [],
};

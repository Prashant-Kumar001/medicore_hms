/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      colors: {
        brand: { 50: '#effdfa', 100: '#c9f7ee', 200: '#94eddd', 300: '#58dac9', 400: '#2bc0b2', 500: '#12a499', 600: '#0b837d', 700: '#0d6965', 800: '#0f5352', 900: '#0f4544' },
        ink: { 50: '#f6f8fa', 100: '#eaeff3', 200: '#d3dce4', 300: '#aebdcb', 400: '#7f93a6', 500: '#5d7387', 600: '#485a6b', 700: '#3a4955', 800: '#27323c', 900: '#141c24' },
      },
      boxShadow: { card: '0 1px 2px rgba(20,28,36,.04), 0 4px 16px -4px rgba(20,28,36,.07)' },
    },
  },
  plugins: [],
};

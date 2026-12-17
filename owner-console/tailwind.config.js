/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        slate: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
        },
        // Procurement module palette (same values as the ERP's tailwind.config.js)
        page: '#f1f0fb',
        ink: {
          50: '#f8f7fd', 100: '#eeecf8', 200: '#dfdcf0', 300: '#c1bed8', 400: '#8e8bab', 500: '#68668a',
          600: '#504e70', 700: '#3b3a58', 800: '#282a42', 900: '#1a1c2f',
        },
        iris: {
          50: '#f3f1ff', 100: '#e8e5ff', 200: '#d3cdff', 300: '#b3a9fb', 400: '#9288f5', 500: '#7164ea',
          600: '#5546e0', 700: '#4536c4', 800: '#382d9c', 900: '#2c2577',
        },
      }
    },
  },
  plugins: [],
}
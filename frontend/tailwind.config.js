/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Geist'", "-apple-system", "sans-serif"],
        mono: ["'Geist Mono'", "monospace"],
      },
      colors: {
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        ink: "rgb(var(--c-ink) / <alpha-value>)",
        muted: "rgb(var(--c-muted) / <alpha-value>)",
        signal: "rgb(var(--c-signal) / <alpha-value>)",
        "signal-ink": "rgb(var(--c-signal-ink) / <alpha-value>)",
        alert: "rgb(var(--c-alert) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};

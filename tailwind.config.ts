import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        lg: "0.875rem",
        md: "0.625rem",
        sm: "0.375rem",
      },
      colors: {
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        border: "hsl(var(--border) / <alpha-value>)",
        input: "hsl(var(--input) / <alpha-value>)",
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground) / <alpha-value>)",
        },
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        ring: "hsl(var(--ring) / <alpha-value>)",
        /* Design system semantic colors */
        "ds-bg": {
          base: "var(--color-bg-base)",
          sidebar: "var(--color-bg-sidebar)",
          card: "var(--color-bg-card)",
          "card-hover": "var(--color-bg-card-hover)",
          active: "var(--color-bg-active)",
          input: "var(--color-bg-input)",
          soft: "var(--color-bg-soft)",
        },
        "ds-text": {
          primary: "var(--color-text-primary)",
          secondary: "var(--color-text-secondary)",
          muted: "var(--color-text-muted)",
        },
        "ds-accent": {
          DEFAULT: "var(--color-accent)",
          dim: "var(--color-accent-dim)",
          fg: "var(--color-accent-fg)",
        },
        "ds-status": {
          green: "var(--color-status-green)",
          blue: "var(--color-status-blue)",
          yellow: "var(--color-status-yellow)",
          red: "var(--color-status-red)",
          gray: "var(--color-status-gray)",
        },
        "ds-border": {
          subtle: "var(--color-border-subtle)",
          input: "var(--color-border-input)",
          focus: "var(--color-border-focus)",
        },
        chart: {
          "1": "hsl(var(--chart-1, 19 100% 50%) / <alpha-value>)",
          "2": "hsl(var(--chart-2, 142 71% 36%) / <alpha-value>)",
          "3": "hsl(var(--chart-3, 219 88% 64%) / <alpha-value>)",
          "4": "hsl(var(--chart-4, 38 92% 50%) / <alpha-value>)",
          "5": "hsl(var(--chart-5, 0 72% 51%) / <alpha-value>)",
        },
        sidebar: {
          ring: "hsl(var(--sidebar-ring, var(--ring)) / <alpha-value>)",
          DEFAULT: "hsl(var(--sidebar, var(--background)) / <alpha-value>)",
          foreground: "hsl(var(--sidebar-foreground, var(--foreground)) / <alpha-value>)",
          border: "hsl(var(--sidebar-border, var(--border)) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-display)"],
        mono: ["var(--font-mono)"],
        display: ["var(--font-display)"],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "page-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "page-in": "page-in 300ms ease-out",
        "slide-up": "slide-up 400ms ease-out both",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;

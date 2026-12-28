/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/dm/chatLayout.ts',
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        background: "var(--listen-bg, hsl(var(--background)))",
        foreground: "var(--listen-ink, hsl(var(--foreground)))",
        card: {
          DEFAULT: "var(--listen-surface, hsl(var(--card)))",
          foreground: "var(--listen-ink, hsl(var(--card-foreground)))",
        },
        popover: {
          DEFAULT: "var(--listen-surface, hsl(var(--popover)))",
          foreground: "var(--listen-ink, hsl(var(--popover-foreground)))",
        },
        primary: {
          DEFAULT: "var(--listen-accent, hsl(var(--primary)))",
          foreground: "var(--listen-accent-ink, hsl(var(--primary-foreground)))",
        },
        secondary: {
          DEFAULT: "var(--listen-surface-2, hsl(var(--secondary)))",
          foreground: "var(--listen-ink, hsl(var(--secondary-foreground)))",
        },
        muted: {
          DEFAULT: "var(--listen-surface-2, hsl(var(--muted)))",
          foreground: "var(--listen-mute, hsl(var(--muted-foreground)))",
        },
        accent: {
          DEFAULT: "var(--listen-accent, hsl(var(--accent)))",
          foreground: "var(--listen-accent-ink, hsl(var(--accent-foreground)))",
        },
        destructive: {
          DEFAULT: "var(--listen-down, hsl(var(--destructive)))",
          foreground: "var(--listen-ink, hsl(var(--destructive-foreground)))",
        },
        border: "var(--listen-line, hsl(var(--border)))",
        input: "var(--listen-line, hsl(var(--input)))",
        ring: "var(--listen-accent, hsl(var(--ring)))",
        bg: "var(--bg)",
        surface: {
          DEFAULT: "var(--surface)",
          2: "var(--surface-2)",
        },
        line: "var(--line)",
        ink: "var(--ink)",
        mute: "var(--mute)",
        heat: "var(--heat)",
        down: "var(--down)",
        logo: "var(--listen-logo, var(--logo))",
        "accent-ink": "var(--accent-ink)",
        "accent-cta": "var(--listen-accent-cta, var(--accent))",
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        cover: "var(--radius-cover, min(28px, 22%))",
      },
      fontFamily: {
        sans: ['var(--font-figtree)', 'system-ui', 'sans-serif'],
        playfair: ['var(--font-figtree)', 'system-ui', 'sans-serif'],
        display: ['var(--font-figtree)', 'system-ui', 'sans-serif'],
      },
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
      },
      boxShadow: {
        'soft': '0 2px 8px rgba(0, 0, 0, 0.04)',
        'medium': '0 4px 16px rgba(0, 0, 0, 0.08)',
        'large': '0 8px 32px rgba(0, 0, 0, 0.12)',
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
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-in-from-bottom": {
          from: { transform: "translateY(8px)" },
          to: { transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shimmer: "shimmer 2s infinite",
        "fade-in": "fade-in 300ms ease-out forwards",
        "slide-in-from-bottom-4": "fade-in 300ms ease-out forwards, slide-in-from-bottom 300ms ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}

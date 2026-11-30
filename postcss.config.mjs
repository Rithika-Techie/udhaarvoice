// ABOUTME: Configures PostCSS with Tailwind CSS v4 plugin for production webpack builds.
// ABOUTME: Ensures @import "tailwindcss" compiles into utility classes.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;

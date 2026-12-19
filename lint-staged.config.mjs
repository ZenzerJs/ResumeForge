// ESLint v9 defaults to flat config; set this so staged files use .eslintrc.json cross-platform.
process.env.ESLINT_USE_FLAT_CONFIG = "false";

const config = {
  "*.{js,jsx,ts,tsx,mjs,cjs}": ["eslint --max-warnings=0"],
};

export default config;

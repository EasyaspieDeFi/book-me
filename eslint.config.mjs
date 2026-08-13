// eslint-config-next 16 ships native flat config, so these import directly —
// no FlatCompat/@eslint/eslintrc shim.
import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      // A leading underscore is the intentional "required by the interface,
      // unused by this implementation" marker.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  { ignores: [".next/**", "node_modules/**", "prisma/migrations/**"] },
];

export default config;

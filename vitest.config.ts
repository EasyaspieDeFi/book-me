import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("./", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": rootDir },
  },
  // Vitest 4 transforms with oxc, which defaults to the automatic JSX runtime —
  // so components that never `import React` work without extra config. (v3 and
  // earlier needed an explicit esbuild.jsx setting here; it is now ignored.)
  test: {
    environment: "node",
    globals: true,
    include: ["__tests__/**/*.test.ts", "lib/**/__tests__/**/*.test.ts"],
  },
});

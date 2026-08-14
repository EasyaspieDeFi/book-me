import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("./", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": rootDir,
      // `server-only` is a marker package whose default export throws, to stop
      // server modules being pulled into a client bundle. Node's resolver picks
      // that throwing build here, so anything importing it — the registrar
      // client, the Stripe helper, fulfilment — is untestable without this.
      // The package ships `empty.js` for exactly this purpose: it is what a
      // real server environment resolves to via the `react-server` condition.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url)
      ),
    },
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

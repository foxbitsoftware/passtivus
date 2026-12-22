import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Tests run against package sources, so they don't need a build first.
      "@passtivus/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
      "@passtivus/estimate": fileURLToPath(
        new URL("./packages/estimate/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["packages/*/src/**/*.test.ts", "tools/**/*.test.ts"],
  },
});

import { defineConfig } from "vite";

// The V2 preview is deployed beneath the existing repository Pages URL.
// Keep V2 isolated from the legacy root site until an explicit cutover.
export default defineConfig({
  base: "/mirine-namashashin/v2/",
  build: {
    outDir: "dist",
    sourcemap: false,
    emptyOutDir: true
  }
});

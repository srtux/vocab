import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the built `dist/` works both at domain root and on
  // GitHub Pages subpaths like https://<user>.github.io/<repo>/.
  base: "./",
  build: {
    outDir: "dist",
    sourcemap: true
  }
});

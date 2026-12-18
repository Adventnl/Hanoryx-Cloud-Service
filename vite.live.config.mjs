import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [{
    name: "precompress-dashboard-assets",
    generateBundle(_, bundle) {
      for (const [name, file] of Object.entries(bundle)) {
        if (!/\.(js|css)$/.test(name)) continue;
        this.emitFile({
          type: "asset",
          fileName: `${name}.gz`,
          source: gzipSync(file.type === "chunk" ? file.code : file.source),
        });
      }
    },
  }],
  build: {
    outDir: "server-dist",
    rollupOptions: { input: fileURLToPath(new URL("./live.html", import.meta.url)) },
  },
});

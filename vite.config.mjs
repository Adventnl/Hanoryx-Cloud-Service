import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => {
  const proxy = {
    "/api/v1": {
      target: process.env.HANORYX_API_ORIGIN || "https://console.hanoryx.com",
      changeOrigin: true,
    },
  };
  return {
    server: { port: 5173, strictPort: true, proxy },
    preview: { proxy },
    plugins: [
      {
        name: "precompress-dashboard-assets",
        generateBundle: {
          order: "post",
          handler(_, bundle) {
            for (const [name, file] of Object.entries(bundle)) {
              if (!/\.(js|css)$/.test(name)) continue;
              this.emitFile({
                type: "asset",
                fileName: `${name}.gz`,
                source: gzipSync(
                  file.type === "chunk" ? file.code : file.source,
                ),
              });
            }
          },
        },
      },
    ],
    build: { outDir: mode === "demo" ? "demo-dist" : "dist" },
  };
});

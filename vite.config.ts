import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue(), {
    name: "openalex-local-data",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith("/data/openalex/20261014-v2-rc2d8/") || req.url?.startsWith("/data/openalex/neighbors-20261014-v2-rc2d8/")) {
          req.url = "/.openalex-cache" + req.url;
        }
        next();
      });
    },
  }],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    // Isolate lazy modules from earlier HTML responses cached at asset URLs.
    rollupOptions: {
      output: { chunkFileNames: "assets/atlas/[name]-[hash].js" },
    },
    sourcemap: false,
    target: "es2020",
  },
});

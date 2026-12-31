import { bindings, defineConfig } from "@cloudflare/config/public";

export default defineConfig({
  worker: {
    name: "padel-replay",
    compatibilityDate: "2026-12-01",
    entrypoint: "./video-worker.mjs",
    env: { ASSETS: bindings.assets() },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "404-page",
      runWorkerFirst: ["/demo.mp4", "/footwork.mp4", "/contact.mp4"],
    },
  },
});

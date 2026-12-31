import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// Only bundle the Worker. Replace Vite's HTML entry with a build-only stub.
const stub = "virtual:static-files";
export default defineConfig({
  publicDir: false,
  build: { outDir: ".cloudflare/build", rollupOptions: { input: stub } },
  plugins: [
    {
      name: "require-built-assets",
      configureServer() {
        throw new Error("Vite dev exposes source files. Use cf build then npm run preview.");
      },
    },
    cloudflare(),
    {
      name: "static-files",
      applyToEnvironment: env => env.name === "client",
      resolveId: id => id === stub ? stub : null,
      load: id => id === stub ? "export default null" : null,
      generateBundle(_, bundle) {
        for (const [name, item] of Object.entries(bundle)) {
          if (item.type !== "chunk" || item.facadeModuleId !== stub) {
            throw new Error("Unexpected public output: " + name);
          }
          delete bundle[name];
        }
        const add = (fileName, source) => this.emitFile({ type: "asset", fileName, source });
        // Serve committed bytes only, so Cloudflare always matches the GitHub Pages copy.
        const served = ["index.html", "demo.mp4", "footwork.mp4", "replay.png", "share.jpg", "contact.mp4", "contact.jpg"];
        const dirty = execFileSync("git", ["status", "--porcelain", "--", ...served], { encoding: "utf8" });
        if (dirty.trim()) throw new Error("Commit these files before building:\n" + dirty);
        const html = readFileSync("index.html");
        const csp = html.toString().match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
        if (!csp) throw new Error("Missing page CSP");
        if (/[\r\n&]/.test(csp[1])) throw new Error("Page CSP must be one plain line with no entities");
        add("index.html", html);
        for (const file of served.slice(1)) add(file, readFileSync(file));
        // A static error document keeps misses out of the video Worker.
        add("404.html", "");
        add("_redirects", "/ /index.html 200\n");
        add("_headers", `/*
  Content-Security-Policy: ${csp[1]}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
`);
      },
    },
  ],
});

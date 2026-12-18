import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { htmlInputs, siteSeo } from "./scripts/site-seo.mjs";
import { createApiHandler } from "./api/index.mjs";

function localAdminApiPlugin() {
  let apiHandler = null;
  return {
    name: "kasikpayi-local-admin-api",
    configureServer(server) {
      apiHandler = createApiHandler();
      server.middlewares.use((req, res, next) => {
        const reqUrl = req.url || "/";
        if (reqUrl === "/kp-yonetim") {
          res.statusCode = 302;
          res.setHeader("Location", "/kp-yonetim/");
          res.end();
          return;
        }
        if (reqUrl.startsWith("/api/") || reqUrl === "/api") {
          Promise.resolve(apiHandler(req, res)).catch(next);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  build: {
    outDir: "dist/client",
    rollupOptions: {
      input: {
        ...htmlInputs,
        "qr-menu": fileURLToPath(new URL("./qr-menu/index.html", import.meta.url)),
        "kp-yonetim": fileURLToPath(new URL("./kp-yonetim/index.html", import.meta.url)),
      },
    },
  },
  appType: "mpa",
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
  },
  plugins: [localAdminApiPlugin(), siteSeo(), react()],
});

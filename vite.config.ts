import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createApi } from "./src/server/api.ts";

const APP_ROOT = import.meta.dirname;
const STUDY_HOME = resolve(process.env.STUDY_HOME ?? join(APP_ROOT, "..", "personal"));

/**
 * The local server's answers (lesson files and the tutor, src/server/api.ts), given from the development server.
 * `STUDY_CHECK=1` marks a check run: no tutor (so no Claude usage) and nothing saved in the study folder. The automated checks set it.
 */
function studyServer(): Plugin {
  return {
    name: "study-booster-server",
    configureServer(server) {
      const handle = createApi({ appRoot: APP_ROOT, studyHome: STUDY_HOME });
      server.middlewares.use((req, res, next) => { handle(req, res).then((ours) => { if (!ours) next(); }, next); });
    },
  };
}

export default defineConfig({
  plugins: [react(), studyServer()],
  server: { port: 4310, strictPort: true },
});

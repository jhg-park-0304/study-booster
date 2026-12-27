/**
 * Keeps the local server running from login on, so the installed app always has something to open. macOS only.
 *
 *   node scripts/service.ts install      register the server as a login item and start it now
 *   node scripts/service.ts uninstall    stop it and remove the login item
 *   node scripts/service.ts status       say whether it is registered and whether the server answers
 *
 * It writes one file, ~/Library/LaunchAgents/dev.study-booster.server.plist, and logs to ~/Library/Logs/study-booster.log.
 * The server runs as you, with your own Claude Code sign-in; nothing is installed system-wide.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { APP_ROOT, PORT, STUDY_HOME, URL } from "../src/server/address.ts";

const LABEL = "dev.study-booster.server";
const PLIST = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const LOG = join(homedir(), "Library", "Logs", "study-booster.log");
const DOMAIN = `gui/${userInfo().uid}`;

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const launchctl = (...args: string[]) => { try { return execFileSync("launchctl", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch { return null; } };
const which = (name: string) => { try { return execFileSync("which", [name], { encoding: "utf8" }).trim(); } catch { return null; } };

async function answers(): Promise<string | null> {
  try {
    const response = await fetch(`${URL}/api/status`, { signal: AbortSignal.timeout(2000) });
    return response.ok ? ((await response.json()) as { engine: string }).engine : null;
  } catch { return null; }
}

function plist(): string {
  const claude = which("claude");
  // The node on PATH rather than the file it resolves to: a package manager keeps that name across upgrades.
  const node = which("node") ?? process.execPath;
  // A login item starts with a bare PATH, so the folders of node and of Claude Code are written in.
  const path = [...new Set([dirname(node), ...(claude ? [dirname(claude)] : []), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])].join(":");
  const env = { PATH: path, STUDY_HOME, STUDY_PORT: String(PORT) };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(node)}</string><string>${xml(join(APP_ROOT, "src", "server", "main.ts"))}</string></array>
  <key>WorkingDirectory</key><string>${xml(APP_ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>${Object.entries(env).map(([k, v]) => `<key>${k}</key><string>${xml(v)}</string>`).join("")}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>Crashed</key><true/></dict>
  <key>StandardOutPath</key><string>${xml(LOG)}</string>
  <key>StandardErrorPath</key><string>${xml(LOG)}</string>
</dict>
</plist>
`;
}

const command = process.argv[2];
if (process.platform !== "darwin") {
  console.error("Login items are set up for macOS only. On this system, start the server yourself with `pnpm start`.");
  process.exit(1);
}

if (command === "print") {
  process.stdout.write(plist());
} else if (command === "install") {
  if (!existsSync(join(APP_ROOT, "dist", "index.html"))) { console.error("The screen has not been built yet. Run `pnpm build` first (or `pnpm app:install`, which does both)."); process.exit(1); }
  if (!which("claude")) console.warn("Claude Code (`claude`) was not found on PATH. The app will open, but the tutor stays off until it is installed and signed in.");
  mkdirSync(dirname(PLIST), { recursive: true });
  mkdirSync(dirname(LOG), { recursive: true });
  launchctl("bootout", `${DOMAIN}/${LABEL}`);
  writeFileSync(PLIST, plist());
  // Stopping a server that is running takes a moment, and loading it again before it has gone fails. So it is tried a few times.
  let loaded = false;
  for (let i = 0; i < 10 && !(loaded = launchctl("bootstrap", DOMAIN, PLIST) !== null); i++) await new Promise((r) => setTimeout(r, 500));
  if (!loaded) { console.error(`launchctl could not load ${PLIST}. See ${LOG}.`); process.exit(1); }
  let engine: string | null = null;
  for (let i = 0; i < 20 && !(engine = await answers()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!engine) { console.error(`Registered, but the server does not answer at ${URL}. See ${LOG}.`); process.exit(1); }
  console.log(`Study Booster is running at ${URL} and will start at login. Tutor: ${engine}.`);
  console.log(`To install the app: open ${URL} in Chrome and use the install button at the end of the address bar.`);
} else if (command === "uninstall") {
  launchctl("bootout", `${DOMAIN}/${LABEL}`);
  rmSync(PLIST, { force: true });
  console.log("The login item is removed and the server is stopped. If you installed the app in Chrome, remove it there yourself (chrome://apps).");
} else if (command === "status") {
  const loaded = launchctl("print", `${DOMAIN}/${LABEL}`) !== null;
  const engine = await answers();
  console.log(`login item: ${existsSync(PLIST) ? (loaded ? "registered and loaded" : "file present, not loaded") : "not registered"}`);
  console.log(`server:     ${engine ? `answers at ${URL} (tutor: ${engine})` : `no answer at ${URL}`}`);
} else {
  console.error("usage: node scripts/service.ts install | uninstall | status");
  process.exit(1);
}

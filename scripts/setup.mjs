/**
 * Sets the app up from a fresh clone: checks what it needs, installs the packages, builds the screen and registers the
 * local server as a login item. Safe to run again; it is also how an update is applied.
 *
 *   node scripts/setup.mjs                 everything
 *   node scripts/setup.mjs --check         only say what is missing; change nothing
 *   node scripts/setup.mjs --no-service    install and build, but do not register a login item
 *   node scripts/setup.mjs --home <path>   keep the study folder somewhere other than ../personal
 *
 * Plain JavaScript with nothing imported from the packages, so it runs before they are installed and on a Node too
 * old for the rest, where it can say so. It never asks for a password and installs nothing outside this folder,
 * apart from the one login item that scripts/service.ts writes.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NODE_MIN = 24;
const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.STUDY_PORT ?? 4300);
const URL = `http://localhost:${PORT}`;
/** What a study folder holds. A folder with other things in it and none of these is somebody's own folder. */
const OURS = ["learner", "books", "review", "log", "feedback", "examples", "incoming", "settings.json"];

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const unknown = args.filter((a, i) => a.startsWith("--") ? !["--check", "--no-service", "--home"].includes(a) : args[i - 1] !== "--home");
if (unknown.length > 0 || (has("--home") && !after("--home"))) {
  console.error("usage: node scripts/setup.mjs [--check] [--no-service] [--home <path>]");
  process.exit(1);
}

const given = after("--home") ?? process.env.STUDY_HOME;
const studyHome = resolve(given ?? join(APP_ROOT, "..", "personal"));
const short = (path) => path.replace(homedir(), "~");
const visible = (dir) => { try { return readdirSync(dir).filter((name) => !name.startsWith(".")); } catch { return []; } };
const out = (file, list) => { try { return execFileSync(file, list, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 }).trim(); } catch { return null; } };

const stops = [];
const notes = [];
const line = (mark, text) => console.log(`  ${mark}  ${text}`);
const ok = (text) => line("ok  ", text);
const stop = (text, fix) => { line("STOP", text); stops.push(fix); };
const note = (text, fix) => { line("note", text); notes.push(fix); };

console.log(`Study Booster setup\n  app:          ${short(APP_ROOT)}\n  study folder: ${short(studyHome)}\n`);
console.log("Checking what the app needs");

const mac = process.platform === "darwin";
if (mac) ok("macOS");
else note(`${process.platform}: only macOS has been tried`, "The login item and review notices are macOS only. On this system start the server yourself with `pnpm start`.");

const major = Number(process.versions.node.split(".")[0]);
if (major >= NODE_MIN) ok(`Node ${process.versions.node}`);
else stop(`Node ${process.versions.node} is too old`, `Install Node ${NODE_MIN} or newer (with Homebrew: \`brew install node\`), then run this again.`);

const pnpm = out("pnpm", ["--version"]);
if (pnpm) ok(`pnpm ${pnpm}`);
else stop("pnpm is not installed", "Install pnpm with `npm install -g pnpm`, then run this again.");

// The same two questions the server asks when it decides whether the tutor is on.
if (!out("claude", ["--version"])) note("Claude Code (`claude`) is not installed", "The app opens without a tutor. Install Claude Code (https://code.claude.com/docs) and sign in; nothing here needs running again.");
else {
  let signedIn = true;
  try { signedIn = JSON.parse(out("claude", ["auth", "status", "--json"]) ?? "{}").loggedIn !== false; } catch { /* a Claude Code too old to say counts as signed in */ }
  if (signedIn) ok("Claude Code, signed in");
  else note("Claude Code is installed but signed out", "Run `claude` in a terminal and sign in. The tutor turns on by itself; nothing here needs running again.");
}

if (mac) {
  if (["/Applications", join(homedir(), "Applications")].some((dir) => existsSync(join(dir, "Google Chrome.app")))) ok("Chrome");
  else note("Chrome was not found", "The app runs in any browser at the address below, but installing it as its own window was only tried in Chrome.");
}

// The study folder is made beside this repository. Cloned straight into a folder that holds other things,
// that would put the learner's records among them, so it is refused before anything is written.
const parent = dirname(APP_ROOT);
const inside = visible(studyHome);
if (existsSync(studyHome) && inside.length > 0 && !inside.some((name) => OURS.includes(name))) {
  stop(`${short(studyHome)} already holds other things`, `Pick another place for the study folder: \`node scripts/setup.mjs --home <path>\`.`);
} else if (!given && !existsSync(studyHome) && visible(parent).some((name) => name !== basename(APP_ROOT))) {
  stop(`the study folder would be made at ${short(studyHome)}, among unrelated files`,
    `Give the app a folder of its own: move this repository to ~/study-booster/app (so records go to ~/study-booster/personal) and run this again there, or name a place with \`--home <path>\`.`);
} else ok(existsSync(studyHome) ? "study folder is there and is kept as it is" : "study folder will be made on first use");

const report = () => {
  if (notes.length > 0) console.log(`\nWorth knowing\n${notes.map((n) => `  - ${n}`).join("\n")}`);
};
if (stops.length > 0) {
  console.log(`\nNothing was changed. To go on\n${stops.map((s) => `  - ${s}`).join("\n")}`);
  report();
  process.exit(1);
}
if (has("--check")) {
  console.log("\nEverything needed is here. Nothing was changed (--check).");
  report();
  process.exit(0);
}

const run = (title, file, list, env = {}) => {
  console.log(`\n${title}`);
  const done = spawnSync(file, list, { cwd: APP_ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  if (done.status !== 0) { console.error(`\nStopped: \`${[file, ...list].join(" ")}\` failed. The steps before it are done; fix this and run setup again.`); process.exit(1); }
};

run("Installing packages", "pnpm", ["install", "--frozen-lockfile"]);
run("Building the screen", "pnpm", ["build"]);

const service = mac && !has("--no-service");
// The study folder is written into the login item, so the server finds it at login without a shell around it.
if (service) run("Registering the server as a login item", process.execPath, [join(APP_ROOT, "scripts", "service.ts"), "install"], { STUDY_HOME: studyHome, STUDY_PORT: String(PORT) });

console.log("\nDone.");
if (service) console.log(`  The server is running at ${URL} and starts again at every login.`);
else console.log(`  No login item was registered. Start the server when you want it: \`${given ? `STUDY_HOME=${JSON.stringify(studyHome)} ` : ""}pnpm start\`, then open ${URL}.`);
console.log(`\nLeft for the person using it\n  1. Open ${URL} in Chrome and press the install button at the end of the address bar (or menu > Cast, save and share > Install page as app).\n  2. Answer the profile questions the app asks on first open.`);
if (service) console.log("  macOS may show a notice that a background item was added for \"node\". That is this server.");
report();

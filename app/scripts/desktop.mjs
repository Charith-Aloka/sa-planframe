// Opens the planner in a window of its own, without tabs or an address bar, until the real desktop build
// (Tauri, which needs Rust) is set up. It uses Microsoft Edge's app mode, which every Windows 11 PC has.
// The window keeps its own storage, apart from the browser, and closing it stops the planner.
// Run from the app folder: npm run desktop
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 1420;
const url = `http://localhost:${PORT}/`;

const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA]
  .filter(Boolean)
  .map((dir) => join(dir, "Microsoft", "Edge", "Application", "msedge.exe"))
  .find((path) => existsSync(path));
if (!edge) {
  console.error("Microsoft Edge was not found, so the planner cannot open in its own window. Run `npm run dev -- --open` to use it in the browser.");
  process.exit(1);
}

// Start the planner, or use the one already running on the port.
let server = null;
try {
  server = await createServer({ root, server: { port: PORT, strictPort: true }, clearScreen: false });
  await server.listen();
} catch {
  await server?.close();
  server = null;
  const page = await fetch(`http://localhost:${PORT}/`).then((r) => r.text()).catch(() => "");
  if (!page.includes("<title>SA Planframe</title>")) {
    console.error(`Port ${PORT} is used by another program. Close it and run this again.`);
    process.exit(1);
  }
  console.log(`The planner is already running on port ${PORT}; opening a window on it.`);
}

// Reuse the original profile so the app window keeps its projects and settings after the rename.
const profile = join(process.env.LOCALAPPDATA ?? root, "Nex6One Planner", "window");
const win = spawn(edge, [`--app=${url}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "--no-first-run", "--no-default-browser-check"], {
  stdio: "ignore",
});

const stop = async () => {
  await server?.close();
  process.exit(0);
};
win.on("exit", stop);
process.on("SIGINT", () => {
  win.kill();
  stop();
});

console.log("SA Planframe is open in its own window.");
console.log("Changes to the code show in the window straight away. Close the window, or press Ctrl+C here, to stop.");

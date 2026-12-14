import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Set by `tauri dev` when the app runs on another device on the network.
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  // Keep Rust errors visible in the terminal during `tauri dev`.
  clearScreen: false,
  // The desktop app loads the bundle from disk, so one large chunk is fine.
  build: { chunkSizeWarningLimit: 2000 },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
    // Prepare the app's code as soon as the server starts, while the window is still opening, so the first page load
    // does not wait for each file to be compiled in turn.
    warmup: { clientFiles: ["./src/main.tsx"] },
  },
});

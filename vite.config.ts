import { defineConfig } from "vite";

// Lowtide runs inside Toki at its own address, so every path is relative.
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1200 },
  server: { host: "127.0.0.1" },
  test: { include: ["tests/**/*.test.ts", "src/**/*.test.ts"], environment: "node" },
} as any);

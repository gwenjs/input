import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const desktopChrome = devices["Desktop Chrome"];
if (desktopChrome === undefined) throw new Error("Desktop Chrome device is absent");

const root = path.resolve(import.meta.dirname, "../..");

/** Builds the fixture, then serves it. Playwright starts them one after the other. */
const server = (port: number, physicsHz?: string, fixture = "app-jump", mode = "build") => ({
  command: `node scripts/e2e-fixture.mjs ${fixture} ${port} ${mode}`,
  cwd: root,
  url: `http://127.0.0.1:${port}/`,
  timeout: 120_000,
  reuseExistingServer: false,
  // The dev server removes what it wrote in the fixture when it stops.
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: 5_000 },
  ...(physicsHz === undefined ? {} : { env: { FIXTURE_PHYSICS_HZ: physicsHz } }),
});

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4191", trace: "retain-on-failure" },
  webServer: [
    server(4191),
    // The same game with a rate written: step-press.pw.ts.
    server(4192, "120"),
    server(4193, "0"),
    // The devices bound only in the config, built, then on the dev server: config-devices.pw.ts.
    server(4194, undefined, "app-devices"),
    server(4195, undefined, "app-devices", "dev"),
    // Two games on elements of one page: game-point.pw.ts.
    server(4196, undefined, "app-point"),
    // The first game with `touch.enabled: false`: touch-off.pw.ts.
    { ...server(4197), env: { FIXTURE_TOUCH: "false" } },
  ],
  projects: [{ name: "chromium", use: { ...desktopChrome } }],
});

/** Build a game of fixtures/ with the real gwen() plugin and serve it: `<fixture> <port>`. Run `pnpm build` first. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, preview } from "vite";

const [fixture, port] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "..");
const appRoot = resolve(root, "fixtures", fixture);
const out = mkdtempSync(join(tmpdir(), `input-${fixture}-`));
// The module is resolved from the app root like an installed package: link this package there.
const link = join(appRoot, "node_modules/@gwenjs/input");
try {
  mkdirSync(join(appRoot, "node_modules/@gwenjs"), { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(root, link, "dir");
  await build({
    root: appRoot,
    configFile: false,
    plugins: gwen(),
    logLevel: "warn",
    mode: "production",
    build: { outDir: out, emptyOutDir: true },
  });
} finally {
  rmSync(join(appRoot, "node_modules"), { recursive: true, force: true });
  rmSync(join(appRoot, ".gwen"), { recursive: true, force: true });
}

const server = await preview({
  root: appRoot,
  configFile: false,
  build: { outDir: out },
  preview: { host: "127.0.0.1", port: Number(port), strictPort: true },
});
server.printUrls();
const stop = () => {
  server.httpServer.close();
  rmSync(out, { recursive: true, force: true });
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

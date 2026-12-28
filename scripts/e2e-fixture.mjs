/**
 * Serve a game of fixtures/ with the real gwen() plugin: `<fixture> <port> [build|dev]`. `build`
 * (default) builds it for production and serves the build, `dev` runs the Vite dev server. Run
 * `pnpm build` first.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, createServer, preview } from "vite";

const [fixture, port, mode = "build"] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "..");
const appRoot = resolve(root, "fixtures", fixture);
const out = mkdtempSync(join(tmpdir(), `input-${fixture}-`));
const listen = { host: "127.0.0.1", port: Number(port), strictPort: true };
// The module is resolved from the app root like an installed package: link this package there.
const link = join(appRoot, "node_modules/@gwenjs/input");
const clean = () => {
  rmSync(join(appRoot, "node_modules"), { recursive: true, force: true });
  rmSync(join(appRoot, ".gwen"), { recursive: true, force: true });
};

async function serveBuild() {
  await build({
    root: appRoot,
    configFile: false,
    plugins: gwen(),
    logLevel: "warn",
    mode: "production",
    build: { outDir: out, emptyOutDir: true },
  });
  clean();
  return preview({ root: appRoot, configFile: false, build: { outDir: out }, preview: listen });
}

async function serveDev() {
  const dev = await createServer({
    root: appRoot,
    configFile: false,
    plugins: gwen(),
    logLevel: "warn",
    cacheDir: join(out, "cache"),
    // No pre-bundling: found on the first page, it reloads that page while the test runs.
    optimizeDeps: { noDiscovery: true },
    server: { ...listen, fs: { strict: false } },
  });
  return dev.listen();
}

let server;
try {
  mkdirSync(join(appRoot, "node_modules/@gwenjs"), { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(root, link, "dir");
  server = mode === "dev" ? await serveDev() : await serveBuild();
} catch (error) {
  clean();
  throw error;
}
server.printUrls();
// On exit, not in `stop`: the dev server has its own SIGTERM handler, which may exit first.
process.on("exit", () => {
  clean();
  rmSync(out, { recursive: true, force: true });
});
const stop = async () => {
  await server.close();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

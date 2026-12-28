/**
 * What the tests of real builds share: small games and packages in a dot directory of the root.
 * Their `node_modules/@gwenjs/input` links to this package, so they read the built `dist`.
 */
import fs from "node:fs";
import path from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, type Plugin } from "vite";

export const root = path.resolve(import.meta.dirname, "../..");
const opened: string[] = [];

/** Call in `afterAll`: removes every folder a test wrote. */
export function removeFolders(): void {
  for (const dir of opened.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

/** Writes `files` in a new folder. The repo scans of `src` and `tests` do not read it. */
export function writeFolder(files: Readonly<Record<string, string>>): string {
  const dir = fs.mkdtempSync(path.join(root, ".games-"));
  opened.push(dir);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  return dir;
}

export function linkInput(dir: string): void {
  fs.mkdirSync(path.join(dir, "node_modules", "@gwenjs"), { recursive: true });
  fs.symlinkSync(root, path.join(dir, "node_modules", "@gwenjs", "input"), "dir");
}

export interface App {
  /** The `modules` of `gwen.config.ts`, as code. `input` is the input module. */
  readonly modules?: string;
  /** Lines before the config object, and more of its fields. */
  readonly config?: string;
  readonly more?: string;
  /** Lines before the body of the one system of the game, then the body. */
  readonly imports?: string;
  readonly body?: string;
  readonly files?: Readonly<Record<string, string>>;
}

/** A game with one system. */
export function writeApp({
  modules = "",
  config = "",
  more = "",
  imports = "",
  body = "",
  files = {},
}: App): string {
  const dir = writeFolder({
    "package.json": `{ "name": "fixture-app", "private": true, "type": "module" }\n`,
    "index.html": `<!doctype html>\n<html><body><script type="module" src="/@gwenjs/gwen-entry"></script></body></html>\n`,
    "gwen.config.ts": `import input from "@gwenjs/input/module";\nvoid input;\n${config}\nexport default {\n  modules: [${modules}],\n  engine: { variant: "light", maxEntities: 64 },\n  ${more}\n};\n`,
    "src/plugins/game.ts": `import { definePlugin } from "@gwenjs/kit/plugin";\nimport { Game } from "../systems/Game";\nexport default definePlugin(() => ({ name: "fixture:game", setup: (engine) => engine.use(Game()) }));\n`,
    "src/systems/Game.ts": `import { defineSystem } from "@gwenjs/core/system";\n${imports}\n\nexport const Game = defineSystem("Game", () => {\n  ${body}\n});\n`,
    ...files,
  });
  linkInput(dir);
  return dir;
}

/** The JavaScript `gwen build` gives for the game in `dir`. */
export async function buildApp(
  dir: string,
  mode = "production",
  plugins: Plugin[] = [],
): Promise<string> {
  const result = await build({
    root: dir,
    mode,
    configFile: false,
    logLevel: "silent",
    plugins: [gwen(), ...plugins],
    build: { write: false },
  });
  const outputs = Array.isArray(result) ? result : "output" in result ? [result] : [];
  return outputs
    .flatMap((output) => output.output)
    .map((chunk) => (chunk.type === "chunk" ? chunk.code : ""))
    .join("\n");
}

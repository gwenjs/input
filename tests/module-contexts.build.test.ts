// @vitest-environment jsdom
/**
 * Ticket gwenjs/gwen#1482: input contexts declared in `input({ contexts, defaultActiveContexts })`
 * of `gwen.config.ts`. Real path: a real app build through `gwen()` (as tests/features.build.test.ts),
 * the options the generated entry passes to `InputPlugin`, a real engine (real WASM) and real DOM
 * key events. The game reads the actions of its own evaluation of the fixture, as the browser
 * bundle does. The module and the runtime of the build are the built `dist` (`pretest` builds it).
 */
import fs from "node:fs";
import path from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, type Plugin } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { InputPlugin } from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";
import { Dash, Jump, Ok } from "./fixtures/module-contexts.js";

const root = path.resolve(import.meta.dirname, "..");
const FRAME = 1 / 60;
const ENTRY = "\0/@gwenjs/gwen-entry";
let games = "";
let seq = 0;
const opened: RealEngineHandle[] = [];

beforeAll(() => {
  // A dot directory at the root: the repo scans of `src` and `tests` do not read it.
  games = fs.mkdtempSync(path.join(root, ".games-"));
});
afterAll(() => {
  fs.rmSync(games, { recursive: true, force: true });
});
afterEach(async () => {
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  if (first !== undefined) throw first;
});

/** The JSON argument of `await engine.use(<InputPlugin>(...))` in the generated entry. */
function inputOptions(entry: string): InputPluginConfig {
  const index = /import \{ InputPlugin as _gwenPlugin(\d+) \} from "@gwenjs\/input";/.exec(entry)?.[1];
  const call = `  await engine.use(_gwenPlugin${index ?? "?"}(`;
  const line = entry.split("\n").find((text) => text.startsWith(call));
  if (line === undefined) throw new Error(`no InputPlugin call in the entry:\n${entry}`);
  const options: InputPluginConfig = JSON.parse(line.slice(call.length, -"));".length));
  return options;
}

/**
 * Builds a game whose `gwen.config.ts` lists `input(<options>)` as `gwen build` does. Returns the
 * options its generated entry passes to `InputPlugin`.
 */
async function declared(options: string): Promise<InputPluginConfig> {
  seq += 1;
  const dir = path.join(games, `game-${seq}`);
  const fixture = JSON.stringify(path.join(root, "tests/fixtures/module-contexts.ts"));
  const files: Record<string, string> = {
    "package.json": `{ "name": "fixture-${seq}", "private": true, "type": "module" }\n`,
    "index.html": `<!doctype html>\n<html><body><script type="module" src="/@gwenjs/gwen-entry"></script></body></html>\n`,
    "gwen.config.ts":
      `import input from "@gwenjs/input/module";\nimport { gameplay, menu } from ${fixture};\n\n` +
      `export default {\n  modules: [input(${options})],\n  engine: { variant: "light", maxEntities: 64 },\n};\n`,
  };
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  fs.mkdirSync(path.join(dir, "node_modules", "@gwenjs"), { recursive: true });
  fs.symlinkSync(root, path.join(dir, "node_modules", "@gwenjs", "input"), "dir");
  let entry = "";
  const probe: Plugin = {
    name: "fixture:read-entry",
    enforce: "post",
    transform(code, id) {
      if (id === ENTRY) entry = code;
    },
  };
  await build({
    root: dir,
    configFile: false,
    logLevel: "silent",
    plugins: [gwen(), probe],
    build: { write: false, minify: false },
  });
  return inputOptions(entry);
}

interface Game {
  readonly input: InputService;
  readonly handle: RealEngineHandle;
  key(type: "keydown" | "keyup", code: string): void;
}

async function game(options: InputPluginConfig): Promise<Game> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const target = new EventTarget();
  await handle.engine.use(InputPlugin({ ...options, eventTarget: target }));
  await handle.engine.startExternal();
  return {
    handle,
    input: handle.engine.inject("input"),
    key: (type, code) => target.dispatchEvent(new KeyboardEvent(type, { code })),
  };
}

async function frame(g: Game): Promise<{ jump: boolean; dash: boolean; ok: boolean }> {
  await g.handle.engine.advance(FRAME);
  const player = g.input.player(0);
  return {
    jump: player.action(Jump).isPressed,
    dash: player.action(Dash).isPressed,
    ok: player.action(Ok).isPressed,
  };
}

async function loadError(options: string): Promise<string> {
  return declared(options).then(
    () => "loaded",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

describe("contexts declared in input({ contexts }) of gwen.config.ts", () => {
  it("reach the running game: gameplay active, menu registered, Space presses the game's Jump, in two games", async () => {
    const options = await declared(
      `{ contexts: [gameplay, menu], defaultActiveContexts: ["gameplay"] }`,
    );
    const seen = [];
    for (const g of [await game(options), await game(options)]) {
      const active = [...g.input.player(0).activeContexts];
      g.key("keydown", "Space");
      g.key("keydown", "Enter");
      const pressed = await frame(g);
      g.input.player(0).activateContext("menu");
      seen.push({ active, pressed, menu: [...g.input.player(0).activeContexts] });
    }
    const one = {
      active: ["gameplay"],
      pressed: { jump: true, dash: false, ok: false },
      menu: ["menu", "gameplay"],
    };
    expect(seen).toEqual([one, one]);
  });

  it("keep their interactions: ChordedWith(Jump) lets Dash fire only while Jump is held", async () => {
    const g = await game(await declared(`{ contexts: [gameplay] }`));
    g.key("keydown", "KeyD");
    const alone = (await frame(g)).dash;
    g.key("keydown", "Space");
    await frame(g);
    const chorded = (await frame(g)).dash;
    expect({ alone, chorded }).toEqual({ alone: false, chorded: true });
  });

  it("no defaultActiveContexts activates every declared context, an empty list none", async () => {
    const all = await game(await declared(`{ contexts: [gameplay, menu] }`));
    const none = await game(
      await declared(`{ contexts: [gameplay, menu], defaultActiveContexts: [] }`),
    );
    expect({
      all: [...all.input.player(0).activeContexts],
      none: [...none.input.player(0).activeContexts],
    }).toEqual({ all: ["menu", "gameplay"], none: [] });
  });
});

describe("an unknown context in defaultActiveContexts", () => {
  it("fails the config load with the field, the name received and the names expected", async () => {
    const message = await loadError(
      `{ contexts: [gameplay, menu], defaultActiveContexts: ["gameplay", "gamplay"] }`,
    );
    expect(message).toContain("modules.0.defaultActiveContexts.1");
    expect(message).toContain('"gamplay"');
    expect(message).toContain('a context name of contexts: "gameplay", "menu"');
  });

  it("fails the config load when no context is declared", async () => {
    const message = await loadError(`{ defaultActiveContexts: ["gameplay"] }`);
    expect(message).toContain("modules.0.defaultActiveContexts.0");
    expect(message).toContain("a context name of contexts: none declared");
  });

  it("fails engine.use(InputPlugin()) with CORE:PLUGIN_OPTIONS_INVALID before setup", async () => {
    const options = await declared(`{ contexts: [gameplay] }`);
    const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
    opened.push(handle);
    const plugin = InputPlugin({
      ...options,
      defaultActiveContexts: ["menu"],
      eventTarget: new EventTarget(),
    });
    const error: unknown = await handle.engine.use(plugin).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    const message = error instanceof Error ? error.message : String(error);
    expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
    expect(message).toContain(
      '"defaultActiveContexts.0" expected a context name of contexts: "gameplay", received "menu"',
    );
    expect(handle.engine.tryInject("input")).toBeUndefined();
  });
});

describe("activating a context that was never declared", () => {
  it("throws a message that names input({ contexts }) and no API that does not exist", async () => {
    const g = await game(await declared(`{ contexts: [gameplay] }`));
    let message = "";
    try {
      g.input.player(0).activateContext("vehicle");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('unregistered context "vehicle"');
    expect(message).toContain("input({ contexts })");
    expect(message).not.toContain("registerContext");
  });
});

describe("the input docs", () => {
  it("show the module only as input({ ... }) imported from @gwenjs/input/module, en and fr", () => {
    const docs = path.join(root, "docs");
    const pages = fs
      .readdirSync(docs, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".md") && !file.startsWith("node_modules"))
      .map((file) => ({ file, text: fs.readFileSync(path.join(docs, file), "utf8") }));
    const configs = pages.filter(({ text }) => text.includes("modules: ["));
    expect({
      tuple: pages.filter(({ text }) => /\[\s*['"]@gwenjs\/input['"]\s*,/.test(text)).map((p) => p.file),
      registerContext: pages.filter(({ text }) => text.includes("registerContext")).map((p) => p.file),
      noImport: configs
        .filter(({ text }) => !text.includes("import input from '@gwenjs/input/module'"))
        .map((p) => p.file),
      en: configs.some(({ file }) => !file.startsWith("fr")),
      fr: configs.some(({ file }) => file.startsWith("fr")),
    }).toEqual({ tuple: [], registerContext: [], noImport: [], en: true, fr: true });
  });
});

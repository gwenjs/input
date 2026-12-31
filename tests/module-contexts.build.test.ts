// @vitest-environment jsdom
// Ticket gwenjs/gwen#1482: `input({ contexts })` of gwen.config.ts, a real gwen() build (module
// from `dist`), the options of its generated entry, a real engine and real key events. The game
// reads its own evaluation of the fixture actions, as the browser bundle does.
import fs from "node:fs";
import path from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, type Plugin } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
} from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";
import {
  Dash,
  driving,
  flight,
  gameplay,
  Jump,
  kitMenu,
  menu,
  Ok,
} from "./fixtures/module-contexts.js";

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
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

/** The JSON argument of `await engine.use(<InputPlugin>(...))` in the generated entry. */
function inputOptions(entry: string): InputPluginConfig {
  const index = /import \{ InputPlugin as _gwenPlugin(\d+) \} from "@gwenjs\/input";/.exec(
    entry,
  )?.[1];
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
      `import input from "@gwenjs/input/module";\nimport { controls, flight, gameplay, kitMenu, menu, vehicle } from ${fixture};\n\n` +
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

/** The message of `engine.use(InputPlugin({ contexts }))`, `"used"` when it is accepted. */
async function useError(contexts: unknown): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  // From JavaScript: the types refuse a list.
  const options: InputPluginConfig = { eventTarget: new EventTarget() };
  Object.assign(options, { contexts });
  return handle.engine.use(InputPlugin(options)).then(
    () => "used",
    (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
  );
}

describe("contexts declared in input({ contexts }) of gwen.config.ts", () => {
  it("reach the running game: gameplay active, menu registered, Space presses the game's Jump, in two games", async () => {
    const options = await declared(
      `{ contexts: { gameplay, menu }, defaultActiveContexts: ["gameplay"] }`,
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
    const g = await game(await declared(`{ contexts: { gameplay } }`));
    g.key("keydown", "KeyD");
    const alone = (await frame(g)).dash;
    g.key("keydown", "Space");
    await frame(g);
    const chorded = (await frame(g)).dash;
    expect({ alone, chorded }).toEqual({ alone: false, chorded: true });
  });

  it("no defaultActiveContexts activates every declared context, an empty list none", async () => {
    const all = await game(await declared(`{ contexts: { gameplay, menu } }`));
    const none = await game(
      await declared(`{ contexts: { gameplay, menu }, defaultActiveContexts: [] }`),
    );
    expect({
      all: [...all.input.player(0).activeContexts],
      none: [...none.input.player(0).activeContexts],
    }).toEqual({ all: ["menu", "gameplay"], none: [] });
  });
});

describe("contexts by name in input({ contexts }) (gwenjs/input#59)", () => {
  it("the context of a kit and the context of the game are both registered, and the actions of both answer", async () => {
    const g = await game(await declared(`{ contexts: { menu, ...controls } }`));
    g.key("keydown", "Space");
    g.key("keydown", "Enter");
    const { jump, ok } = await frame(g);
    expect({ active: [...g.input.player(0).activeContexts], jump, ok }).toEqual({
      active: ["menu", "gameplay"],
      jump: true,
      ok: true,
    });
  });

  it("the context of defineInputSchema answers: a key, a source object, and a source with interactions", async () => {
    const g = await game(await declared(`{ contexts: { gameplay, vehicle } }`));
    const player = g.input.player(0);
    const read = async () => {
      await g.handle.engine.advance(FRAME);
      return {
        horn: player.action(driving.Horn).isPressed,
        boost: player.action(driving.Boost).isPressed,
        x: player.action(driving.Move).value.x,
      };
    };
    g.key("keydown", "KeyJ");
    g.key("keydown", "KeyO");
    g.key("keydown", "KeyB");
    const alone = await read();
    g.key("keydown", "Space");
    await read();
    const chorded = await read();
    expect({ alone, chorded }).toEqual({
      alone: { horn: true, boost: false, x: 1 },
      chorded: { horn: true, boost: true, x: 1 },
    });
  });

  it.each(["{ menu, pause: kitMenu }", "{ pause: kitMenu, menu }"])(
    "two contexts with one name fail the config load with an error that names it: %s",
    async (contexts) => {
      const message = await loadError(`{ contexts: ${contexts} }`);
      expect(message).toContain(
        '"modules.0.contexts.pause" expected one context named "menu", contexts.menu has this name',
      );
      expect(message).not.toContain('"modules.0.contexts.menu"');
    },
  );

  it("an entry that is no context fails the config load with its key, and null declares none", async () => {
    const message = await loadError(`{ contexts: { gameplay, menu: null } }`);
    expect(message).toContain(
      '"modules.0.contexts.menu" expected a context, from defineInputContext()',
    );
    expect(message).toContain("received null");
    expect(await loadError(`{ contexts: null }`)).toBe("loaded");
  });

  it("a context under a key that is not its name fails the config load with both names", async () => {
    const message = await loadError(`{ contexts: { gameplay, pause: menu } }`);
    expect(message).toContain("modules.0.contexts.pause");
    expect(message).toContain('a context named "pause", its key, received "menu"');
  });

  it("two contexts under the key of each other fail the config load, each with its key", async () => {
    const message = await loadError(`{ contexts: { menu: gameplay, gameplay: menu } }`);
    expect(message).toContain('a context named "menu", its key, received "gameplay"');
    expect(message).toContain('a context named "gameplay", its key, received "menu"');
  });

  it("a list fails the config load and the error shows the record", async () => {
    const message = await loadError(`{ contexts: [gameplay, menu] }`);
    expect(message).toContain('"modules.0.contexts" expected a record by name');
    expect(message).toContain("contexts: { menu: MenuContext }");
  });

  it("engine.use(InputPlugin()) refuses two contexts with one name", async () => {
    const message = await useError({ menu, pause: kitMenu });
    expect(message).toContain(
      '"contexts.pause" expected one context named "menu", contexts.menu has this name',
    );
    expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
  });

  it("engine.use(InputPlugin()) refuses a list, empty or not, and the error shows the record", async () => {
    expect(await useError({ menu })).toBe("used");
    for (const list of [[menu], []]) {
      const message = await useError(list);
      expect(message).toContain('"contexts" expected a record by name');
      expect(message).toContain("contexts: { menu: MenuContext }");
      expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
    }
  });
});

describe("two actions of the same name and of different types (#95)", () => {
  const refusal = (second: string, first: string, from: string, received: string) =>
    `contexts.${second}.bindings.0" expected one type for the action "Jump", ${from} in contexts.${first}: ` +
    `give one of them another name, such as "my-package:Jump", received ${received}`;

  it("fail the config load, active or not, with both types, both contexts and what to do", async () => {
    const active = `defaultActiveContexts: ["gameplay"]`;
    expect(await loadError(`{ contexts: { gameplay, flight }, ${active} }`)).toContain(
      refusal("flight", "gameplay", '"button"', '"axis1d"'),
    );
    expect(await loadError(`{ contexts: { flight, gameplay }, ${active} }`)).toContain(
      refusal("gameplay", "flight", '"axis1d"', '"button"'),
    );
  });

  it("engine.use(InputPlugin()) refuses them with CORE:PLUGIN_OPTIONS_INVALID", async () => {
    const message = await useError({ gameplay, menu, flight });
    expect(message).toContain(refusal("flight", "gameplay", '"button"', '"axis1d"'));
    expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
  });

  it("two of them in one context are refused too, once for each type and context", async () => {
    const axis = defineAction("Jump", { type: "axis1d" });
    const two = defineAction("Jump", { type: "axis2d" });
    const mixed = [bind(Jump, Keys.Space), bind(axis, Keys.W), bind(axis, Keys.Z)];
    const other = [bind(axis, Keys.W), bind(axis, Keys.Z), bind(two, GamepadStick.Left)];
    const message = await useError({
      mixed: defineInputContext("mixed", { priority: 0, bindings: mixed }),
      other: defineInputContext("other", { priority: 0, bindings: other }),
    });
    // Each one gives the type and the place of the first `Jump`, never those of the one before.
    const refused = message.matchAll(/contexts\.(\w+\.bindings\.\d)" expected one type (.*?):/g);
    const first = 'for the action "Jump", "button" in contexts.mixed';
    expect(Array.from(refused, ([, place, text]) => [place, text])).toEqual([
      ["mixed.bindings.1", first],
      ["other.bindings.0", first],
      ["other.bindings.2", first],
    ]);
  });

  it("with one type they are one action, on the keys of the active contexts", async () => {
    const other = defineAction("Jump", { type: "button" });
    const bindings = [bind(other, Keys.W)];
    const kit = defineInputContext("kit", { priority: 5, bindings });
    const g = await game({ contexts: { gameplay, kit } });
    const player = g.input.player(0);
    const press = async (code: string) => {
      g.key("keydown", code);
      await frame(g);
      const seen = [player.action(Jump).isPressed, player.action(other).isPressed];
      g.key("keyup", code);
      await frame(g);
      return [...seen, player.action(Jump).isPressed, player.action(other).isPressed];
    };
    const works = [true, true, false, false];
    expect([await press("Space"), await press("KeyW")]).toEqual([works, works]);
    player.deactivateContext("kit");
    const nothing = [false, false, false, false];
    expect([await press("Space"), await press("KeyW")]).toEqual([works, nothing]);
  });

  it("fail the config load for an entry that is no binding, with its place", async () => {
    const kit = `{ name: "kit", priority: 0, bindings: [null] }`;
    const message = await loadError(`{ contexts: { gameplay, kit: ${kit} } }`);
    expect(message).toContain(
      'contexts.kit.bindings.0" expected a binding, from bind(), with an action from defineAction(), received null',
    );
  });

  it("fail the config load for an interaction and a processor that are not one, beside a wrong key", async () => {
    const action = `{ id: "Jump", name: "Jump", type: "button" }`;
    const binding = `{ action: ${action}, source: "Q", interactions: [null], processors: [null] }`;
    const kit = `{ name: "kit", priority: 0, bindings: [${binding}] }`;
    const message = await loadError(`{ contexts: { gameplay, kit: ${kit} } }`);
    expect(message).toContain('contexts.kit.bindings.0.interactions.0" expected an interaction,');
    expect(message).toContain('contexts.kit.bindings.0.processors.0" expected a processor,');
    expect(message).toContain('write "KeyQ", received "Q"');
  });

  it.each([
    ["null", "a source, such as Keys.Space, received null"],
    [
      `{ _type: "virtual:joystick", id: "s", axis: "z" }`,
      `an axis "x" or "y" for VirtualJoystick(), received "z"`,
    ],
  ])("fail the config load for a button with the source %s (#113)", async (source, why) => {
    const action = `{ id: "Jump", name: "Jump", type: "button" }`;
    const binding = `{ action: ${action}, source: ${source}, interactions: [], processors: [] }`;
    const kit = `{ name: "kit", priority: 0, bindings: [${binding}] }`;
    const message = await loadError(`{ contexts: { gameplay, kit: ${kit} } }`);
    expect(message).toContain(`contexts.kit.bindings.0" expected ${why}`);
  });

  it("fail the config load for options of the wrong type, each with its place (#116)", async () => {
    const touch = `{ virtualJoysticks: 5, virtualButtons: [null] }`;
    const wrong = `defaultActiveContexts: "gameplay", touch: ${touch}, gyro: { smoothing: "0.5" }`;
    const message = await loadError(`{ contexts: { gameplay }, ${wrong} }`);
    for (const line of [
      'defaultActiveContexts" expected a list of context names, [] for none, received string',
      'touch.virtualJoysticks" expected a list of virtual joysticks, [] for none, received number',
      'touch.virtualButtons.0" expected a virtual button, such as {',
      '"modules.0.gyro.smoothing" expected a number, received string',
    ])
      expect(message).toContain(line);
  });

  it("fail the config load for a menu that would take a key at the start, with the line (#98)", async () => {
    const context = (name: string, priority: number, action: string) =>
      `${name}: { name: "${name}", priority: ${priority}, bindings: [{ action: { id: "${action}", name: "${action}", type: "button" }, source: "Enter", interactions: [], processors: [] }] }`;
    const contexts = `contexts: { ${context("game", 0, "Jump")}, ${context("menu", 10, "Ok")} }`;
    const message = await loadError(`{ ${contexts} }`);
    expect(message).toContain('"modules.0.defaultActiveContexts" expected the contexts that are');
    expect(message).toContain('write defaultActiveContexts: ["game"]: contexts.menu takes Enter');
    expect(await loadError(`{ ${contexts}, defaultActiveContexts: ["game"] }`)).toBe("loaded");
  });

  it("fail the config load for a binding with no list, beside a wrong key", async () => {
    const binding = `{ action: { id: "Jump", name: "Jump", type: "button" }, source: "Q" }`;
    const kit = `{ name: "kit", priority: 0, bindings: [${binding}] }`;
    const message = await loadError(`{ contexts: { gameplay, kit: ${kit} } }`);
    for (const list of ["interactions", "processors"])
      expect(message).toContain(
        `contexts.kit.bindings.0.${list}" expected a list of ${list}, [] for none, received undefined`,
      );
    expect(message).toContain('write "KeyQ", received "Q"');
  });
});

describe("an unknown context in defaultActiveContexts", () => {
  it("fails the config load with the field, the name received and the names expected", async () => {
    const message = await loadError(
      `{ contexts: { gameplay, menu }, defaultActiveContexts: ["gameplay", "gamplay"] }`,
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
    const options = await declared(`{ contexts: { gameplay } }`);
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
    const g = await game(await declared(`{ contexts: { gameplay } }`));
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
  it("show contexts by name, never as a list, en and fr and in the README", () => {
    const files = fs
      .readdirSync(path.join(root, "docs"), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".md") && !file.startsWith("node_modules"))
      .map((file) => path.join("docs", file));
    const lists = [...files, "README.md"].filter((file) =>
      /\bcontexts: \[/.test(fs.readFileSync(path.join(root, file), "utf8")),
    );
    expect(lists).toEqual([]);
  });

  it("show the module only as input({ ... }) imported from @gwenjs/input/module, en and fr", () => {
    const docs = path.join(root, "docs");
    const pages = fs
      .readdirSync(docs, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".md") && !file.startsWith("node_modules"))
      .map((file) => ({ file, text: fs.readFileSync(path.join(docs, file), "utf8") }));
    const configs = pages.filter(({ text }) => text.includes("modules: ["));
    expect({
      tuple: pages
        .filter(({ text }) => /\[\s*['"]@gwenjs\/input['"]\s*,/.test(text))
        .map((p) => p.file),
      registerContext: pages
        .filter(({ text }) => text.includes("registerContext"))
        .map((p) => p.file),
      noImport: configs
        .filter(({ text }) => !text.includes("import input from '@gwenjs/input/module'"))
        .map((p) => p.file),
      en: configs.some(({ file }) => !file.startsWith("fr")),
      fr: configs.some(({ file }) => file.startsWith("fr")),
    }).toEqual({ tuple: [], registerContext: [], noImport: [], en: true, fr: true });
  });
});

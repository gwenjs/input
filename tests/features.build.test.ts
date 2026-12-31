// Ticket #30: real app builds through `gwen()`. The input module declares its features,
// `gwen:features` decides them from the game. Each fixture game lists `@gwenjs/input` in
// `gwen.config.ts`; its `node_modules/@gwenjs/input` links to this package, so the module and the
// runtime are the built `dist` (`pretest` builds it).
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { gwen } from "@gwenjs/vite";
import { build } from "vite";
import type { Plugin } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const TIMEOUT = 120_000;
const FEATURES = [
  "inputGamepad",
  "inputTouch",
  "inputGyro",
  "inputMotion",
  "inputVirtual",
  "inputRecording",
];
let games = "";

beforeAll(() => {
  // A dot directory at the root: the repo scans of `src` and `tests` do not read it.
  games = fs.mkdtempSync(path.join(root, ".games-"));
});
afterAll(() => {
  fs.rmSync(games, { recursive: true, force: true });
});

function isFlagsApi(value: unknown): value is { flags(env: string): ReadonlyMap<string, boolean> } {
  return typeof value === "object" && value !== null && "flags" in value;
}

/** A game with one system: `imports` from `@gwenjs/input`, then `body`. `files` are added. */
function writeGame(
  name: string,
  imports: string,
  body: string,
  config = "",
  files: Record<string, string> = {},
  options = "",
): string {
  const dir = path.join(games, name);
  const all: Record<string, string> = {
    "package.json": `{ "name": "fixture-${name}", "private": true, "type": "module" }\n`,
    "index.html": `<!doctype html>\n<html><body><script type="module" src="/@gwenjs/gwen-entry"></script></body></html>\n`,
    "gwen.config.ts": `import input from "@gwenjs/input/module";\n\nexport default {\n  modules: [input(${options})],\n  engine: { variant: "light", maxEntities: 64 },\n${config}};\n`,
    "src/plugins/game.ts": `import { definePlugin } from "@gwenjs/kit/plugin";\nimport { Game } from "../systems/Game";\nexport default definePlugin(() => ({ name: "fixture:game", setup: (engine) => engine.use(Game()) }));\n`,
    // The body is on line 6.
    "src/systems/Game.ts": `import { defineSystem } from "@gwenjs/core/system";\nimport { ${imports} } from "@gwenjs/input";\n\nexport const Game = defineSystem("Game", () => {\n  const Jump = defineAction("Jump", { type: "button" });\n  ${body}\n});\n`,
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  fs.mkdirSync(path.join(dir, "node_modules", "@gwenjs"), { recursive: true });
  fs.symlinkSync(root, path.join(dir, "node_modules", "@gwenjs", "input"), "dir");
  return dir;
}

interface Built {
  /** The features as `gwen:features` decided them for the client build. */
  flags: Record<string, boolean | undefined>;
  code: string;
  raw: number;
  gzip: number;
  /** The first line of the build error, if the build failed. */
  error?: string;
}

/** Builds the game in `dir` as `gwen build` does (prod, minified) and reads what it decided. */
async function buildGame(dir: string): Promise<Built> {
  let features: Plugin | undefined;
  const flags: Record<string, boolean | undefined> = {};
  const probe: Plugin = {
    name: "fixture:read-features",
    configResolved(config) {
      features = config.plugins.find((plugin) => plugin.name === "gwen:features");
    },
    closeBundle() {
      const api: unknown = features?.api;
      if (!isFlagsApi(api)) return;
      for (const name of FEATURES) flags[name] = api.flags("client").get(name);
    },
  };
  let result: Awaited<ReturnType<typeof build>>;
  try {
    result = await build({
      root: dir,
      configFile: false,
      logLevel: "silent",
      plugins: [gwen(), probe],
      build: { write: false },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { flags, code: "", raw: 0, gzip: 0, error: message };
  }
  const outputs = Array.isArray(result) ? result : "output" in result ? [result] : [];
  const code = outputs
    .flatMap((output) => output.output)
    .map((chunk) => (chunk.type === "chunk" ? chunk.code : ""))
    .join("\n");
  return { flags, code, raw: Buffer.byteLength(code), gzip: gzipSync(code).length };
}

const all = (on: boolean) => Object.fromEntries(FEATURES.map((name) => [name, on]));
const KBM = ["defineAction", "bind", "Keys", "useKeyboard"].join(", ");
const KBM_BODY = `bind(Jump, Keys.Space); useKeyboard();`;
/** A string only the code of each cut device holds. */
const MARKERS = { gamepad: "gamepadconnected", gyro: "deviceorientation" };
const holds = (code: string) => ({
  gamepad: code.includes(MARKERS.gamepad),
  gyro: code.includes(MARKERS.gyro),
});

describe("input module features in a real gwen() build", { timeout: TIMEOUT }, () => {
  it("happy: a keyboard-and-mouse game with no features key has them all off and no device code", async () => {
    const kbm = await buildGame(writeGame("kbm", KBM, KBM_BODY));
    const on = await buildGame(
      writeGame("kbm-on", KBM, KBM_BODY, `  features: ${JSON.stringify(all(true))},\n`),
    );
    const cuts: Record<string, { raw: number; gzip: number }> = {};
    const errors = [kbm.error, on.error];
    for (const name of FEATURES) {
      const flags = { ...all(true), [name]: false };
      const one = await buildGame(
        writeGame(`kbm-${name}`, KBM, KBM_BODY, `  features: ${JSON.stringify(flags)},\n`),
      );
      errors.push(one.error);
      cuts[name] = { raw: on.raw - one.raw, gzip: on.gzip - one.gzip };
    }
    // Measured numbers for the pull request.
    console.info(
      `MEASURE ${JSON.stringify({ allOff: { raw: on.raw - kbm.raw, gzip: on.gzip - kbm.gzip }, cuts })}`,
    );
    expect({
      errors: errors.filter((error) => error !== undefined).map((error) => error.split("\n")[0]),
      flags: kbm.flags,
      off: holds(kbm.code),
      on: holds(on.code),
      shrinks: Object.values(cuts).every((cut) => cut.raw > 0) && on.raw > kbm.raw,
    }).toEqual({
      errors: [],
      flags: all(false),
      off: { gamepad: false, gyro: false },
      on: { gamepad: true, gyro: true },
      shrinks: true,
    });
  });

  it("a game that calls useGamepad(), binds GamepadButtons, or uses a package that calls useGamepad builds with the gamepad on", async () => {
    const call = await buildGame(writeGame("use", "defineAction, useGamepad", "useGamepad();"));
    const bound = await buildGame(
      writeGame("bind", "defineAction, bind, GamepadButtons", "bind(Jump, GamepadButtons.South);"),
    );
    const lib = `import { useGamepad } from "@gwenjs/input";\nexport const pad = () => useGamepad();\n`;
    const dep = await buildGame(
      writeGame("dep", "defineAction", `import("pad-lib").then((m) => m.pad());`, "", {
        "node_modules/pad-lib/package.json": `{ "name": "pad-lib", "type": "module", "main": "index.js" }\n`,
        "node_modules/pad-lib/index.js": lib,
      }),
    );
    expect({
      call: [call.flags.inputGamepad, holds(call.code).gamepad],
      bound: [bound.flags.inputGamepad, holds(bound.code).gamepad],
      dep: [dep.flags.inputGamepad, holds(dep.code).gamepad],
    }).toEqual({ call: [true, true], bound: [true, true], dep: [true, true] });
  });

  it("virtual controls in input({ touch }) of gwen.config.ts, no use and no features key: virtual on", async () => {
    const touch = `{ virtualButtons: [{ id: "a", label: "A", position: { x: 10, y: 10 } }] }`;
    const game = await buildGame(
      writeGame("config-virtual", KBM, KBM_BODY, "", {}, `{ touch: ${touch} }`),
    );
    expect([game.error, game.flags.inputVirtual]).toEqual([undefined, true]);
  });

  it("touch.enabled and gyro.enabled false in gwen.config.ts: the options do not keep the device (#122)", async () => {
    const action = `{ id: "Up", name: "Up", type: "button" }`;
    const bindings = ["gesture:tap", "gyro:roll", "virtual:button"].map(
      (kind) =>
        `{ action: ${action}, source: ${kind === "gyro:roll" ? `"${kind}"` : `{ _type: "${kind}", id: "a" }`}, processors: [], interactions: [] }`,
    );
    const contexts = `{ kit: { name: "kit", priority: 0, bindings: [${bindings.join(", ")}] } }`;
    const pad = `{ id: "a", label: "A", position: { x: 10, y: 10 } }`;
    const options = (enabled: boolean) =>
      `{ contexts: ${contexts}, gyro: { enabled: ${enabled} }, touch: { enabled: ${enabled}, virtualButtons: [${pad}] } }`;
    const [on, off] = await Promise.all(
      [true, false].map((enabled) =>
        buildGame(writeGame(`enabled-${enabled}`, KBM, KBM_BODY, "", {}, options(enabled))),
      ),
    );
    const device = { ...all(false), inputTouch: true, inputGyro: true, inputVirtual: true };
    expect([on?.error, off?.error]).toEqual([undefined, undefined]);
    expect([on?.flags, off?.flags]).toEqual([device, all(false)]);
    console.info(`MEASURE enabled: ${on?.gzip}, not enabled: ${off?.gzip}`);
  });

  it("each option that JSON keeps reaches the game, and a recording keeps its feature (#122)", async () => {
    const recording = `{ version: 1, frameCount: 7919, targetFps: 60, playerCount: 1, actionNames: [], frames: [] }`;
    const saved = `{ version: 2, player: 0, overrides: [] }`;
    const options = `{ lockHeldOnSceneChange: "all", recording: ${recording}, accessibilityProfiles: { "one-hand": ${saved} }, initialBindings: [null, ${saved}] }`;
    const game = await buildGame(writeGame("json", KBM, KBM_BODY, "", {}, options));
    expect([game.error, game.flags]).toEqual([undefined, { ...all(false), inputRecording: true }]);
    for (const text of [
      /lockHeldOnSceneChange["']?:\s*["'`]all/,
      /frameCount["']?:\s*7919/,
      /one-hand/,
      /initialBindings["']?:\s*\[null/,
    ])
      expect(game.code).toMatch(text);
  });

  it("unhappy: features.inputGamepad false and a useGamepad() call fail with VITE:FEATURE_OFF at the file and line", async () => {
    const dir = writeGame(
      "forced-off",
      "defineAction, useGamepad",
      "useGamepad();",
      `  features: { inputGamepad: false },\n`,
    );
    const message = (await buildGame(dir)).error ?? "";
    expect(message).toMatch(
      /src\/systems\/Game\.ts:\d+ uses `useGamepad` of @gwenjs\/input, but features\.inputGamepad is false/,
    );
    expect(message).toContain("(VITE:FEATURE_OFF)");
  });

  it("no hard-coded input flag in @gwenjs/vite, no engine flag declared in this repo", () => {
    const files = (dir: string): string[] =>
      fs
        .readdirSync(dir, { recursive: true, encoding: "utf8" })
        .map((file) => path.join(dir, file))
        .filter((file) => /\.(m?js|ts)$/.test(file) && fs.statSync(file).isFile());
    const vite = path.dirname(
      fs.realpathSync(path.join(root, "node_modules/@gwenjs/vite/package.json")),
    );
    const named = files(path.join(vite, "dist")).filter((file) =>
      fs.readFileSync(file, "utf8").includes("__GWEN_INPUT"),
    );
    const declared = files(path.join(root, "src")).flatMap((file) =>
      [...fs.readFileSync(file, "utf8").matchAll(/declare const (__GWEN_\w+__)/g)]
        .map((match) => match[1])
        .filter((flag) => flag !== undefined && !flag.startsWith("__GWEN_INPUT_")),
    );
    expect({ named, declared }).toEqual({ named: [], declared: [] });
  });
});

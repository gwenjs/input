// Ticket #58: the devices bound in `input({ contexts })` of `gwen.config.ts` stay in the build, the
// others are cut. Real builds; `tests/e2e/config-devices.pw.ts` reads the actions in the game.
import type { Plugin } from "vite";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp, removeFolders, writeApp } from "./fixtures/app.js";

afterAll(removeFolders);

const DEVICES = ["inputGamepad", "inputTouch", "inputGyro", "inputVirtual"];

function isFlagsApi(value: unknown): value is { flags(env: string): ReadonlyMap<string, boolean> } {
  return typeof value === "object" && value !== null && "flags" in value;
}

/** Builds a game that names no device, with `contexts` in its config: the devices kept, the code. */
async function built(contexts: string, more = ""): Promise<{ on: string[]; code: string }> {
  const dir = writeApp({
    modules: `input({ contexts: ${contexts} })`,
    imports: `import { useKeyboard } from "@gwenjs/input";`,
    body: "useKeyboard();",
    config: `import { bind, defineAction, defineInputContext, defineInputSchema, GamepadButtons, GamepadStick, GyroAxis, Keys, MouseButton, MouseDelta, TouchGesture, VirtualButton, VirtualJoystick } from "@gwenjs/input";
const Jump = defineAction("Jump", { type: "button" });
const Move = defineAction("Move", { type: "axis2d" });
const Zoom = defineAction("Zoom", { type: "axis1d" });
const context = (name, ...bindings) => defineInputContext(name, { priority: 0, bindings });
const keys = context("keys", bind(Jump, Keys.Space), bind(Move, MouseDelta()));
`,
    more,
  });
  let on: string[] = [];
  let features: Plugin | undefined;
  const probe: Plugin = {
    name: "fixture:read-features",
    configResolved(config) {
      features = config.plugins.find((plugin) => plugin.name === "gwen:features");
    },
    closeBundle() {
      const api: unknown = features?.api;
      if (isFlagsApi(api)) on = DEVICES.filter((name) => api.flags("client").get(name));
    },
  };
  const code = await buildApp(dir, "production", [probe]);
  return { on, code };
}

describe("the devices bound in gwen.config.ts (#58)", { timeout: 120_000 }, () => {
  it("each source keeps its device in the build, and no other", async () => {
    const cases: Array<[string, string]> = [
      ["bind(Move, GamepadStick.Left)", "inputGamepad"],
      ["bind(Jump, GamepadButtons.South)", "inputGamepad"],
      ["bind(Jump, TouchGesture.Tap())", "inputTouch"],
      ["bind(Zoom, GyroAxis.Roll)", "inputGyro"],
      ['bind(Move, VirtualJoystick("stick"))', "inputVirtual"],
      ['bind(Jump, VirtualButton("jump"))', "inputVirtual"],
    ];
    const seen: Array<[string, string[]]> = [];
    for (const [binding] of cases)
      seen.push([binding, (await built(`{ pads: context("pads", ${binding}) }`)).on]);
    expect(seen).toEqual(cases.map(([binding, device]) => [binding, [device]]));
  });

  it("a mouse button keeps no device (#64)", async () => {
    expect((await built(`{ mouse: context("mouse", bind(Jump, MouseButton.Left)) }`)).on).toEqual(
      [],
    );
  });

  it("a gamepad button in the second of two contexts keeps the gamepad, not touch nor gyroscope", async () => {
    const pads = `context("pads", bind(Jump, GamepadButtons.South))`;
    expect((await built(`{ keys, pads: ${pads} }`)).on).toEqual(["inputGamepad"]);
  });

  it("an entry with no source stops the build with its place (#113)", async () => {
    const entry = "{ action: Jump, interactions: [], processors: [] }";
    const raw = `{ name: "raw", priority: 0, bindings: [${entry}] }`;
    const pads = `context("pads", bind(Jump, GamepadButtons.South))`;
    await expect(built(`{ raw: ${raw}, pads: ${pads} }`)).rejects.toThrow(
      /contexts\.raw\.bindings\.0" expected a source, such as Keys\.Space, received undefined/,
    );
  });

  it("a gamepad button of defineInputSchema keeps the gamepad", async () => {
    const schema = `defineInputSchema("pads", { priority: 0, actions: { Jump: { type: "button", bindings: [GamepadButtons.South] } } })`;
    expect((await built(`{ pads: ${schema}.context }`)).on).toEqual(["inputGamepad"]);
  });

  it("contexts with keys and the mouse only keep none, and the bundle has the size it had", async () => {
    const auto = await built("{ keys }");
    const off = Object.fromEntries(DEVICES.map((name) => [name, false]));
    // The four devices cut by hand. Its text also holds the `features` it was told.
    const before = await built("{ keys }", `features: ${JSON.stringify(off)},`);
    const size = (code: string): number => code.replaceAll(/"?features"?:\{[^}]*\},?/g, "").length;
    expect({ on: auto.on, size: size(auto.code) }).toEqual({ on: [], size: size(before.code) });
    // Both sizes would hold the code of the module, which runs in the build only: it is not there.
    expect(auto.code.includes("inputGyro")).toBe(false);
  });

  it("a device the config turns off and binds is an error, as when the game code uses it", async () => {
    const pads = `{ pads: context("pads", bind(Jump, GamepadButtons.South)) }`;
    await expect(built(pads, "features: { inputGamepad: false },")).rejects.toThrow(
      /"@gwenjs\/input" needs the feature "inputGamepad", but features\.inputGamepad is false/,
    );
  });
});

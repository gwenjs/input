/**
 * Ticket #121: a frame where nothing changes makes no object for each action. Real engine, real input
 * plugin and DOM key events. No number of one machine: the memory of a frame with 10 actions and of
 * one with 100 are measured in the same run, beside the memory of one small object for each action.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createRealEngine } from "@gwenjs/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  Hold,
  InputPlugin,
  Keys,
} from "../src/index.js";

setFlagsFromString("--expose_gc");
const gc: () => void = runInNewContext("gc");

const FRAMES = 40;

/** The bytes of one call, once warm: the median of 15 rounds, so that a collection hides none. */
async function bytesOf(call: () => unknown): Promise<number> {
  for (let i = 0; i < 3000; i += 1) await call();
  const rounds: number[] = [];
  for (let round = 0; round < 15; round += 1) {
    gc();
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < FRAMES; i += 1) await call();
    rounds.push((process.memoryUsage().heapUsed - before) / FRAMES);
  }
  return rounds.sort((a, b) => a - b)[7];
}

const first = defineAction("Fm0", { type: "button" });
const ok = defineAction("FmOk", { type: "button" });
const help = defineAction("FmHelp", { type: "button" });
const shift = defineAction("FmShift", { type: "button" });
const parts = [[], [Hold({ holdTime: 0.2 })], [ChordedWith(first, "isPressed")], [AllOf(Keys.A)]];
const ad = Composite({ negative: Keys.D, positive: Keys.A });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.D, right: Keys.A });

/** A menu above the game: it takes nothing, or the key of the game, always or with a condition. */
const menus = {
  none: [],
  always: [bind(ok, Keys.A)],
  "with a condition": [bind(ok, Keys.A, { interactions: [ChordedWith(shift, "isPressed")] })],
  "without its own key": [bind(ok, Keys.A, { interactions: [AllOf(Keys.M)] })],
};

/** What a frame costs with `count` actions: in each ten, eight buttons and two axes. */
async function frameWith(count: number, down: string[], menu: keyof typeof menus): Promise<number> {
  const bindings = Array.from({ length: count }, (_, i) => {
    if (i === 0) return bind(first, Keys.A);
    if (i % 10 === 8) return bind(defineAction(`Fm${i}`, { type: "axis1d" }), ad);
    if (i % 10 === 9) return bind(defineAction(`Fm${i}`, { type: "axis2d" }), wasd);
    const interactions = parts[i % 4];
    return bind(defineAction(`Fm${i}`, { type: "button" }), Keys.A, { interactions });
  });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  try {
    const target = new EventTarget();
    const contexts = {
      game: defineInputContext("game", {
        priority: 0,
        bindings: [bind(shift, Keys.ShiftLeft), ...bindings],
      }),
      menu: defineInputContext("menu", { priority: 10, bindings: menus[menu] }),
      // Takes the key that the last menu needs.
      dialog: defineInputContext("dialog", { priority: 20, bindings: [bind(help, Keys.M)] }),
    };
    const defaultActiveContexts = ["game", "menu", "dialog"];
    await handle.engine.use(InputPlugin({ contexts, defaultActiveContexts, eventTarget: target }));
    await handle.engine.startExternal();
    for (const code of down) target.dispatchEvent(new KeyboardEvent("keydown", { code }));
    await handle.engine.advance(16);
    const player = handle.engine.inject("input").player(0);
    const taken = menu === "always" || (menu !== "none" && down.includes(Keys.ShiftLeft));
    expect(player.action(first).isPressed).toBe(down.includes(Keys.A) && !taken);
    return await bytesOf(() => handle.engine.advance(16));
  } finally {
    await handle.dispose();
  }
}

describe("#121 the memory of a frame", () => {
  // The game of a player: in development, `input.debug` copies every action in each frame.
  beforeEach(() => vi.stubEnv("PROD", true));
  afterEach(() => vi.unstubAllEnvs());

  it.each<[string, string[], keyof typeof menus]>([
    ["no key is down", [], "none"],
    ["a key is held", [Keys.A], "none"],
    ["a menu takes the key, and no key is down", [], "always"],
    ["a menu takes the key that is held", [Keys.A], "always"],
    ["a menu takes the key with a condition that is not met", [Keys.A], "with a condition"],
    ["a menu takes the key with a condition", [Keys.A, Keys.ShiftLeft], "with a condition"],
    ["a dialog takes the key that the menu needs", [Keys.A, Keys.M], "without its own key"],
  ])(
    "%s: 90 more actions make no 90 more objects",
    async (_name, down, menu) => {
      const growth = (await frameWith(100, down, menu)) - (await frameWith(10, down, menu));
      const kept: object[] = [];
      const objects = await bytesOf(() => {
        for (let i = 0; i < 90; i += 1) kept[i] = { a: i, b: false, c: false, d: false };
      });
      expect(growth).toBeLessThan(objects);
    },
    30_000,
  );
});

/**
 * Ticket #121: a frame where nothing changes makes no object for each action. Real engine, real input
 * plugin and DOM key events. No number of one machine: the memory of a frame with 10 actions and of
 * one with 100 are measured in the same run, beside the memory of one small object for each action.
 */
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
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
import { bytesOf } from "./fixtures/bytes-of.js";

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

/**
 * What a frame costs with `count` actions: in each ten, eight buttons, one on a composite, and two
 * axes. With `changes`, the eight are on a composite too, and the scene changes while the keys are
 * down: each of them waits.
 */
async function frameWith(
  count: number,
  down: string[],
  menu: keyof typeof menus,
  changes = false,
): Promise<number> {
  const bindings = Array.from({ length: count }, (_, i) => {
    if (i === 0) return bind(first, Keys.A);
    if (i % 10 === 8) return bind(defineAction(`Fm${i}`, { type: "axis1d" }), ad);
    if (i % 10 === 9) return bind(defineAction(`Fm${i}`, { type: "axis2d" }), wasd);
    const interactions = parts[i % 4];
    const source = changes || i % 10 === 7 ? ad : Keys.A;
    return bind(defineAction(`Fm${i}`, { type: "button" }), source, { interactions });
  });
  const size = { variant: "light", maxEntities: 64 } as const;
  const handle = await createRealEngine(changes ? { ...size, scenes: true } : size);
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
    const scenes = ["FmFirst", "FmNext"].map((name) => defineScene(name, () => {}));
    if (changes)
      await startScenes(
        handle.engine,
        (r) => scenes.forEach((each) => r.register(each)),
        "FmFirst",
      );
    for (const code of down) target.dispatchEvent(new KeyboardEvent("keydown", { code }));
    await handle.engine.advance(16);
    const player = handle.engine.inject("input").player(0);
    const taken = menu === "always" || (menu !== "none" && down.includes(Keys.ShiftLeft));
    expect(player.action(first).isPressed).toBe(down.includes(Keys.A) && !taken);
    if (changes) {
      await handle.engine.run(() => useScenes()).replace("FmNext");
      await handle.engine.advance(16);
      expect(player.action(first).isPressed).toBe(false);
    }
    return await bytesOf(() => handle.engine.advance(16));
  } finally {
    await handle.dispose();
  }
}

describe("#121 the memory of a frame", () => {
  // The game of a player: `input.debug` is in a development build only.
  beforeEach(() => vi.stubEnv("PROD", true));
  afterEach(() => vi.unstubAllEnvs());

  it.each<[string, string[], keyof typeof menus, boolean?]>([
    ["no key is down", [], "none"],
    ["a key is held", [Keys.A], "none"],
    ["a menu takes the key, and no key is down", [], "always"],
    ["a menu takes the key that is held", [Keys.A], "always"],
    ["a menu takes the key with a condition that is not met", [Keys.A], "with a condition"],
    ["a menu takes the key with a condition", [Keys.A, Keys.ShiftLeft], "with a condition"],
    ["a dialog takes the key that the menu needs", [Keys.A, Keys.M], "without its own key"],
    ["a key waits since a scene change", [Keys.A], "none", true],
    ["two keys wait since a scene change", [Keys.A, Keys.D], "none", true],
    ["a menu takes a key that waits", [Keys.A, Keys.D], "always", true],
  ])(
    "%s: 90 more actions make no 90 more objects",
    async (_name, down, menu, changes) => {
      const many = await frameWith(100, down, menu, changes);
      const growth = many - (await frameWith(10, down, menu, changes));
      const kept: object[] = [];
      const objects = await bytesOf(() => {
        for (let i = 0; i < 90; i += 1) kept[i] = { a: i, b: false, c: false, d: false };
      });
      expect(growth).toBeLessThan(objects);
    },
    30_000,
  );
});

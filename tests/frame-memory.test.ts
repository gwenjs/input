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
const parts = [[], [Hold({ holdTime: 0.2 })], [ChordedWith(first, "isPressed")], [AllOf(Keys.A)]];
const ad = Composite({ negative: Keys.D, positive: Keys.A });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.D, right: Keys.A });

/** What a frame costs with `count` actions: in each ten, eight buttons and two axes. */
async function frameWith(count: number, held: boolean): Promise<number> {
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
    const game = defineInputContext("game", { priority: 0, bindings });
    await handle.engine.use(InputPlugin({ contexts: { game }, eventTarget: target }));
    await handle.engine.startExternal();
    if (held) target.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    await handle.engine.advance(16);
    const player = handle.engine.inject("input").player(0);
    expect(player.action(first).isPressed).toBe(held);
    return await bytesOf(() => handle.engine.advance(16));
  } finally {
    await handle.dispose();
  }
}

describe("#121 the memory of a frame", () => {
  // The game of a player: in development, `input.debug` copies every action in each frame.
  beforeEach(() => vi.stubEnv("PROD", true));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["no key is down", false],
    ["a key is held", true],
  ])(
    "%s: 90 more actions make no 90 more objects",
    async (_name, held) => {
      const growth = (await frameWith(100, held)) - (await frameWith(10, held));
      const kept: object[] = [];
      const objects = await bytesOf(() => {
        for (let i = 0; i < 90; i += 1) kept[i] = { a: i, b: false, c: false, d: false };
      });
      expect(growth).toBeLessThan(objects);
    },
    30_000,
  );
});

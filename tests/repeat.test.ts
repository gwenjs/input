/**
 * When `Repeat` triggers: on the press, `delay` seconds later, then every `interval` seconds.
 * Real engine, real plugin, a held key. Times are in frames of 1/64 s: every sum is exact.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  InteractionPipeline,
  Keys,
  Repeat,
} from "../src/index.js";
import type { InputService } from "../src/index.js";

const FRAME = 1 / 64;
const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
});

/** A menu with one key. `hold(frames)`: the times of the triggers, for frames of these lengths. */
async function menu(options: Parameters<typeof Repeat>[0]) {
  const down = defineAction("Down", { type: "button" });
  const context = defineInputContext("menu", {
    priority: 0,
    bindings: [bind(down, Keys.ArrowDown, { interactions: [Repeat(options)] })],
  });
  const target = new EventTarget();
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  await engine.use(InputPlugin({ contexts: { menu: context }, eventTarget: target }));
  await engine.startExternal();
  const input: InputService = engine.inject("input");
  input.player(0).activateContext("menu");
  const key = (type: "keydown" | "keyup") =>
    target.dispatchEvent(new KeyboardEvent(type, { code: "ArrowDown" }));

  const hold = async (frames: readonly number[]) => {
    const at: number[] = [];
    let time = 0;
    key("keydown");
    for (const length of [0, ...frames]) {
      await engine.advance((length || 1) * FRAME);
      time += length;
      if (input.player(0).action(down).isJustTriggered) at.push(time);
    }
    key("keyup");
    await engine.advance(FRAME);
    return at;
  };
  // The engine cuts a longer frame to this one.
  return { hold, cap: engine.maxDeltaSeconds / FRAME };
}

const frames = (count: number, length = 1) => Array.from({ length: count }, () => length);

describe("Repeat", () => {
  it("with no delay, it triggers on the press then after each interval", async () => {
    const { hold } = await menu({ interval: 8 * FRAME });
    expect(await hold(frames(24))).toEqual([0, 8, 16, 24]);
  });

  it("with a delay, the first repeat comes after the delay, and the next ones after each interval", async () => {
    const { hold } = await menu({ interval: 8 * FRAME, delay: 32 * FRAME });
    expect(await hold(frames(31))).toEqual([0]);
    expect(await hold(frames(48))).toEqual([0, 32, 40, 48]);
  });

  it("a delay shorter than the interval counts too", async () => {
    const { hold } = await menu({ interval: 8 * FRAME, delay: 2 * FRAME });
    expect(await hold(frames(18))).toEqual([0, 2, 10, 18]);
  });

  it("a delay of 0 is no delay: the first repeat comes after the interval", async () => {
    const { hold } = await menu({ interval: 8 * FRAME, delay: 0 });
    expect(await hold(frames(16))).toEqual([0, 8, 16]);
  });

  it("an interval of 0 triggers on each frame", async () => {
    const { hold } = await menu({ interval: 0 });
    expect(await hold(frames(4))).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps its rhythm when the frames do not divide the interval", async () => {
    const { hold } = await menu({ interval: 8 * FRAME, delay: 16 * FRAME });
    // Due at 16, 24, 32, 40, 48, 56, 64, 72: each one comes on the first frame of 3 that reaches it.
    expect(await hold(frames(24, 3))).toEqual([0, 18, 24, 33, 42, 48, 57, 66, 72]);
  });

  it("after a long frame it triggers once, then waits for a full interval", async () => {
    const { hold, cap } = await menu({ interval: 2 * FRAME, delay: 2 * FRAME });
    expect(cap).toBeGreaterThan(2 + 2 * 2);
    const at = await hold([cap, ...frames(4)]);
    expect(at.map((time) => (time > 0 ? Math.round(time - cap) : "press"))).toEqual([
      "press",
      0,
      2,
      4,
    ]);
  });

  it("a frame a little longer than the interval does the same, at the end of the delay too", async () => {
    const after = await menu({ interval: 4 * FRAME });
    expect(await after.hold([6, ...frames(8)])).toEqual([0, 6, 10, 14]);
    const { hold } = await menu({ interval: 4 * FRAME, delay: 8 * FRAME });
    expect(await hold([...frames(6), 5, ...frames(8)])).toEqual([0, 11, 15, 19]);
  });

  it("a long frame of 0.5 s with an interval of 0.1 s has no burst", () => {
    const pipeline = new InteractionPipeline([Repeat({ interval: 0.1 })]);
    const seen = [0, 0.1, 0.5, 0.02, 0.02, 0.02, 0.02, 0.03].map(
      (dt) => pipeline.evaluate(true, dt).isJustTriggered,
    );
    expect(seen).toEqual([true, true, true, false, false, false, false, true]);
  });

  it("a new press starts again from the delay", async () => {
    const { hold } = await menu({ interval: 8 * FRAME, delay: 16 * FRAME });
    expect(await hold(frames(20))).toEqual([0, 16]);
    expect(await hold(frames(24))).toEqual([0, 16, 24]);
  });
});

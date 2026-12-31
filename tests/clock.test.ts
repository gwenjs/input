/**
 * Input time is the player's time (`clock`), ticket #28. Hold, Repeat, Tap, DoubleTap and
 * `captureNextInput` advance with `engine.time.realDeltaTime` by default: the capped real step of
 * the frame, not the simulation step that is 0 under a modal, a hold or `timeScale` 0.
 * Real engine (real WASM), the real scene runtime, the real input plugin, real DOM key events.
 *
 * Frames last 1/64 s and every duration is a multiple of it, so the sums are exact.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes, type SceneFactory } from "#gwen/scene";
import { createEngine } from "@gwenjs/core/node";
import {
  bind,
  defineAction,
  defineInputContext,
  DoubleTap,
  Hold,
  InputPlugin,
  Keys,
  Repeat,
  Tap,
} from "../src/index.js";
import inputModule from "../src/module.js";
import type { InputPluginConfig, InputService } from "../src/index.js";

type Engine = RealEngineHandle["engine"];

const FRAME = 1 / 64;
/** Repeat: one fire on the press, the next after `delay` (16 frames), then one per `interval` (8 frames). */
const MenuDown = defineAction("MenuDown", { type: "button" });
const MenuHold = defineAction("MenuHold", { type: "button" });
const Pick = defineAction("Pick", { type: "button" });
const Dash = defineAction("Dash", { type: "button" });
const Charge = defineAction("Charge", { type: "button" });
const menu = defineInputContext("menu", {
  priority: 10,
  bindings: [
    bind(MenuDown, Keys.ArrowDown, { interactions: [Repeat({ delay: 0.25, interval: 0.125 })] }),
    bind(MenuHold, Keys.Enter, { interactions: [Hold({ holdTime: 0.5 })] }),
    bind(Pick, Keys.T, { interactions: [Tap({ maxDuration: 0.25 })] }),
    bind(Dash, Keys.D, { interactions: [DoubleTap({ maxGap: 0.25 })] }),
    bind(Charge, Keys.Space),
  ],
});
/** Frames from the press to the 8th Repeat fire: 1 + 16 + 6 × 8. */
const EIGHT_FIRES = 65;

const opened: RealEngineHandle[] = [];
const plain: Engine[] = [];
afterEach(async () => {
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  await Promise.all(plain.splice(0).map((engine) => engine.stop()));
  if (first !== undefined) throw first;
});

interface World {
  readonly engine: Engine;
  readonly target: EventTarget;
  readonly input: InputService;
  readonly scenes: ReturnType<typeof useScenes>;
}

let seq = 0;
const game = (): SceneFactory => defineScene(`G${(seq += 1)}`, () => {});
const pause = (): SceneFactory => defineScene(`P${(seq += 1)}`, () => {}, { overlay: "modal" });

/** One engine with the input plugin and a game scene entered. */
async function world(options: Partial<InputPluginConfig> = {}, more: SceneFactory[] = []) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { menu },
      defaultActiveContexts: ["menu"],
      eventTarget: target,
      ...options,
    }),
  );
  await engine.startExternal();
  const first = game();
  await startScenes(engine, (r) => [first, ...more].forEach((s) => r.register(s)), first.sceneName);
  const w: World = {
    engine,
    target,
    input: engine.inject("input"),
    scenes: engine.run(() => useScenes()),
  };
  return w;
}

/** The world with a modal Pause menu pushed over the game. */
async function paused(options: Partial<InputPluginConfig> = {}): Promise<World> {
  const P = pause();
  const w = await world(options, [P]);
  await w.scenes.push(P.sceneName);
  return w;
}

function key(w: World, type: "keydown" | "keyup", code: string): void {
  w.target.dispatchEvent(new KeyboardEvent(type, { code }));
}

/** Runs `n` frames of `dt`; counts the frames where `action` just triggered. */
async function fires(w: World, action: typeof MenuDown, n: number, dt = FRAME): Promise<number> {
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(dt);
    if (w.input.player(0).action(action).isJustTriggered) count += 1;
  }
  return count;
}

/** Holds ArrowDown for `n` frames from a fresh press, then releases it; the Repeat fires. */
async function holdDown(w: World, n: number): Promise<number> {
  key(w, "keydown", "ArrowDown");
  const count = await fires(w, MenuDown, n);
  key(w, "keyup", "ArrowDown");
  await w.engine.advance(FRAME);
  return count;
}

/** Holds Enter; the frame (1-based) where the Hold(0.5) completes, or -1 within `n` frames. */
async function holdFrame(w: World, n: number): Promise<number> {
  key(w, "keydown", "Enter");
  for (let i = 1; i <= n; i += 1) {
    await w.engine.advance(FRAME);
    if (w.input.player(0).action(MenuHold).isJustTriggered) return i;
  }
  return -1;
}

/** Presses `code` for `down` frames, releases it; true when `action` triggered on any frame. */
async function tap(w: World, code: string, action: typeof Pick, down: number): Promise<boolean> {
  key(w, "keydown", code);
  const held = await fires(w, action, down);
  key(w, "keyup", code);
  const released = await fires(w, action, 2);
  return held + released > 0;
}

/** Two taps of one frame on KeyD, `gap` frames apart; true when the DoubleTap completed. */
async function doubleTap(w: World, gap: number): Promise<boolean> {
  const first = await tap(w, "KeyD", Dash, 1);
  const between = await fires(w, Dash, gap);
  const second = await tap(w, "KeyD", Dash, 1);
  return first || between > 0 || second;
}

describe("clock: input durations on the real clock", () => {
  it("L1 under a modal Pause menu the held Repeat moves the selection 8 times in the time of 8 fires", async () => {
    const w = await paused();
    const moves = await holdDown(w, EIGHT_FIRES);
    expect({ simulationStep: w.engine.time.deltaTime, moves }).toEqual({
      simulationStep: 0,
      moves: 8,
    });
  });

  it("L1 boundaries under the modal: 0 frames 0 fires, one frame short 7, one frame more 8", async () => {
    const w = await paused();
    const zero = await holdDown(w, 0);
    const short = await holdDown(w, EIGHT_FIRES - 1);
    const more = await holdDown(w, EIGHT_FIRES + 1);
    expect({ zero, short, more }).toEqual({ zero: 0, short: 7, more: 8 });
  });

  it("L2 at timeScale 0.5 the Hold(0.5) completes after 0.5 s of real time (frame 32)", async () => {
    const w = await world();
    w.engine.time.timeScale = 0.5;
    expect(await holdFrame(w, 80)).toBe(32);
  });

  it("L2 at timeScale 0 and 2 the Hold(0.5) completes at frame 32 too", async () => {
    const still = await world();
    still.engine.time.timeScale = 0;
    const fast = await world();
    fast.engine.time.timeScale = 2;
    expect({ still: await holdFrame(still, 80), fast: await holdFrame(fast, 80) }).toEqual({
      still: 32,
      fast: 32,
    });
  });

  it("L3 under holdSimulation('game') a Tap completes within its 0.25 s and a 0.5 s press is no Tap", async () => {
    const w = await world();
    const release = w.engine.time.holdSimulation("game");
    try {
      const quick = await tap(w, "KeyT", Pick, 8);
      const long = await tap(w, "KeyT", Pick, 32);
      expect({ quick, long }).toEqual({ quick: true, long: false });
    } finally {
      release();
    }
  });

  it("L3 under holdSimulation('game') a DoubleTap completes within its 0.25 s gap, not after 0.5 s", async () => {
    const w = await world();
    const release = w.engine.time.holdSimulation("game");
    try {
      const close = await doubleTap(w, 8);
      const apart = await doubleTap(w, 32);
      expect({ close, apart }).toEqual({ close: true, apart: false });
    } finally {
      release();
    }
  });

  it("L3 release then a second hold: Tap and DoubleTap keep their real durations", async () => {
    const w = await world();
    w.engine.time.holdSimulation("game")();
    const free = { long: await tap(w, "KeyT", Pick, 32), apart: await doubleTap(w, 32) };
    const release = w.engine.time.holdSimulation("game");
    try {
      const again = { long: await tap(w, "KeyT", Pick, 32), apart: await doubleTap(w, 32) };
      const quick = await tap(w, "KeyT", Pick, 8);
      expect({ free, again, quick }).toEqual({
        free: { long: false, apart: false },
        again: { long: false, apart: false },
        quick: true,
      });
    } finally {
      release();
    }
  });

  it("L3 captureNextInput times out on real time under a hold", async () => {
    const w = await world();
    const release = w.engine.time.holdSimulation("game");
    try {
      let result: string | number | null | undefined;
      void w.input
        .player(0)
        .captureNextInput({ timeout: 500 })
        .then((source) => void (result = source === null ? null : String(source)));
      for (let i = 0; i < 32; i += 1) await w.engine.advance(FRAME);
      await Promise.resolve();
      expect(result).toBeNull();
    } finally {
      release();
    }
  });

  it("L4 clock 'simulation': under the modal the held Repeat fires 1 time, as before", async () => {
    const w = await paused({ clock: "simulation" });
    expect(await holdDown(w, EIGHT_FIRES)).toBe(1);
  });

  it("L4 clock 'simulation' still runs on the simulation step: Hold(0.5) at timeScale 0.5 at frame 64", async () => {
    const w = await world({ clock: "simulation" });
    w.engine.time.timeScale = 0.5;
    expect(await holdFrame(w, 80)).toBe(64);
  });

  it("L4 an invalid clock is a config issue of the plugin and of the module section", () => {
    const parsed: InputPluginConfig = JSON.parse('{ "clock": "wall" }');
    const issue = {
      path: "clock",
      expected: '"real" or "simulation"',
      received: '"wall"',
      owner: "@gwenjs/input",
    };
    const plugin = InputPlugin({ ...parsed, eventTarget: new EventTarget() }).validateOptions();
    const valid = (["real", "simulation", undefined] as const).map((clock) =>
      InputPlugin({ clock, eventTarget: new EventTarget() }).validateOptions(),
    );
    expect({ plugin, module: inputModule.validate?.(parsed), valid }).toEqual({
      plugin: [issue],
      module: [issue],
      valid: [[], [], []],
    });
  });

  it("L4 use() rejects an invalid clock with CORE:PLUGIN_OPTIONS_INVALID and its message", async () => {
    const engine = await createEngine({ variant: "light", maxEntities: 64 });
    plain.push(engine);
    const parsed: InputPluginConfig = JSON.parse('{ "clock": "wall" }');
    const error = await engine.use(InputPlugin({ ...parsed, eventTarget: new EventTarget() })).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({
      code: "CORE:PLUGIN_OPTIONS_INVALID",
      message: expect.stringContaining('"clock" expected "real" or "simulation", received "wall"'),
    });
  });

  it("L5 a 2 s frame advances input time by the engine cap only: no burst of Repeat fires", async () => {
    const w = await world();
    const cap = w.engine.maxDeltaSeconds;
    key(w, "keydown", "ArrowDown");
    key(w, "keydown", "Space");
    const press = await fires(w, MenuDown, 1);
    const long = await fires(w, MenuDown, 1, 2);
    expect({
      press,
      long,
      real: w.engine.time.realDeltaTime,
      charged: w.input.player(0).action(Charge).holdTime,
    }).toEqual({ press: 1, long: 0, real: cap, charged: FRAME + cap });
  });

  it("L5 a frame of exactly the cap and one of the cap + 1 frame both advance input time by the cap", async () => {
    const w = await world();
    const cap = w.engine.maxDeltaSeconds;
    key(w, "keydown", "Space");
    await w.engine.advance(FRAME);
    await w.engine.advance(cap);
    const atCap = w.input.player(0).action(Charge).holdTime;
    await w.engine.advance(cap + FRAME);
    const overCap = w.input.player(0).action(Charge).holdTime;
    expect({ atCap, overCap }).toEqual({ atCap: FRAME + cap, overCap: FRAME + cap + cap });
  });
});

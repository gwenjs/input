/**
 * Held-button lock on a scene change (`lockHeldOnSceneChange`) for an action bound to a gamepad
 * button, gwenjs/gwen#1481. Real engine (real WASM), the real scene runtime (`startScenes`,
 * `defineScene`, `useScenes`), the real input plugin, and a connected pad that the game reads
 * through `navigator.getGamepads`, like a real one.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes, type SceneFactory } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadButtons,
  InputPlugin,
} from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";

type Engine = RealEngineHandle["engine"];

const FRAME = 1 / 60;
const Fire = defineAction("PadFire", { type: "button" });
const gameplay = defineInputContext("pad-gameplay", {
  priority: 0,
  bindings: [bind(Fire, GamepadButtons.South)],
});

/** The connected pad: index 0 of `navigator.getGamepads`, standard mapping, all buttons up. */
const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
const pad = {
  id: "test pad",
  index: 0,
  connected: true,
  mapping: "standard",
  timestamp: 0,
  axes: [0, 0, 0, 0],
  buttons,
};

/** Sets button South (A on Xbox, Cross on PlayStation) of the pad. */
function south(down: boolean): void {
  buttons[0] = { pressed: down, touched: down, value: down ? 1 : 0 };
}

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  south(false);
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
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

interface World {
  readonly engine: Engine;
  readonly input: InputService;
  readonly scenes: ReturnType<typeof useScenes>;
}

let seq = 0;
/** A scene with a fresh name and no content. */
const scene = (): SceneFactory => defineScene(`GS${(seq += 1)}`, () => {});
const overlay = (): SceneFactory => defineScene(`GO${(seq += 1)}`, () => {}, { overlay: "modal" });

/** One engine with the input plugin and the pad connected, `scenes` registered, the first one entered. */
async function world(
  scenes: readonly SceneFactory[],
  options: Partial<InputPluginConfig> = {},
): Promise<World> {
  Object.defineProperty(navigator, "getGamepads", {
    value: () => [pad, null, null, null],
    configurable: true,
  });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  await engine.use(
    InputPlugin({
      contexts: { "pad-gameplay": gameplay },
      defaultActiveContexts: ["pad-gameplay"],
      eventTarget: new EventTarget(),
      ...options,
    }),
  );
  await engine.startExternal();
  const first = scenes[0]?.sceneName;
  await startScenes(engine, (registry) => scenes.forEach((s) => registry.register(s)), first);
  return { engine, input: engine.inject("input"), scenes: engine.run(() => useScenes()) };
}

/** Runs `n` frames; one `<P|-><J|-><R|->` of Fire (pressed, just triggered, just released) each. */
async function frames(w: World, n: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(FRAME);
    const fire = w.input.player(0).action(Fire);
    const p = fire.isPressed ? "P" : "-";
    const j = fire.isJustTriggered ? "J" : "-";
    const r = fire.isJustReleased ? "R" : "-";
    seen.push(`${p}${j}${r}`);
  }
  return seen;
}

describe("lockHeldOnSceneChange, gamepad button action", () => {
  it("held across scenes.replace reads not pressed in the next scene until released, then a new press fires", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    south(true);
    const before = await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    const held = await frames(w, 3);
    south(false);
    const released = await frames(w, 1);
    south(true);
    const pressed = await frames(w, 2);
    expect({ before, held, released, pressed }).toEqual({
      before: ["PJ-", "P--"],
      held: ["---", "---", "---"],
      released: ["---"],
      pressed: ["PJ-", "P--"],
    });
  });

  it("held across a pause (push of an overlay) and a resume (back): neither sees a press until release and press", async () => {
    const pause = overlay();
    const w = await world([scene(), pause]);
    south(true);
    await frames(w, 2);
    await w.scenes.push(pause.sceneName);
    const inPause = await frames(w, 2);
    await w.scenes.back();
    const resumed = await frames(w, 2);
    south(false);
    const released = await frames(w, 1);
    south(true);
    const pressed = await frames(w, 2);
    expect({ inPause, resumed, released, pressed }).toEqual({
      inPause: ["---", "---"],
      resumed: ["---", "---"],
      released: ["---"],
      pressed: ["PJ-", "P--"],
    });
  });

  it("lockHeldOnSceneChange: false: the held gamepad action fires in the next scene", async () => {
    const B = scene();
    const w = await world([scene(), B], { lockHeldOnSceneChange: false });
    south(true);
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    expect(await frames(w, 3)).toEqual(["P--", "P--", "P--"]);
  });
});

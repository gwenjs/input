/**
 * Raw key lock on a scene change (`lockHeldOnSceneChange: "all"`), ticket #29. Real engine (real
 * WASM), the real scene runtime (`startScenes`, `defineScene`, `useScenes`), the real input plugin,
 * real DOM key and mouse events on its event target, and the public reads `useKeyboard()`,
 * `useMouse()` and an action.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes, type SceneFactory } from "#gwen/scene";
import {
  AllOf,
  bind,
  Composite2D,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
  Press,
  useKeyboard,
  useMouse,
} from "../src/index.js";
import type { InputPluginConfig, InputService, KeyboardDevice, MouseDevice } from "../src/index.js";

type Engine = RealEngineHandle["engine"];
type Mode = InputPluginConfig["lockHeldOnSceneChange"];

const FRAME = 1 / 60;
const Jump = defineAction("RawJump", { type: "button" });
const Move = defineAction("RawMove", { type: "axis2d" });
const Save = defineAction("RawSave", { type: "button" });
const gameplay = defineInputContext("raw-gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Move, Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })),
    bind(Save, Keys.S, { interactions: [AllOf("ControlLeft"), Press()] }),
  ],
});

const opened: RealEngineHandle[] = [];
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

interface World {
  readonly handle: RealEngineHandle;
  readonly engine: Engine;
  readonly target: EventTarget;
  readonly input: InputService;
  readonly keyboard: KeyboardDevice;
  readonly mouse: MouseDevice;
  readonly scenes: ReturnType<typeof useScenes>;
}

let seq = 0;
const scene = (): SceneFactory => defineScene(`R${(seq += 1)}`, () => {});
const overlay = (): SceneFactory => defineScene(`RO${(seq += 1)}`, () => {}, { overlay: "modal" });

/** One engine with the input plugin in `mode`, `scenes` registered, the first one entered. */
async function world(scenes: readonly SceneFactory[], mode: Mode): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { "raw-gameplay": gameplay },
      defaultActiveContexts: ["raw-gameplay"],
      eventTarget: target,
      lockHeldOnSceneChange: mode,
    }),
  );
  await engine.startExternal();
  await startScenes(
    engine,
    (registry) => scenes.forEach((s) => registry.register(s)),
    scenes[0]?.sceneName,
  );
  return {
    handle,
    engine,
    target,
    input: engine.inject("input"),
    keyboard: engine.run(() => useKeyboard()),
    mouse: engine.run(() => useMouse()),
    scenes: engine.run(() => useScenes()),
  };
}

function key(w: World, type: "keydown" | "keyup", code: string, repeat = false): void {
  w.target.dispatchEvent(new KeyboardEvent(type, { code, repeat }));
}

function button(w: World, type: "mousedown" | "mouseup"): void {
  w.target.dispatchEvent(new MouseEvent(type, { button: 0 }));
}

/**
 * Runs `n` frames; one `<K|-><J|-><R|-><M|-><A|->` each: raw Space pressed, just pressed, just
 * released (`useKeyboard()`), raw mouse left pressed (`useMouse()`), action Jump pressed.
 */
async function frames(w: World, n: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(FRAME);
    const kb = w.keyboard;
    seen.push(
      (kb.isPressed("Space") ? "K" : "-") +
        (kb.isJustPressed("Space") ? "J" : "-") +
        (kb.isJustReleased("Space") ? "R" : "-") +
        (w.mouse.isButtonPressed(0) ? "M" : "-") +
        (w.input.player(0).action(Jump).isPressed ? "A" : "-"),
    );
  }
  return seen;
}

const count = (seen: readonly string[], at: number, ch: string): number =>
  seen.filter((line) => line[at] === ch).length;

/** Space and mouse left held 3 frames in A, `replace` to B, 5 frames: [raw key, raw mouse, action]. */
async function acrossReplace(mode: Mode): Promise<{ w: World; counts: number[] }> {
  const B = scene();
  const w = await world([scene(), B], mode);
  key(w, "keydown", "Space");
  button(w, "mousedown");
  await frames(w, 3);
  await w.scenes.replace(B.sceneName);
  const held = await frames(w, 5);
  return { w, counts: [count(held, 0, "K"), count(held, 3, "M"), count(held, 4, "A")] };
}

describe('lockHeldOnSceneChange: "all"', () => {
  it('A1 "all": key and mouse button held across a replace read 0 / 0 / 0 frames pressed', async () => {
    const { counts } = await acrossReplace("all");
    expect(counts).toEqual([0, 0, 0]);
  });

  it('A2 "actions" (default) keeps raw reads: 5 / 5 / 0', async () => {
    expect((await acrossReplace("actions")).counts).toEqual([5, 5, 0]);
    expect((await acrossReplace(undefined)).counts).toEqual([5, 5, 0]);
  });

  it("A2 false locks nothing: 5 / 5 / 5", async () => {
    expect((await acrossReplace(false)).counts).toEqual([5, 5, 5]);
  });

  it('A3 under a modal with "all": 0 frames pressed in the menu and 0 at resume', async () => {
    const P = overlay();
    const w = await world([scene(), P], "all");
    key(w, "keydown", "Space");
    button(w, "mousedown");
    await frames(w, 3);
    await w.scenes.push(P.sceneName);
    const menu = await frames(w, 4);
    await w.scenes.back();
    const resume = await frames(w, 4);
    expect([count(menu, 0, "K"), count(menu, 3, "M"), count(menu, 4, "A")]).toEqual([0, 0, 0]);
    expect([count(resume, 0, "K"), count(resume, 3, "M"), count(resume, 4, "A")]).toEqual([
      0, 0, 0,
    ]);
  });

  it("A4 release then press again reads pressed with its edge, and no release edge at the real release", async () => {
    const { w } = await acrossReplace("all");
    key(w, "keyup", "Space");
    button(w, "mouseup");
    expect(await frames(w, 2)).toEqual(["-----", "-----"]);
    key(w, "keydown", "Space");
    button(w, "mousedown");
    expect(await frames(w, 2)).toEqual(["KJ-MA", "K--MA"]);
  });

  it("A4 OS auto-repeat keydown while still held does not unlock", async () => {
    const { w } = await acrossReplace("all");
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      key(w, "keydown", "Space", true);
      seen.push(...(await frames(w, 1)));
    }
    expect(seen).toEqual(["-----", "-----", "-----"]);
  });

  it("A4 a key pressed with no frame before the change is locked too", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    await frames(w, 1);
    key(w, "keydown", "Space");
    await w.scenes.replace(B.sceneName);
    const seen = await frames(w, 2);
    // Still down: an OS auto-repeat keydown is not a new press.
    key(w, "keydown", "Space", true);
    seen.push(...(await frames(w, 1)));
    expect(seen).toEqual(["-----", "-----", "-----"]);
  });

  it("A5 Unhappy: window blur while W is locked clears the lock; W pressed again reads pressed at once", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    key(w, "keydown", "KeyW");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    await frames(w, 1);
    expect(w.keyboard.isPressed("KeyW")).toBe(false);
    window.dispatchEvent(new Event("blur"));
    await frames(w, 1);
    key(w, "keydown", "KeyW");
    await frames(w, 1);
    expect(w.keyboard.isPressed("KeyW")).toBe(true);
    expect(w.keyboard.isJustPressed("KeyW")).toBe(true);
  });

  it("A5 DOM listeners still receive every keydown while the key is locked", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    let seen = 0;
    let prevented = 0;
    const spy = (e: Event): void => {
      seen += 1;
      if (e.defaultPrevented) prevented += 1;
    };
    w.target.addEventListener("keydown", spy);
    try {
      key(w, "keydown", "KeyA");
      await frames(w, 2);
      await w.scenes.replace(B.sceneName);
      for (let i = 0; i < 3; i += 1) {
        w.target.dispatchEvent(
          new KeyboardEvent("keydown", { code: "KeyA", repeat: true, cancelable: true }),
        );
      }
      await frames(w, 1);
      expect([seen, prevented]).toEqual([4, 0]);
      expect(w.keyboard.isPressed("KeyA")).toBe(false);
    } finally {
      w.target.removeEventListener("keydown", spy);
    }
  });

  it("A5 teardown: the device listeners are removed when the engine is disposed", async () => {
    const { w } = await acrossReplace("all");
    key(w, "keyup", "Space");
    await frames(w, 2);
    opened.splice(opened.indexOf(w.handle), 1);
    await w.handle.dispose();
    key(w, "keydown", "Space");
    w.keyboard.update();
    expect(w.keyboard.isPressed("Space")).toBe(false);
  });

  it("A6 side effect: a movement axis held through a door reads 0 until re-press, auto-repeat included", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    key(w, "keydown", "KeyD");
    await frames(w, 3);
    expect(w.input.player(0).action(Move).value.x).toBe(1);
    await w.scenes.replace(B.sceneName);
    const xs: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      if (i > 1) key(w, "keydown", "KeyD", true);
      await frames(w, 1);
      xs.push(w.input.player(0).action(Move).value.x);
    }
    key(w, "keyup", "KeyD");
    await frames(w, 1);
    key(w, "keydown", "KeyD");
    await frames(w, 1);
    xs.push(w.input.player(0).action(Move).value.x);
    expect(xs).toEqual([0, 0, 0, 0, 1]);
  });

  it("A6 side effect: Ctrl held across the change disables Ctrl+S until Ctrl is pressed again", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    key(w, "keydown", "ControlLeft");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    await frames(w, 1);
    key(w, "keydown", "KeyS");
    await frames(w, 1);
    const save = (): boolean => w.input.player(0).action(Save).isPressed;
    expect([w.keyboard.isPressed("ControlLeft"), w.keyboard.isPressed("KeyS"), save()]).toEqual([
      false,
      true,
      false,
    ]);
    key(w, "keyup", "KeyS");
    key(w, "keyup", "ControlLeft");
    await frames(w, 1);
    key(w, "keydown", "ControlLeft");
    key(w, "keydown", "KeyS");
    await frames(w, 1);
    expect(save()).toBe(true);
  });

  it("Happy: W held through a door reads false in the next level until released and pressed again", async () => {
    const B = scene();
    const w = await world([scene(), B], "all");
    key(w, "keydown", "KeyW");
    await frames(w, 3);
    await w.scenes.replace(B.sceneName);
    const read: boolean[] = [];
    for (let i = 0; i < 3; i += 1) {
      await frames(w, 1);
      read.push(w.keyboard.isPressed("KeyW"));
    }
    key(w, "keyup", "KeyW");
    await frames(w, 1);
    read.push(w.keyboard.isPressed("KeyW"));
    key(w, "keydown", "KeyW");
    await frames(w, 1);
    read.push(w.keyboard.isPressed("KeyW"));
    expect(read).toEqual([false, false, false, false, true]);
  });
});

/**
 * Held-button lock on a scene change (`lockHeldOnSceneChange`), ticket #26. Real engine (real
 * WASM), the real scene runtime (`startScenes`, `defineScene`, `useScenes`), the real input plugin
 * and real DOM key events on its event target.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, onTransitionEnter, useScenes, type SceneFactory } from "#gwen/scene";
import {
  bind,
  Composite2D,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
} from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";

type Engine = RealEngineHandle["engine"];

const FRAME = 1 / 60;
const Jump = defineAction("Jump", { type: "button" });
const Move = defineAction("Move", { type: "axis2d" });
const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Move, Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })),
  ],
});
// Registered, never active: the lock covers it too.
const menu = defineInputContext("menu", { priority: 10, bindings: [bind(Jump, Keys.Enter)] });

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
  readonly engine: Engine;
  readonly target: EventTarget;
  readonly input: InputService;
  readonly scenes: ReturnType<typeof useScenes>;
}

let seq = 0;
/** A scene with a fresh name and no content. */
const scene = (): SceneFactory => defineScene(`S${(seq += 1)}`, () => {});
/**
 * A modal overlay whose enter transition lasts until `gate` resolves. `push` of an overlay fires
 * `scene:enter` then `scene:stack` (the one change that fires both), then the transition runs.
 */
const gated = (gate: Promise<void>): SceneFactory =>
  defineScene(`T${(seq += 1)}`, () => onTransitionEnter(() => gate), { overlay: "modal" });
const overlay = (): SceneFactory => defineScene(`O${(seq += 1)}`, () => {}, { overlay: "modal" });
const kept = (): SceneFactory => defineScene(`K${(seq += 1)}`, () => {}, { keepAlive: true });

/** One engine with the input plugin, `scenes` registered, the first one entered. */
async function world(
  scenes: readonly SceneFactory[],
  options: Partial<InputPluginConfig> = {},
): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { gameplay, menu },
      defaultActiveContexts: ["gameplay"],
      eventTarget: target,
      ...options,
    }),
  );
  await engine.startExternal();
  const first = scenes[0]?.sceneName;
  await startScenes(engine, (registry) => scenes.forEach((s) => registry.register(s)), first);
  return { engine, target, input: engine.inject("input"), scenes: engine.run(() => useScenes()) };
}

function key(w: World, type: "keydown" | "keyup", code: string): void {
  w.target.dispatchEvent(new KeyboardEvent(type, { code }));
}

/** Runs `n` frames; one `<P|-><J|-><R|->` of Jump (pressed, just triggered, just released) each. */
async function frames(w: World, n: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(FRAME);
    const jump = w.input.player(0).action(Jump);
    const p = jump.isPressed ? "P" : "-";
    const j = jump.isJustTriggered ? "J" : "-";
    const r = jump.isJustReleased ? "R" : "-";
    seen.push(`${p}${j}${r}`);
  }
  return seen;
}

describe("lockHeldOnSceneChange", () => {
  it("V1 an action held across scenes.replace reads ---- in the next scene until release", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "Space");
    expect(await frames(w, 3)).toEqual(["PJ-", "P--", "P--"]);
    await w.scenes.replace(B.sceneName);
    expect(await frames(w, 3)).toEqual(["---", "---", "---"]);
  });

  it("#67 a key chosen with rebind() and held across scenes.replace reads not pressed until released", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "KeyF");
    await frames(w, 1);
    w.input.player(0).rebind(Jump, 0, "KeyF");
    await frames(w, 1);
    await w.scenes.replace(B.sceneName);
    const held = await frames(w, 3);
    key(w, "keyup", "KeyF");
    await frames(w, 1);
    key(w, "keydown", "KeyF");
    expect([held, await frames(w, 1)]).toEqual([["---", "---", "---"], ["PJ-"]]);
  });

  it("V1 held 0 frames before the change: a press no frame saw is a fresh press in the next scene", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    await frames(w, 1);
    key(w, "keydown", "Space");
    await w.scenes.replace(B.sceneName);
    expect(await frames(w, 2)).toEqual(["PJ-", "P--"]);
  });

  it("V2 release then press again: the action reads pressed with its just-pressed edge, no phantom release", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    const held = await frames(w, 2);
    key(w, "keyup", "Space");
    const released = await frames(w, 2);
    key(w, "keydown", "Space");
    const pressed = await frames(w, 2);
    expect([...held, ...released, ...pressed]).toEqual(["---", "---", "---", "---", "PJ-", "P--"]);
  });

  it("V2 a second scene change while still locked keeps the lock", async () => {
    const B = scene();
    const C = scene();
    const w = await world([scene(), B, C]);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    const inB = await frames(w, 1);
    await w.scenes.replace(C.sceneName);
    const inC = await frames(w, 2);
    key(w, "keyup", "Space");
    await frames(w, 1);
    key(w, "keydown", "Space");
    const repress = await frames(w, 1);
    expect([...inB, ...inC, ...repress]).toEqual(["---", "---", "---", "PJ-"]);
  });

  it("V3 default option: the raw keyboard read is unchanged across the change (5 of 5 frames)", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    const raw: boolean[] = [];
    const jump: boolean[] = [];
    for (let i = 0; i < 5; i += 1) {
      await frames(w, 1);
      raw.push(w.input.keyboard.isPressed(Keys.Space));
      jump.push(w.input.player(0).action(Jump).isPressed);
    }
    expect({ raw, jump }).toEqual({
      raw: [true, true, true, true, true],
      jump: [false, false, false, false, false],
    });
  });

  it("V4 an axis action held across the change keeps its value", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "KeyD");
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    const jump = await frames(w, 1);
    expect({ move: w.input.player(0).action(Move).value, jump }).toEqual({
      move: { x: 1, y: 0 },
      jump: ["---"],
    });
  });

  it("V5 a key pressed during the enter transition of an overlay, after scene:enter, is not swallowed", async () => {
    let open = (): void => {};
    const B = gated(new Promise<void>((resolve) => (open = resolve)));
    const w = await world([scene(), B]);
    let entered = false;
    w.engine.hooks.hook("scene:enter", () => void (entered = true));
    await frames(w, 1);
    const going = w.scenes.push(B.sceneName);
    for (let i = 0; i < 50 && !entered; i += 1) await Promise.resolve();
    const during = await frames(w, 1);
    key(w, "keydown", "Space");
    during.push(...(await frames(w, 2)));
    open();
    await going;
    const after = await frames(w, 2);
    expect({ entered, frames: [...during, ...after] }).toEqual({
      entered: true,
      frames: ["---", "PJ-", "P--", "P--", "P--"],
    });
  });

  it("V5 a key held into the enter transition of an overlay is locked through it", async () => {
    let open = (): void => {};
    const B = gated(new Promise<void>((resolve) => (open = resolve)));
    const w = await world([scene(), B]);
    const order: string[] = [];
    w.engine.hooks.hook("scene:enter", () => void order.push("enter"));
    w.engine.hooks.hook("scene:stack", () => void order.push("stack"));
    key(w, "keydown", "Space");
    await frames(w, 2);
    const going = w.scenes.push(B.sceneName);
    for (let i = 0; i < 50 && !order.includes("enter"); i += 1) await Promise.resolve();
    const during = await frames(w, 2);
    order.push("frames");
    open();
    await going;
    const after = await frames(w, 1);
    expect({ order, frames: [...during, ...after] }).toEqual({
      order: ["enter", "stack", "frames"],
      frames: ["---", "---", "---"],
    });
  });

  it("V5 an overlay opened while the key is held locks it", async () => {
    const P = overlay();
    const w = await world([scene(), P]);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.push(P.sceneName);
    expect(await frames(w, 2)).toEqual(["---", "---"]);
  });

  it("V5 back() closing an overlay (scene:stack only) locks a key pressed in the overlay", async () => {
    const P = overlay();
    const w = await world([scene(), P]);
    await w.scenes.push(P.sceneName);
    await frames(w, 1);
    key(w, "keydown", "Space");
    await frames(w, 2);
    const hooks: string[] = [];
    w.engine.hooks.hook("scene:enter", () => void hooks.push("enter"));
    w.engine.hooks.hook("scene:stack", () => void hooks.push("stack"));
    await w.scenes.back();
    expect({ hooks, frames: await frames(w, 2) }).toEqual({
      hooks: ["stack"],
      frames: ["---", "---"],
    });
  });

  it("V5 back() to a kept scene (scene:enter after the wake, no scene:stack) locks a key held in the scene left", async () => {
    const A = kept();
    const B = scene();
    const w = await world([A, B]);
    await w.scenes.push(B.sceneName);
    await frames(w, 1);
    key(w, "keydown", "Space");
    await frames(w, 2);
    const hooks: string[] = [];
    w.engine.hooks.hook("scene:enter", () => void hooks.push("enter"));
    w.engine.hooks.hook("scene:stack", () => void hooks.push("stack"));
    await w.scenes.back();
    expect({ hooks, frames: await frames(w, 2) }).toEqual({
      hooks: ["enter"],
      frames: ["---", "---"],
    });
  });

  it("Unhappy: pause key held, push then back one frame later: neither the menu nor the level sees a new press", async () => {
    const P = overlay();
    const w = await world([scene(), P]);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.push(P.sceneName);
    const inMenu = await frames(w, 1);
    await w.scenes.back(); // closes the overlay: scene:stack only
    const inLevel = await frames(w, 2);
    expect({ inMenu, inLevel }).toEqual({ inMenu: ["---"], inLevel: ["---", "---"] });
  });

  it("Scope: the lock covers a registered context that is not active at the change", async () => {
    const B = scene();
    const w = await world([scene(), B]);
    key(w, "keydown", "Enter");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    w.input.player(0).activateContext("menu");
    expect(await frames(w, 2)).toEqual(["---", "---"]);
  });

  it("V6 lockHeldOnSceneChange: false gives 5 of 5 frames pressed in the next scene", async () => {
    const B = scene();
    const w = await world([scene(), B], { lockHeldOnSceneChange: false });
    key(w, "keydown", "Space");
    await frames(w, 2);
    await w.scenes.replace(B.sceneName);
    expect(await frames(w, 5)).toEqual(["P--", "P--", "P--", "P--", "P--"]);
  });

  it("V7 two engines: a change in engine A does not lock engine B", async () => {
    const B = scene();
    const a = await world([scene(), B]);
    const b = await world([scene(), scene()]);
    key(a, "keydown", "Space");
    key(b, "keydown", "Space");
    await frames(a, 1);
    await frames(b, 1);
    await a.scenes.replace(B.sceneName);
    expect({ a: await frames(a, 2), b: await frames(b, 2) }).toEqual({
      a: ["---", "---"],
      b: ["P--", "P--"],
    });
  });
});

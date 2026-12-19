/**
 * Held-button lock on a scene change (`lockHeldOnSceneChange`), ticket #26. Real engine (real
 * WASM), the real input plugin, real DOM key events on its event target.
 *
 * The scene changes are the scene hooks the plugin reads, fired in the order the scene runtime of
 * `@gwenjs/core` fires them: `scene:enter`, then the enter transition, then `scene:stack` for an
 * entry; `scene:stack` alone for an overlay opened or closed and for `back()` to a kept scene.
 * The navigator of `useScenes()` gets its scenes only from `startScenes` of
 * `@gwenjs/core/bootstrap`, an entry a test of this repo may not import (leaving-core rule).
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import type { SceneStackEntry } from "@gwenjs/schema";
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
}

async function world(options: Partial<InputPluginConfig> = {}): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: [gameplay, menu],
      defaultActiveContexts: ["gameplay"],
      eventTarget: target,
      ...options,
    }),
  );
  await engine.startExternal();
  return { engine, target, input: engine.inject("input") };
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

const entry = (name: string, kind: SceneStackEntry["kind"]): SceneStackEntry => ({
  name,
  kind,
  state: "active",
  options: {},
});

/** `scene:stack` with a base scene, then the overlays. */
async function stack(w: World, base: string, overlays: readonly string[] = []): Promise<void> {
  const entries = [entry(base, "scene"), ...overlays.map((name) => entry(name, "modal"))];
  await w.engine.hooks.callHook(
    "scene:stack",
    entries.map((e) => e.name),
    entries,
  );
}

/** `scenes.replace(name)`: `scene:enter`, `between` (the enter transition), `scene:stack`. */
async function replace(w: World, name: string, between?: () => Promise<unknown>): Promise<void> {
  await w.engine.hooks.callHook("scene:enter", name, undefined);
  await between?.();
  await stack(w, name);
}

describe("lockHeldOnSceneChange", () => {
  it("V1 an action held across scenes.replace reads ---- in the next scene until release", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    expect(await frames(w, 3)).toEqual(["PJ-", "P--", "P--"]);
    await replace(w, "B");
    expect(await frames(w, 3)).toEqual(["---", "---", "---"]);
  });

  it("V1 held 0 frames before the change: a press no frame saw is a fresh press in the next scene", async () => {
    const w = await world();
    await frames(w, 1);
    key(w, "keydown", "Space");
    await replace(w, "B");
    expect(await frames(w, 2)).toEqual(["PJ-", "P--"]);
  });

  it("V2 release then press again: the action reads pressed with its just-pressed edge, no phantom release", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    await replace(w, "B");
    const held = await frames(w, 2);
    key(w, "keyup", "Space");
    const released = await frames(w, 2);
    key(w, "keydown", "Space");
    const pressed = await frames(w, 2);
    expect([...held, ...released, ...pressed]).toEqual(["---", "---", "---", "---", "PJ-", "P--"]);
  });

  it("V2 a second scene change while still locked keeps the lock", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    await replace(w, "B");
    const inB = await frames(w, 1);
    await replace(w, "C");
    const inC = await frames(w, 2);
    key(w, "keyup", "Space");
    await frames(w, 1);
    key(w, "keydown", "Space");
    const repress = await frames(w, 1);
    expect([...inB, ...inC, ...repress]).toEqual(["---", "---", "---", "PJ-"]);
  });

  it("V3 default option: the raw keyboard read is unchanged across the change (5 of 5 frames)", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    await replace(w, "B");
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
    const w = await world();
    key(w, "keydown", "KeyD");
    key(w, "keydown", "Space");
    await frames(w, 2);
    await replace(w, "B");
    const jump = await frames(w, 1);
    expect({ move: w.input.player(0).action(Move).value, jump }).toEqual({
      move: { x: 1, y: 0 },
      jump: ["---"],
    });
  });

  it("V5 a key pressed during the enter transition, after scene:enter, is not swallowed", async () => {
    const w = await world();
    await frames(w, 1);
    const during: string[] = [];
    await replace(w, "B", async () => {
      during.push(...(await frames(w, 1)));
      key(w, "keydown", "Space");
      during.push(...(await frames(w, 2)));
    });
    const after = await frames(w, 2);
    expect([...during, ...after]).toEqual(["---", "PJ-", "P--", "P--", "P--"]);
  });

  it("V5 a key held into the enter transition is locked from scene:enter, before scene:stack", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    const during: string[] = [];
    await replace(w, "B", async () => {
      during.push(...(await frames(w, 2)));
    });
    const after = await frames(w, 1);
    expect([...during, ...after]).toEqual(["---", "---", "---"]);
  });

  it("V5 an overlay opened while the key is held (scene:stack only) locks it", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    await stack(w, "A", ["Pause"]);
    expect(await frames(w, 2)).toEqual(["---", "---"]);
  });

  it("V5 back() to a kept scene (scene:stack only) locks a key held in the scene left", async () => {
    const w = await world();
    await replace(w, "B");
    await frames(w, 1);
    key(w, "keydown", "Space");
    await frames(w, 2);
    await stack(w, "A");
    expect(await frames(w, 2)).toEqual(["---", "---"]);
  });

  it("Unhappy: pause key held, push then back one frame later: neither the menu nor the level sees a new press", async () => {
    const w = await world();
    key(w, "keydown", "Space");
    await frames(w, 2);
    await stack(w, "A", ["Pause"]);
    const inMenu = await frames(w, 1);
    await stack(w, "A");
    const inLevel = await frames(w, 2);
    expect({ inMenu, inLevel }).toEqual({ inMenu: ["---"], inLevel: ["---", "---"] });
  });

  it("Scope: the lock covers a registered context that is not active at the change", async () => {
    const w = await world();
    key(w, "keydown", "Enter");
    await frames(w, 2);
    await replace(w, "B");
    w.input.player(0).activateContext("menu");
    expect(await frames(w, 2)).toEqual(["---", "---"]);
  });

  it("V6 lockHeldOnSceneChange: false gives 5 of 5 frames pressed in the next scene", async () => {
    const w = await world({ lockHeldOnSceneChange: false });
    key(w, "keydown", "Space");
    await frames(w, 2);
    await replace(w, "B");
    expect(await frames(w, 5)).toEqual(["P--", "P--", "P--", "P--", "P--"]);
  });

  it("V7 two engines: a change in engine A does not lock engine B", async () => {
    const a = await world();
    const b = await world();
    key(a, "keydown", "Space");
    key(b, "keydown", "Space");
    await frames(a, 1);
    await frames(b, 1);
    await replace(a, "B");
    expect({ a: await frames(a, 2), b: await frames(b, 2) }).toEqual({
      a: ["---", "---"],
      b: ["P--", "P--"],
    });
  });
});

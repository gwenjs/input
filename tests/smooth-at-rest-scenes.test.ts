/**
 * Ticket #125, with scenes: a context that a scene suspends then gives back, and a scene change.
 * Real engine, real scene runtime, real input plugin and a gamepad.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { defineScene, useScenes, type SceneFactory, type SceneOptions } from "#gwen/scene";
import {
  AllOf,
  bind,
  DeadZone,
  DoubleTap,
  defineAction,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  InputPlugin,
  Keys,
  Smooth,
  Tap,
  Toggle,
  usePlayer,
} from "../src/index.js";
import type { BindingEntry, InteractionDescriptor } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";
import { makePad } from "./fixtures/pad.js";

const jump = defineAction("Jump", { type: "button" });
const dash = defineAction("Dash", { type: "button" });
const walk = defineAction("Walk", { type: "axis1d" });
const LOCKS = [true, false] as const;

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  for (const handle of opened.splice(0)) await handle.dispose();
});

let seq = 0;
const scene = (setup: () => void = () => {}, options: SceneOptions = {}): SceneFactory =>
  defineScene(`Sar${(seq += 1)}`, setup, options);
const opensGame = (): SceneFactory => scene(() => usePlayer(0).activateContext("game"));

const declared: BindingEntry[] = [
  bind(walk, GamepadStick.LeftX, { processors: [Smooth(0.5)] }),
  bind(dash, GamepadButtons.South, { interactions: [DoubleTap()] }),
  bind(jump, GamepadStick.Left, { processors: [Smooth(0.2), DeadZone(0.5)] }),
];

/** `global`: the context is active from the start, with no scene that owns it. */
async function open(
  scenes: SceneFactory[],
  lockHeldOnSceneChange: boolean,
  global = false,
  bindings = declared,
) {
  const pad = makePad();
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { game: defineInputContext("game", { priority: 0, bindings }) },
      defaultActiveContexts: global ? ["game"] : [],
      eventTarget,
      lockHeldOnSceneChange,
    }),
  );
  await engine.startExternal();
  await startScenes(engine, (r) => scenes.forEach((s) => r.register(s)), scenes[0]?.sceneName);
  const player = engine.inject("input").player(0);
  return {
    scenes: engine.run(() => useScenes()),
    button: (number: number, pressed: boolean) =>
      void (pad.buttons[number] = { pressed, touched: pressed, value: pressed ? 1 : 0 }),
    shift: () =>
      void eventTarget.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.ShiftLeft })),
    /** The stick from now on. */
    push: (x: number) => void (pad.axes[0] = x),
    /** Presses the south button for one frame and lets it go. Gives what `Dash` reads. */
    async tap(): Promise<string> {
      this.button(0, true);
      await engine.advance(1 / 60);
      const seen = readButton(player, dash);
      this.button(0, false);
      await engine.advance(1 / 60);
      return seen + readButton(player, dash);
    },
    /** What `Walk` and `Jump` read in each frame. */
    async frames(count: number): Promise<{ walk: number[]; jump: string[] }> {
      const seen: { walk: number[]; jump: string[] } = { walk: [], jump: [] };
      for (let i = 0; i < count; i += 1) {
        await engine.advance(1 / 60);
        seen.walk.push(player.action(walk).value);
        seen.jump.push(readButton(player, jump));
      }
      return seen;
    },
  };
}
const rest = (count: number): string[] => Array.from({ length: count }, () => "---");

describe("#125 a context that a scene suspends, then gives back", () => {
  async function pause(lock: boolean) {
    const pauseMenu = scene(undefined, { overlay: "modal" });
    const w = await open([opensGame(), pauseMenu], lock);
    w.push(1);
    expect((await w.frames(20)).jump).toContain("PJ-");
    await w.scenes.push(pauseMenu.sceneName);
    await w.frames(3);
    return w;
  }

  it.each(LOCKS)("an axis let go under the overlay reads 0 at once (lock %s)", async (lock) => {
    const w = await pause(lock);
    w.push(0);
    await w.frames(1);
    await w.scenes.back();
    expect((await w.frames(2)).walk).toEqual([0, 0]);
  });

  it.each(LOCKS)("an axis still held starts again from 0 (lock %s)", async (lock) => {
    const w = await pause(lock);
    await w.scenes.back();
    expect((await w.frames(3)).walk).toEqual([0.5, 0.75, 0.875]);
  });

  it.each(LOCKS)("the same for a scene that slept (lock %s)", async (lock) => {
    const map = scene();
    const level = scene(() => usePlayer(0).activateContext("game"), { keepAlive: true });
    const w = await open([level, map], lock);
    w.push(1);
    await w.frames(10);
    await w.scenes.push(map.sceneName);
    w.push(0);
    await w.frames(1);
    await w.scenes.back();
    expect((await w.frames(2)).walk).toEqual([0, 0]);
  });

  it("a button on a smoothed stick, pushed under the overlay, waits for its release", async () => {
    const overlay = scene(undefined, { overlay: "modal" });
    const w = await open([opensGame(), overlay], true);
    await w.scenes.push(overlay.sceneName);
    w.push(1);
    await w.frames(1);
    await w.scenes.back();
    expect((await w.frames(30)).jump).toEqual(rest(30));
    w.push(0);
    expect((await w.frames(10)).jump).toEqual(rest(10));
    w.push(1);
    expect((await w.frames(10)).jump).toContain("PJ-");
  });

  it("with no lock, the button that is still held goes on, with no edge", async () => {
    const w = await pause(false);
    await w.scenes.back();
    expect((await w.frames(3)).jump).toEqual(["P--", "P--", "P--"]);
  });

  it("with no lock, a stick let go under the overlay is up in the first frame, with no release", async () => {
    const w = await pause(false);
    w.push(0);
    await w.frames(1);
    await w.scenes.back();
    expect((await w.frames(3)).jump).toEqual(rest(3));
  });

  it("#128 with no lock, a stick let go just before the overlay is up after it, with no release", async () => {
    const pauseMenu = scene(undefined, { overlay: "modal" });
    const w = await open([opensGame(), pauseMenu], false);
    w.push(1);
    await w.frames(20);
    w.push(0);
    const before = (await w.frames(1)).jump;
    await w.scenes.push(pauseMenu.sceneName);
    await w.frames(1);
    await w.scenes.back();
    expect([before, (await w.frames(3)).jump]).toEqual([["P--"], rest(3)]);
  });
});

describe("#125 a scene change", () => {
  it.each(LOCKS)(
    "an axis starts from 0 in a scene that opens its context (lock %s)",
    async (lock) => {
      const [title, next] = [scene(), opensGame()];
      const w = await open([opensGame(), title, next], lock);
      w.push(1);
      await w.frames(10);
      await w.scenes.replace(title.sceneName);
      await w.frames(1);
      await w.scenes.replace(next.sceneName);
      expect((await w.frames(2)).walk).toEqual([0.5, 0.75]);
    },
  );

  it("a context that the next scene opens too stays open: its axis keeps its smoothing", async () => {
    const next = opensGame();
    const w = await open([opensGame(), next], true);
    w.push(1);
    await w.frames(3);
    await w.scenes.replace(next.sceneName);
    expect((await w.frames(1)).walk).toEqual([0.9375]);
  });

  it("a context that no scene owns stays open: its axis keeps its smoothing", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true);
    w.push(1);
    expect((await w.frames(3)).walk).toEqual([0.5, 0.75, 0.875]);
    await w.scenes.replace(next.sceneName);
    expect((await w.frames(1)).walk).toEqual([0.9375]);
  });

  it("a held stick waits for its release, and leaves nothing after it", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true);
    w.push(1);
    await w.frames(1);
    await w.scenes.replace(next.sceneName);
    expect((await w.frames(20)).jump).toEqual(rest(20));
    w.push(0);
    expect((await w.frames(10)).jump).toEqual(rest(10));
    w.push(1);
    expect((await w.frames(10)).jump).toContain("PJ-");
  });

  it("a stick let go just before the change presses nothing after it, with no release", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true);
    w.push(1);
    await w.frames(20);
    w.push(0);
    expect((await w.frames(1)).jump).toEqual(["P--"]);
    await w.scenes.replace(next.sceneName);
    expect((await w.frames(5)).jump).toEqual(rest(5));
  });

  it("a button with no Smooth keeps its first tap of a DoubleTap", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true);
    expect(await w.tap()).not.toContain("J");
    await w.scenes.replace(next.sceneName);
    expect(await w.tap()).toContain("J");
  });

  /** One smoothed stick on `Jump`, in a context that stays open. */
  const stick = (...interactions: InteractionDescriptor[]): BindingEntry[] => [
    bind(jump, GamepadStick.Left, { processors: [Smooth(0.2), DeadZone(0.5)], interactions }),
  ];

  it("a held stick waits for its release when only the key of its AllOf is up (#137)", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true, stick(AllOf(Keys.ShiftLeft)));
    w.push(1);
    await w.frames(20);
    await w.scenes.replace(next.sceneName);
    w.shift();
    const held = (await w.frames(2)).jump;
    w.push(0);
    await w.frames(1);
    w.push(1);
    expect([held, (await w.frames(6)).jump.includes("PJ-")]).toEqual([rest(2), true]);
  });

  it("a Toggle that is on stays on when the stick is let go just before", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true, stick(Toggle()));
    w.push(1);
    await w.frames(20);
    w.push(0);
    expect((await w.frames(1)).jump).toEqual(["P--"]);
    await w.scenes.replace(next.sceneName);
    expect((await w.frames(10)).jump).toEqual(Array.from({ length: 10 }, () => "P--"));
  });

  it("a stick let go just before, and pushed again at once, is a new press", async () => {
    const next = scene();
    const w = await open([scene(), next], true, true);
    w.push(1);
    await w.frames(20);
    w.push(0);
    await w.frames(1);
    await w.scenes.replace(next.sceneName);
    w.push(1);
    expect((await w.frames(6)).jump).toContain("PJ-");
  });

  it.each([
    ["DoubleTap keeps its first tap", DoubleTap({ maxGap: 1 }), 4, 6, "J"],
    ["Tap gives its release", Tap(), 4, 1, "R"],
  ])("a smoothed stick at rest: %s", async (_, how, pushed, up, edge) => {
    const next = scene();
    const w = await open([scene(), next], true, true, stick(how));
    w.push(1);
    await w.frames(pushed);
    w.push(0);
    await w.frames(up);
    await w.scenes.replace(next.sceneName);
    // The first frame, then a second push.
    const seen = (await w.frames(1)).jump;
    w.push(1);
    seen.push(...(await w.frames(4)).jump);
    w.push(0);
    seen.push(...(await w.frames(4)).jump);
    expect(seen.find((read) => read !== "---")).toContain(edge);
  });
});

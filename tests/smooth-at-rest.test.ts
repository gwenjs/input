/**
 * Ticket #125: `Smooth` starts from rest when its context opens, and a smoothed stick that is held
 * is no press until it is released once. Real engine, real input plugin, DOM events and a gamepad.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  Composite,
  Composite2D,
  DeadZone,
  defineAction,
  GamepadStick,
  Keys,
  Smooth,
} from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

afterEach(closeLevels);

const jump = defineAction("Jump", { type: "button" });
const ok = defineAction("Ok", { type: "button" });
const walk = defineAction("Walk", { type: "axis1d" });
const move = defineAction("Move", { type: "axis2d" });

const ad = Composite({ negative: Keys.A, positive: Keys.D });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
// Slow: what is left after a release is a press for some frames.
const processors = [Smooth(0.1), DeadZone(0.5)];
const smoothStick = (): BindingEntry => bind(jump, GamepadStick.Left, { processors });

const open = (...bindings: BindingEntry[]) => openLevels({ game: [0, bindings] });
type World = Awaited<ReturnType<typeof openLevels>>;

/** What `Jump` reads in each of these frames, with no word for a frame at rest. */
async function presses(w: World, frames: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < frames; i += 1) seen.push(await w.frame(jump));
  return seen.filter((read) => read !== "---");
}

/** The stick is held: no press. Let go: nothing is left of it. Then a new push is a press. */
async function waitsForRelease(w: World): Promise<void> {
  expect(await presses(w, 30)).toEqual([]);
  w.pad.axes[0] = 0;
  expect(await presses(w, 10)).toEqual([]);
  w.pad.axes[0] = 1;
  expect((await presses(w, 10))[0]).toBe("PJ-");
}

describe("#125 a smoothed axis, when its context opens", () => {
  it("reads 0 in the first frame when the key was let go while the context was off", async () => {
    const w = await open(
      bind(walk, ad, { processors: [Smooth(0.1)] }),
      bind(move, wasd, { processors: [Smooth(0.1)] }),
    );
    w.down(Keys.D);
    for (let i = 0; i < 30; i += 1) await w.frame();
    expect(w.player.action(walk).value).toBeGreaterThan(0.9);
    w.player.deactivateContext("game");
    await w.frame();
    w.up(Keys.D);
    await w.frame();
    w.player.activateContext("game");
    await w.frame();
    expect(w.player.action(walk).value).toBe(0);
    expect(w.player.action(move).value).toEqual({ x: 0, y: 0 });
  });

  it("starts again from 0 and goes up when the key is still held", async () => {
    const w = await open(bind(walk, ad, { processors: [Smooth(0.5)] }));
    w.down(Keys.D);
    for (let i = 0; i < 10; i += 1) await w.frame();
    w.player.deactivateContext("game");
    await w.frame();
    w.player.activateContext("game");
    const seen: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      await w.frame();
      seen.push(w.player.action(walk).value);
    }
    expect(seen).toEqual([0.5, 0.75, 0.875]);
  });

  it("starts from 0 with a key chosen by rebind() too", async () => {
    const w = await open(bind(walk, ad, { processors: [Smooth(0.5)] }));
    w.player.rebind(walk, 0, Composite({ negative: Keys.ArrowLeft, positive: Keys.ArrowRight }));
    w.down(Keys.ArrowRight);
    for (let i = 0; i < 10; i += 1) await w.frame();
    w.player.deactivateContext("game");
    w.up(Keys.ArrowRight);
    await w.frame();
    w.player.activateContext("game");
    await w.frame();
    expect(w.player.action(walk).value).toBe(0);
  });
});

describe("#125 a context that stays open keeps its smoothing", () => {
  it.each<[string, (w: World) => void]>([
    ["another context opens", (w) => w.player.activateContext("other")],
    ["it is activated again", (w) => w.player.activateContext("game")],
    ["another context with the same binding object opens", (w) => w.player.activateContext("same")],
  ])("%s", async (_, change) => {
    const smooth = bind(walk, ad, { processors: [Smooth(0.5)] });
    const w = await openLevels(
      { game: [0, [smooth]], same: [0, [smooth]], other: [10, [bind(ok, Keys.Enter)]] },
      ["game"],
    );
    w.down(Keys.D);
    for (let i = 0; i < 3; i += 1) await w.frame();
    expect(w.player.action(walk).value).toBe(0.875);
    change(w);
    await w.frame();
    expect(w.player.action(walk).value).toBeGreaterThan(0.93);
  });
});

describe("#125 a button on a smoothed stick that is held", () => {
  it("does not start before the stick is released once, when its context opens", async () => {
    const w = await openLevels({ game: [0, [smoothStick()]] }, []);
    w.pad.axes[0] = 1;
    await w.frame();
    w.player.activateContext("game");
    await waitsForRelease(w);
  });

  it("the same when the button was pressed before its context closed", async () => {
    const w = await open(smoothStick());
    w.pad.axes[0] = 1;
    expect(await presses(w, 10)).toContain("PJ-");
    w.player.deactivateContext("game");
    await w.frame();
    w.player.activateContext("game");
    await waitsForRelease(w);
  });

  it("the same when a menu closes and gives the stick back", async () => {
    const menu = bind(ok, GamepadStick.Left);
    const w = await openLevels({ game: [0, [smoothStick()]], menu: [10, [menu]] });
    w.pad.axes[0] = 1;
    await w.frame();
    w.player.deactivateContext("menu");
    await waitsForRelease(w);
  });

  it("the same when the gamepad changes hands with assignDevice()", async () => {
    const w = await openLevels({ game: [0, [smoothStick()]] }, ["game"], 2);
    // The second player has the first gamepad at the start.
    w.pad.axes[0] = 1;
    await w.frame();
    expect(w.player.action(jump).isPressed).toBe(false);
    w.player.assignDevice("gamepad", 0);
    await waitsForRelease(w);
  });

  it("the same when the declared stick comes back with resetBindings()", async () => {
    const w = await open(smoothStick());
    w.player.rebind(jump, 0, GamepadStick.Right);
    w.pad.axes[0] = 1;
    await w.frame();
    w.player.resetBindings();
    await waitsForRelease(w);
  });

  it("a stick let go while its context is off presses nothing when it opens", async () => {
    const w = await open(smoothStick());
    w.pad.axes[0] = 1;
    expect(await presses(w, 20)).toContain("PJ-");
    w.player.deactivateContext("game");
    w.pad.axes[0] = 0;
    await w.frame();
    w.player.activateContext("game");
    expect(await presses(w, 10)).toEqual([]);
  });

  it.each([
    ["seen by a frame", 5],
    ["that no frame saw", 0],
  ])("the keys of a composite, %s: nothing is left after the release", async (_, before) => {
    const keys = bind(jump, wasd, { processors });
    const w = await openLevels({ game: [0, [keys]] }, []);
    w.down(Keys.D);
    for (let i = 0; i < before; i += 1) await w.frame();
    w.player.activateContext("game");
    expect(await presses(w, 20)).toEqual([]);
    w.up(Keys.D);
    expect(await presses(w, 10)).toEqual([]);
    w.down(Keys.D);
    expect((await presses(w, 10))[0]).toBe("PJ-");
  });

  it("keys chosen by rebind() while one is held: nothing is left after the release", async () => {
    const arrows = Composite2D({
      up: Keys.ArrowUp,
      down: Keys.ArrowDown,
      left: Keys.ArrowLeft,
      right: Keys.ArrowRight,
    });
    const w = await open(bind(jump, arrows, { processors }));
    w.down(Keys.D);
    await w.frame();
    w.player.rebind(jump, 0, wasd);
    expect(await presses(w, 20)).toEqual([]);
    w.up(Keys.D);
    expect(await presses(w, 10)).toEqual([]);
    w.down(Keys.D);
    expect((await presses(w, 10))[0]).toBe("PJ-");
  });

  it("a stick held under its dead zone waits for nothing", async () => {
    const w = await openLevels({ game: [0, [smoothStick()]] }, []);
    w.pad.axes[0] = 0.3;
    await w.frame();
    w.player.activateContext("game");
    expect(await presses(w, 10)).toEqual([]);
    w.pad.axes[0] = 1;
    expect((await presses(w, 10))[0]).toBe("PJ-");
  });
});

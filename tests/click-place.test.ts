/**
 * The place of a click, and the menu of the browser (#177). Real engine, real plugin, DOM events.
 * With no renderer, the game is what the plugin listens to, and its points are those of the page.
 * A game that a renderer shows is in `e2e/click-place.pw.ts`.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  InputRecording,
  Keys,
  MouseButton,
  MousePressPosition,
  MouseReleasePosition,
} from "../src/index.js";
import type { BindingSource, InputPluginConfig } from "../src/index.js";
import { closeWorlds, frame, openWorld, type World } from "./fixtures/touch-world.js";

afterEach(closeWorlds);

const { Left, Middle, Right } = MouseButton;
const event = (type: string, x: number, y: number, button = 0): MouseEvent =>
  new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true });
const fire = (w: World, ...args: Parameters<typeof event>): boolean =>
  w.target.dispatchEvent(event(...args));
const mouseOf = (w: World) => w.handle.engine.inject("input").mouse;

const Order = defineAction("CpOrder", { type: "button" });
const OrderAt = defineAction("CpOrderAt", { type: "axis2d" });
const DropAt = defineAction("CpDropAt", { type: "axis2d" });
/** Made in each test: with no source for a place, the other tests can still run. */
const orders = () =>
  defineInputContext("cp-orders", {
    priority: 0,
    bindings: [
      bind(Order, Right),
      bind(OrderAt, MousePressPosition(Right)),
      bind(DropAt, MouseReleasePosition(Right)),
    ],
  });
/** What the actions say in this frame: the order, then where it was pressed and released. */
const readOrder = (w: World) => {
  const player = w.handle.engine.inject("input").player(0);
  const { x, y } = player.action(OrderAt).value;
  const drop = player.action(DropAt).value;
  return [player.action(Order).isJustTriggered, x, y, drop.x, drop.y];
};

describe("the place of a click (#177)", () => {
  it("a click, then a move before the step: the place is the one of the click", async () => {
    const w = await openWorld();
    fire(w, "mousedown", 10, 20, 2);
    fire(w, "mouseup", 10, 20, 2);
    fire(w, "mousemove", 300, 200);
    await frame(w);
    const mouse = mouseOf(w);
    expect(mouse.getPressPosition(Right)).toEqual({ x: 10, y: 20 });
    expect(mouse.getReleasePosition(Right)).toEqual({ x: 10, y: 20 });
    expect(mouse.position).toMatchObject({ x: 300, y: 200 });
  });

  it("a press and a release at two places: each has its own, and the press stays during the drag", async () => {
    const w = await openWorld();
    const mouse = mouseOf(w);
    fire(w, "mousedown", 10, 20);
    await frame(w);
    fire(w, "mousemove", 50, 60);
    await frame(w);
    const during = { ...mouse.getPressPosition(Left) };
    fire(w, "mouseup", 70, 80);
    fire(w, "mousemove", 90, 90);
    await frame(w);
    expect([during, mouse.getPressPosition(0), mouse.getReleasePosition(0)]).toEqual([
      { x: 10, y: 20 },
      { x: 10, y: 20 },
      { x: 70, y: 80 },
    ]);
  });

  it("two clicks in one step: the last one is kept", async () => {
    const w = await openWorld();
    for (const at of [10, 200]) {
      fire(w, "mousedown", at, at);
      fire(w, "mouseup", at + 1, at + 1);
    }
    await frame(w);
    const mouse = mouseOf(w);
    expect([mouse.getPressPosition(Left), mouse.getReleasePosition(Left)]).toEqual([
      { x: 200, y: 200 },
      { x: 201, y: 201 },
    ]);
  });

  it("each button has its place, and 0, 0 before its first press", async () => {
    const w = await openWorld();
    fire(w, "mousedown", 10, 20, 0);
    fire(w, "mousedown", 30, 40, 2);
    await frame(w);
    const places = [Left, Right, Middle].map((button) => mouseOf(w).getPressPosition(button));
    expect(places).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
      { x: 0, y: 0 },
    ]);
  });

  it("a release that follows no press of the game moves no place", async () => {
    const w = await openWorld({ target: window });
    fire(w, "mousedown", 10, 20);
    fire(w, "mouseup", 10, 20);
    const button = document.body.appendChild(document.createElement("button"));
    try {
      button.dispatchEvent(event("mousedown", 300, 300));
      button.dispatchEvent(event("mouseup", 300, 300));
    } finally {
      button.remove();
    }
    await frame(w);
    const mouse = mouseOf(w);
    expect([mouse.getPressPosition(Left), mouse.getReleasePosition(Left)]).toEqual([
      { x: 10, y: 20 },
      { x: 10, y: 20 },
    ]);
  });

  it("a second click makes no new object", async () => {
    const w = await openWorld();
    fire(w, "mousedown", 10, 20);
    const first = mouseOf(w).getPressPosition(Left);
    fire(w, "mouseup", 10, 20);
    fire(w, "mousedown", 30, 40);
    expect(mouseOf(w).getPressPosition(Left)).toBe(first);
  });

  it("the recording gives the same places when it is played in another game", async () => {
    const live = await openWorld({ contexts: [orders()] });
    const { recorder } = live.handle.engine.inject("input");
    recorder.start();
    const seen: unknown[] = [];
    const step = async () => {
      await frame(live);
      seen.push(readOrder(live));
    };
    await step();
    fire(live, "mousedown", 10, 20, 2);
    fire(live, "mousemove", 300, 200);
    await step();
    fire(live, "mouseup", 70, 80, 2);
    await step();
    recorder.stop();
    const json = InputRecording.toJSON(recorder.export());

    const replay = await openWorld({ contexts: [orders()] });
    const { playback } = replay.handle.engine.inject("input");
    playback.load(InputRecording.fromJSON(JSON.parse(json)));
    playback.play();
    const played: unknown[] = [];
    for (let i = 0; i < seen.length; i += 1) {
      await frame(replay);
      played.push(readOrder(replay));
    }
    expect(seen).toEqual([
      [false, 0, 0, 0, 0],
      [true, 10, 20, 0, 0],
      [false, 10, 20, 70, 80],
    ]);
    expect(played).toEqual(seen);
  });
});

describe("the menu of the browser (#177)", () => {
  /** `true` when a right click on the game opens no menu of the browser. */
  const stopped = (w: World): boolean => !fire(w, "contextmenu", 10, 10, 2);
  const openWith = (
    source: BindingSource,
    mouse?: InputPluginConfig["mouse"],
    target?: EventTarget,
  ) => {
    const context = defineInputContext("cp-menu", { priority: 0, bindings: [bind(Order, source)] });
    return openWorld({ contexts: [context], config: { mouse }, target });
  };

  it("with no setting, it is stopped when an action has the right button, and only then", async () => {
    const seen: boolean[] = [];
    for (const source of [Right, Left, Keys.Space]) seen.push(stopped(await openWith(source)));
    expect(seen).toEqual([true, false, false]);
  });

  it("the setting decides before the actions", async () => {
    const kept = await openWith(Right, { contextMenu: true });
    const cut = await openWith(Left, { contextMenu: false });
    expect([stopped(kept), stopped(cut)]).toEqual([false, true]);
  });

  it("it follows a binding that the player changes, from the moment the player chooses it", async () => {
    const w = await openWith(Left);
    const player = w.handle.engine.inject("input").player(0);
    const seen = [stopped(w)];
    const chosen = player.captureNextInput();
    seen.push(stopped(w));
    fire(w, "mousedown", 10, 10, 2);
    await frame(w);
    player.rebind(Order, 0, (await chosen) ?? Keys.Space);
    seen.push(stopped(w));
    fire(w, "mouseup", 10, 10, 2);
    await frame(w);
    player.rebind(Order, 0, Left);
    seen.push(stopped(w));
    expect(seen).toEqual([false, true, true, false]);
  });

  it("the place of the right button counts as the right button", async () => {
    const context = defineInputContext("cp-at", {
      priority: 0,
      bindings: [bind(OrderAt, MousePressPosition(Right))],
    });
    expect(stopped(await openWorld({ contexts: [context] }))).toBe(true);
  });

  it("a field of the page keeps its menu, to paste a text", async () => {
    await openWith(Right, undefined, window);
    const field = document.body.appendChild(document.createElement("input"));
    try {
      expect(field.dispatchEvent(event("contextmenu", 10, 10, 2))).toBe(true);
    } finally {
      field.remove();
    }
  });

  it("a right click that the player chose stops the menu until its release, also when the game refuses it", async () => {
    const w = await openWith(Left);
    const chosen = w.handle.engine.inject("input").player(0).captureNextInput();
    fire(w, "mousedown", 10, 10, 2);
    await frame(w);
    const source = await chosen;
    await frame(w);
    // Windows asks for the menu just after the release.
    fire(w, "mouseup", 10, 10, 2);
    const atRelease = stopped(w);
    await frame(w);
    expect([source, atRelease, stopped(w)]).toEqual([Right, true, false]);
  });

  it("the chosen right button is held during a second choice, or a change of scene: still no menu at its release", async () => {
    const seen: boolean[] = [];
    for (const then of ["choice", "scene"]) {
      const context = defineInputContext("cp-menu", { priority: 0, bindings: [bind(Order, Left)] });
      const w = await openWorld({ contexts: [context], mode: "all" });
      const player = w.handle.engine.inject("input").player(0);
      const first = player.captureNextInput();
      fire(w, "mousedown", 10, 10, 2);
      await frame(w);
      await first;
      if (then === "choice") {
        const second = player.captureNextInput();
        fire(w, "mousedown", 10, 10, 0);
        await frame(w);
        await second;
      } else await w.scenes.replace(w.other);
      await frame(w);
      fire(w, "mouseup", 10, 10, 2);
      seen.push(stopped(w));
      await frame(w);
      seen.push(stopped(w));
    }
    expect(seen).toEqual([true, false, true, false]);
  });

  it("the plugin stopped, it stops no menu any more", async () => {
    const w = await openWith(Right);
    const before = stopped(w);
    await w.handle.dispose();
    expect([before, stopped(w)]).toEqual([true, false]);
  });
});

/**
 * gwenjs/gwen#2331, the part of input: the pointer gives the point of the game that is under it.
 * Real engine, real input plugin, DOM events on its event target. The size and the place of the game
 * come from the `screenService` of the engine: here a service with a box that the test moves, because
 * jsdom has no layout.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { definePlugin } from "@gwenjs/kit/plugin";
import type { ScreenInfoStore } from "@gwenjs/schema";
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  TouchGesture,
  usePointer,
} from "../src/index.js";
import { FRAME, touchEvent, type Finger } from "./fixtures/touch-world.js";

/** A game of `game` pixels, seen in a box of the window. */
interface Seen {
  game: readonly [number, number];
  box: { left: number; top: number; width: number; height: number };
}
/** The game of the ticket: 640 by 360, stretched to an element of 320 by 180 at (40, 20). */
const stretched = (): Seen => ({
  game: [640, 360],
  box: { left: 40, top: 20, width: 320, height: 180 },
});
const notStretched = (): Seen => ({ ...stretched(), game: [320, 180] });

type GamePoint = Parameters<NonNullable<ScreenInfoStore["toGamePoint"]>>[2];
const screenOf = (seen: Seen, withPoint = true): ScreenInfoStore => ({
  registerBoundsProvider: () => {},
  hasBoundsProvider: () => false,
  computeBoundsFor: () => undefined,
  setContainerSize: () => {},
  devicePixelRatio: 1,
  getOrCreateInfo: () => ({
    pixels: { width: seen.game[0], height: seen.game[1] },
    dpr: 1,
    bounds: undefined,
  }),
  removeViewport: () => {},
  computeAllBounds: () => {},
  ...(withPoint && {
    toGamePoint(clientX: number, clientY: number, out: GamePoint): void {
      out.scaleX = seen.game[0] / seen.box.width;
      out.scaleY = seen.game[1] / seen.box.height;
      out.x = (clientX - seen.box.left) * out.scaleX;
      out.y = (clientY - seen.box.top) * out.scaleY;
    },
  }),
});
/** The plugin of a `screenService` that says what the test wants. */
const screenPlugin = (seen: Seen, withPoint: boolean) =>
  definePlugin({ provides: ["screenService"] }, () => ({
    name: "test:screen",
    setup(engine) {
      engine.provide("screenService", screenOf(seen, withPoint));
    },
  }))();

const Tap = defineAction("GpTap", { type: "button" });
const Swipe = defineAction("GpSwipe", { type: "button" });
const Pinch = defineAction("GpPinch", { type: "axis1d" });
const Turn = defineAction("GpTurn", { type: "axis1d" });
const gestures = defineInputContext("gp-gestures", {
  priority: 0,
  bindings: [
    bind(Tap, TouchGesture.Tap()),
    bind(Swipe, TouchGesture.Swipe({ direction: "right" })),
    bind(Pinch, TouchGesture.Pinch()),
    bind(Turn, TouchGesture.Rotate()),
  ],
});

const opened: RealEngineHandle[] = [];
const added: Element[] = [];
afterEach(async () => {
  for (const element of added.splice(0)) element.remove();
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

interface Options {
  /** What the screen service says. Absent: the engine has no screen service. */
  readonly seen?: Seen;
  readonly withPoint?: boolean;
  readonly inputFirst?: boolean;
  readonly canvas?: HTMLCanvasElement;
}
async function openGame({ seen, withPoint = true, inputFirst = false, canvas }: Options = {}) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 16 });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  const screen = async () => {
    if (seen !== undefined) await engine.use(screenPlugin(seen, withPoint));
  };
  if (!inputFirst) await screen();
  await engine.use(
    InputPlugin({
      eventTarget: target,
      contexts: { "gp-gestures": gestures },
      ...(canvas && { canvas }),
    }),
  );
  if (inputFirst) await screen();
  await engine.startExternal();

  const touch = (type: string, changed: readonly Finger[], all: readonly Finger[], at?: number) => {
    const event = touchEvent(type, changed, all);
    if (at !== undefined) Object.defineProperty(event, "timeStamp", { value: at });
    target.dispatchEvent(event);
  };
  return {
    engine,
    mouse(clientX: number, clientY: number, movementX = 0, movementY = 0) {
      const event = new MouseEvent("mousemove", { clientX, clientY });
      Object.defineProperties(event, {
        movementX: { value: movementX },
        movementY: { value: movementY },
      });
      target.dispatchEvent(event);
    },
    touch,
    frame: () => engine.advance(FRAME),
    pointer: () => engine.run(() => usePointer()),
    action: (action: typeof Tap | typeof Swipe) =>
      engine.inject("input").player(0).action(action).isJustTriggered,
    value: (action: typeof Pinch) => engine.inject("input").player(0).action(action).value,
  };
}
/** A canvas at (10, 5) of the window, in a layer of a renderer or not. */
function canvasAt({ layer }: { layer: boolean }): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  if (layer) canvas.dataset["gwenLayer"] = "renderer:canvas:world";
  canvas.getBoundingClientRect = () => new DOMRect(10, 5, 300, 150);
  document.body.append(canvas);
  added.push(canvas);
  return canvas;
}

describe("the pointer gives the point of the game under it (gwen#2331)", () => {
  it("the mouse on the quarter of a stretched game gives its quarter", async () => {
    const game = await openGame({ seen: stretched() });
    game.mouse(120, 65);
    await game.frame();
    expect(game.pointer()).toMatchObject({ type: "mouse", position: { x: 160, y: 90 } });
  });

  it("a finger on the quarter of a stretched game gives its quarter", async () => {
    const game = await openGame({ seen: stretched() });
    const finger = { id: 1, x: 120, y: 65 };
    game.touch("touchstart", [finger], [finger]);
    await game.frame();
    expect(game.pointer()).toMatchObject({ type: "touch", position: { x: 160, y: 90 } });
  });

  it("a game that is not stretched, away from the corner of the window, needs no option", async () => {
    const game = await openGame({ seen: notStretched() });
    game.mouse(120, 65);
    await game.frame();
    expect(game.pointer().position).toEqual({ x: 80, y: 45 });
  });

  it("the next event gives the right point after the game moved and changed its size", async () => {
    const seen = stretched();
    const game = await openGame({ seen });
    game.mouse(120, 65);
    seen.box = { left: 0, top: -100, width: 1280, height: 720 };
    game.mouse(320, 80);
    await game.frame();
    expect(game.pointer().position).toEqual({ x: 160, y: 90 });
  });

  it("a screen service that is installed after input is used too", async () => {
    const game = await openGame({ seen: stretched(), inputFirst: true });
    game.mouse(120, 65);
    await game.frame();
    expect(game.pointer().position).toEqual({ x: 160, y: 90 });
  });

  it("two games in one page each give their own point", async () => {
    const one = await openGame({ seen: stretched() });
    const two = await openGame({ seen: notStretched() });
    for (const game of [one, two]) {
      game.mouse(120, 65);
      await game.frame();
    }
    expect([one.pointer().position, two.pointer().position]).toEqual([
      { x: 160, y: 90 },
      { x: 80, y: 45 },
    ]);
  });

  it("the place in the window stays in pixels of the page", async () => {
    const game = await openGame({ seen: stretched() });
    game.mouse(120, 65);
    await game.frame();
    expect(game.engine.inject("input").mouse.position).toEqual({
      x: 160,
      y: 90,
      screenX: 120,
      screenY: 65,
    });
  });
});

describe("the delta follows the game (gwen#2331)", () => {
  it("the mouse: each move of a frame counts with the ratio of its side", async () => {
    const seen = stretched();
    seen.box.height = 90;
    const game = await openGame({ seen });
    game.mouse(100, 40, 10, 5);
    game.mouse(103, 41, 3, 1);
    await game.frame();
    expect(game.pointer().delta).toEqual({ x: 26, y: 24 });
  });

  it("the mouse that is locked: the delta follows, and the position does not move", async () => {
    const game = await openGame({ seen: stretched() });
    game.mouse(120, 65);
    await game.frame();
    game.mouse(120, 65, 7, -4);
    await game.frame();
    expect(game.pointer()).toMatchObject({ position: { x: 160, y: 90 }, delta: { x: 14, y: -8 } });
  });

  it("the mouse: a game that is not stretched keeps its exact numbers, at a place that is not whole", async () => {
    const seen = notStretched();
    seen.box.left = 40.1;
    const game = await openGame({ seen });
    game.mouse(120, 65, 5, 3);
    await game.frame();
    expect(game.pointer().delta).toEqual({ x: 5, y: 3 });
  });

  it("a finger: only its own move counts, when the game moves and changes its size under it", async () => {
    const seen = stretched();
    const game = await openGame({ seen });
    const from = { id: 1, x: 120, y: 65 };
    const to = { id: 1, x: 121, y: 67 };
    game.touch("touchstart", [from], [from]);
    await game.frame();
    seen.box = { left: 0, top: -200, width: 160, height: 90 };
    game.touch("touchmove", [to], [to]);
    const point = game.engine.inject("input").touch.getPoint(1);
    expect(point).toMatchObject({
      startPosition: { x: 160, y: 90 },
      position: { x: 484, y: 1068 },
      deltaPosition: { x: 4, y: 8 },
    });
    await game.frame();
    expect(game.pointer().delta).toEqual({ x: 4, y: 8 });
  });

  it("a finger: the delta is its move, in pixels of the game", async () => {
    const game = await openGame({ seen: stretched() });
    const from = { id: 1, x: 120, y: 65 };
    const to = { id: 1, x: 130, y: 70 };
    game.touch("touchstart", [from], [from]);
    await game.frame();
    game.touch("touchmove", [to], [to]);
    await game.frame();
    expect(game.pointer()).toMatchObject({
      position: { x: 180, y: 100 },
      delta: { x: 20, y: 10 },
    });
  });
});

describe("the option canvas (gwen#2331, D2)", () => {
  it("the canvas of the game changes nothing: the game says where the point is", async () => {
    const game = await openGame({ seen: stretched(), canvas: canvasAt({ layer: true }) });
    game.mouse(120, 65, 1, 1);
    await game.frame();
    expect(game.pointer()).toMatchObject({ position: { x: 160, y: 90 }, delta: { x: 2, y: 2 } });
  });

  it("another canvas wins: the point is in its pixels of the page, and so is the delta", async () => {
    const game = await openGame({ seen: stretched(), canvas: canvasAt({ layer: false }) });
    game.mouse(120, 65, 1, 1);
    await game.frame();
    expect(game.pointer()).toMatchObject({ position: { x: 110, y: 60 }, delta: { x: 1, y: 1 } });
  });

  it("another canvas wins too when it is inside a layer of the game, as a map of the HUD", async () => {
    const canvas = canvasAt({ layer: false });
    const hud = document.createElement("div");
    hud.dataset["gwenLayer"] = "renderer:html:hud";
    document.body.append(hud);
    added.push(hud);
    hud.append(canvas);
    const game = await openGame({ seen: stretched(), canvas });
    game.mouse(120, 65);
    await game.frame();
    expect(game.pointer().position).toEqual({ x: 110, y: 60 });
  });
});

describe("without the point of a game, nothing changes (gwen#2331)", () => {
  it.each([
    ["no screen service", {}],
    ["a screen service without toGamePoint", { seen: stretched(), withPoint: false }],
  ])("%s: pixels of the window, or of the canvas that is given", async (_name, options) => {
    const plain = await openGame(options);
    const given = await openGame({ ...options, canvas: canvasAt({ layer: true }) });
    for (const game of [plain, given]) {
      game.mouse(120, 65, 1, 1);
      await game.frame();
    }
    expect([plain, given].map((game) => [game.pointer().position, game.pointer().delta])).toEqual([
      [
        { x: 120, y: 65 },
        { x: 1, y: 1 },
      ],
      [
        { x: 110, y: 60 },
        { x: 1, y: 1 },
      ],
    ]);
  });
});

describe("a gesture is measured on the screen, not in the game (gwen#2331)", () => {
  const small = (): Seen => ({ ...stretched(), game: [80, 45] });

  it("a finger that moves by 8 pixels of the page makes a tap, in a game seen at half its size", async () => {
    const game = await openGame({ seen: stretched() });
    const from = { id: 1, x: 120, y: 65 };
    const to = { id: 1, x: 128, y: 65 };
    game.touch("touchstart", [from], [from], 1000);
    game.touch("touchmove", [to], [to], 1050);
    game.touch("touchend", [to], [], 1100);
    await game.frame();
    expect(game.action(Tap)).toBe(true);
  });

  it("a finger that moves by 60 pixels of the page makes a swipe, in a game seen at four times its size", async () => {
    const game = await openGame({ seen: small() });
    const from = { id: 1, x: 120, y: 65 };
    const to = { id: 1, x: 180, y: 65 };
    game.touch("touchstart", [from], [from], 1000);
    game.touch("touchmove", [to], [to], 1050);
    game.touch("touchend", [to], [], 1100);
    await game.frame();
    expect(game.action(Swipe)).toBe(true);
  });

  it("two fingers that turn by 45 degrees keep their angle, in a game stretched more on one side", async () => {
    const seen = stretched();
    seen.box.width = 160;
    const game = await openGame({ seen });
    const a = { id: 1, x: 100, y: 65 };
    const b = { id: 2, x: 150, y: 65 };
    const c = { id: 2, x: 135, y: 100 };
    game.touch("touchstart", [a, b], [a, b]);
    await game.frame();
    game.touch("touchmove", [c], [a, c]);
    await game.frame();
    expect(game.value(Turn)).toBeCloseTo(Math.PI / 4, 5);
  });

  it("two fingers that part by 30 pixels of the page make a pinch of 30", async () => {
    const game = await openGame({ seen: stretched() });
    const a = { id: 1, x: 100, y: 65 };
    const b = { id: 2, x: 150, y: 65 };
    const c = { id: 2, x: 180, y: 65 };
    game.touch("touchstart", [a, b], [a, b]);
    await game.frame();
    game.touch("touchmove", [c], [a, c]);
    await game.frame();
    expect(game.value(Pinch)).toBe(30);
  });
});

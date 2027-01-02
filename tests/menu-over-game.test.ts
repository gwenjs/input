/**
 * A press on a menu over the game is for the menu (#178). Real engine, real plugin, DOM events on
 * elements of the page. What the browser does of its own, such as a click, is in
 * `e2e/menu-over-game.pw.ts`.
 */
import { afterEach, describe, expect, it } from "vitest";
import { TouchGesture, usePointer } from "../src/index.js";
import {
  A,
  B,
  closeWorlds,
  frame,
  openWorld,
  pointer,
  touchEvent,
  type Finger,
  type World,
} from "./fixtures/touch-world.js";

const added: Element[] = [];
afterEach(async () => {
  for (const element of added.splice(0)) element.remove();
  await closeWorlds();
});

/** Adds `html` to the page. Gives its element with the id `at`. */
function put(html: string): HTMLElement {
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.append(box);
  added.push(box);
  const at = box.querySelector("#at");
  if (!(at instanceof HTMLElement)) throw new Error(`no id "at" in ${html}`);
  return at;
}
const open = (target: EventTarget = window): Promise<World> => openWorld({ target });
const mouse = (on: EventTarget, type: string): boolean =>
  on.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true, composed: true }));
const finger = (
  on: EventTarget,
  type: string,
  changed: readonly Finger[],
  all: readonly Finger[] = [],
): Event => {
  const event = touchEvent(type, changed, all);
  on.dispatchEvent(event);
  return event;
};

/** What the game reads of a click, then of a wheel, then of a finger, on `on`: one word for each. */
async function seenOn(w: World, on: EventTarget): Promise<string[]> {
  const { mouse: device } = w.handle.engine.inject("input");
  mouse(on, "mousedown");
  on.dispatchEvent(new WheelEvent("wheel", { deltaY: 1, bubbles: true, composed: true }));
  await frame(w);
  const seen = [device.isButtonPressed(0) ? "press" : "-", device.wheel === 1 ? "wheel" : "-"];
  mouse(on, "mouseup");
  finger(on, "touchstart", [A], [A]);
  await frame(w);
  seen.push(pointer(w) === "touch PJ-" ? "finger" : "-");
  finger(on, "touchend", [A]);
  await frame(w);
  await frame(w);
  return seen;
}
const ALL = ["press", "wheel", "finger"];
const NONE = ["-", "-", "-"];

describe("a menu over the game keeps its clicks (#178)", () => {
  it.each([
    `<button id="at">Shop</button>`,
    `<button>Shop <b id="at">3</b></button>`,
    `<a id="at" href="#x">Help</a>`,
    `<input id="at">`,
    `<select id="at"></select>`,
    `<textarea id="at"></textarea>`,
    `<label id="at">Sound</label>`,
    `<details><summary id="at">More</summary></details>`,
    `<dialog open><p id="at">Paused</p></dialog>`,
    `<div id="at" contenteditable>Name</div>`,
    `<div id="at" role="button">Shop</div>`,
    `<div role="menu"><p id="at">Paused</p></div>`,
    `<div role="dialog"><p id="at">Paused</p></div>`,
    `<div data-gwen-input="off"><p id="at">Paused</p></div>`,
    `<div data-gwen-input="on"><div data-gwen-input="off"><p id="at">Paused</p></div></div>`,
    `<div data-gwen-layer="hud"><button id="at">Shop</button></div>`,
  ])("the game sees nothing of %s", async (html) => {
    const w = await open();
    expect(await seenOn(w, put(html))).toEqual(NONE);
  });

  it.each([
    `<span id="at">Score 3</span>`,
    `<a id="at">no link</a>`,
    `<div id="at" contenteditable="false">Name</div>`,
    `<button id="at" data-gwen-input="on">Card</button>`,
    `<div data-gwen-input="on"><button id="at">Card</button></div>`,
    `<div data-gwen-input="off"><i id="at" data-gwen-input="on">Card</i></div>`,
    // The page shows the whole game in a dialog.
    `<dialog open><canvas id="at" data-gwen-layer="scene"></canvas></dialog>`,
  ])("the game sees all of %s", async (html) => {
    const w = await open();
    expect(await seenOn(w, put(html))).toEqual(ALL);
  });

  it("a game that listens to its canvas only, shown in a dialog, sees all", async () => {
    const canvas = put(`<dialog open><canvas id="at"></canvas></dialog>`);
    const w = await open(canvas);
    expect(await seenOn(w, canvas)).toEqual(ALL);
  });

  it("a button of a web component keeps its click", async () => {
    const w = await open();
    const shadow = put(`<div id="at"></div>`).attachShadow({ mode: "open" });
    const button = shadow.appendChild(document.createElement("button"));
    expect(await seenOn(w, button)).toEqual(NONE);
  });
});

describe("a release always reaches the game (#178)", () => {
  const pressed = (w: World): boolean => w.handle.engine.inject("input").mouse.isButtonPressed(0);

  it("released on a button, also when the menu stops the event", async () => {
    const w = await open();
    const button = put(`<button id="at">Shop</button>`);
    button.addEventListener("mouseup", (event) => event.stopPropagation());
    mouse(document.body, "mousedown");
    await frame(w);
    const before = pressed(w);
    mouse(button, "mouseup");
    await frame(w);
    expect([before, pressed(w)]).toEqual([true, false]);
  });

  it("released beside the canvas, when the plugin listens to the canvas only", async () => {
    const canvas = put(`<canvas id="at"></canvas>`);
    const w = await open(canvas);
    mouse(canvas, "mousedown");
    await frame(w);
    const before = pressed(w);
    mouse(document.body, "mouseup");
    await frame(w);
    expect([before, pressed(w)]).toEqual([true, false]);
  });

  it("the plugin stopped, it listens to no release any more", async () => {
    const canvas = put(`<canvas id="at"></canvas>`);
    const w = await open(canvas);
    const { mouse: device } = w.handle.engine.inject("input");
    mouse(canvas, "mousedown");
    await frame(w);
    await w.handle.dispose();
    mouse(document.body, "mouseup");
    device.update();
    expect(device.isButtonPressed(0)).toBe(true);
  });
});

describe("a finger stays where it began (#178)", () => {
  const MOVED = { ...A, x: 400 };

  it("on a button: the browser keeps its events, so the button gets its click", async () => {
    const w = await open();
    const button = put(`<button id="at">Shop</button>`);
    const events = [
      finger(button, "touchstart", [A], [A]),
      finger(button, "touchmove", [MOVED], [MOVED]),
      finger(button, "touchend", [MOVED]),
    ];
    await frame(w);
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
    expect(pointer(w)).toBe("mouse ---");
  });

  it("on the game: its events are still for the game", async () => {
    const w = await open();
    const events = [
      finger(document.body, "touchstart", [A], [A]),
      finger(document.body, "touchmove", [MOVED], [MOVED]),
      finger(document.body, "touchend", [MOVED]),
    ];
    await frame(w);
    expect(events.map((event) => event.defaultPrevented)).toEqual([true, true, true]);
    expect(pointer(w)).toBe("touch -JR");
  });

  it("a finger on a button is not one of the fingers of a tap beside it", async () => {
    const w = await open();
    finger(put(`<button id="at">Shop</button>`), "touchstart", [A], [A]);
    finger(document.body, "touchstart", [B], [A, B]);
    finger(document.body, "touchend", [B], [A]);
    const touch = w.handle.engine.inject("input").touch;
    expect(touch?.isGestureActive({ _type: "gesture:tap", fingers: 1 })).toBe(true);
  });

  it("a finger that ended is not one of the fingers of the next tap", async () => {
    const w = await open();
    finger(document.body, "touchstart", [A], [A]);
    finger(document.body, "touchend", [A]);
    finger(put(`<button id="at">Shop</button>`), "touchstart", [A], [A]);
    finger(document.body, "touchstart", [B], [A, B]);
    finger(document.body, "touchend", [B], [A]);
    const touch = w.handle.engine.inject("input").touch;
    expect(touch?.isGestureActive({ _type: "gesture:tap", fingers: 2 })).toBe(false);
  });

  it.each(["touchend", "touchcancel"])(
    "on a card that the game removes: its %s still reaches the game",
    async (type) => {
      const w = await open();
      const card = put(`<button id="at" data-gwen-input="on">Card</button>`);
      finger(card, "touchstart", [A], [A]);
      await frame(w);
      card.remove();
      const held = pointer(w);
      finger(card, type, [A]);
      await frame(w);
      expect([held, pointer(w)]).toEqual(["touch PJ-", "touch --R"]);
    },
  );

  it("a finger slides on a card, which the game keeps or removes: a swipe with its whole move, and no tap", async () => {
    const w = await open();
    const { touch } = w.handle.engine.inject("input");
    const seen: unknown[] = [];
    for (const removed of [false, true]) {
      const card = put(`<button id="at" data-gwen-input="on">Card</button>`);
      finger(card, "touchstart", [A], [A]);
      if (removed) card.remove();
      const there = { ...A, x: A.x + 200 };
      finger(card, "touchmove", [there], [there]);
      const point = touch?.points.get(A.id);
      seen.push([point?.position.x, point?.deltaPosition.x]);
      finger(card, "touchend", [there]);
      await frame(w);
      const gestures = [TouchGesture.Swipe({ direction: "right" }), TouchGesture.Tap()];
      seen.push(gestures.map((gesture) => touch?.isGestureActive(gesture)));
      await frame(w);
    }
    const slide = [
      [A.x + 200, 200],
      [true, false],
    ];
    expect(seen).toEqual([...slide, ...slide]);
  });

  it("two fingers on a card, then on a card and around it: the game removes it, and each end counts", async () => {
    const w = await open();
    const seen: string[] = [];
    for (const around of [false, true]) {
      const card = put(`<div data-gwen-input="on"><button id="at">Card</button></div>`);
      const hand = card.parentElement ?? card;
      const first = around ? hand : card;
      finger(first, "touchstart", [A], [A]);
      finger(card, "touchstart", [B], [A, B]);
      finger(card, "touchend", [B], [A]);
      await frame(w);
      hand.remove();
      finger(first, "touchend", [A]);
      await frame(w);
      seen.push(pointer(w));
      await frame(w);
    }
    expect(seen).toEqual(["touch --R", "touch --R"]);
  });

  it("the plugin stopped with a finger down: it keeps no listener on the element", async () => {
    const w = await open();
    const card = put(`<button id="at" data-gwen-input="on">Card</button>`);
    finger(card, "touchstart", [A], [A]);
    await w.handle.dispose();
    expect(finger(card, "touchend", [A]).defaultPrevented).toBe(false);
  });

  it("the id of a finger whose end was lost comes back on a button: the game lets it go", async () => {
    const w = await open();
    finger(document.body, "touchstart", [A], [A]);
    await frame(w);
    const button = put(`<button id="at">Shop</button>`);
    finger(button, "touchstart", [A], [A]);
    const end = finger(button, "touchend", [A]);
    await frame(w);
    expect([end.defaultPrevented, pointer(w)]).toEqual([false, "touch --R"]);
  });

  it("a tap of the game, then one on a button before the next frame: both are kept", async () => {
    const w = await open();
    finger(document.body, "touchstart", [A], [A]);
    finger(document.body, "touchend", [A]);
    const button = put(`<button id="at">Shop</button>`);
    finger(button, "touchstart", [A], [A]);
    const end = finger(button, "touchend", [A]);
    await frame(w);
    expect([end.defaultPrevented, pointer(w)]).toEqual([false, "touch -JR"]);
  });
});

describe("a finger on a virtual control is not the pointer (#178)", () => {
  it("the button acts, and usePointer() reads the finger beside it", async () => {
    const w = await openWorld({ target: window, buttons: ["jump"] });
    const control = document.getElementById("gwen-input-overlay")?.children[0];
    if (control === undefined) throw new Error("no virtual button");
    finger(control, "touchstart", [A], [A]);
    await frame(w);
    const input = w.handle.engine.inject("input");
    expect([pointer(w), input.virtualControls?.isButtonPressed("jump")]).toEqual([
      "mouse ---",
      true,
    ]);
    finger(document.body, "touchstart", [B], [A, B]);
    await frame(w);
    const at = w.handle.engine.run(() => usePointer());
    expect([pointer(w), at.position]).toEqual(["touch PJ-", { x: B.x, y: B.y }]);
    finger(document.body, "touchend", [B], [A]);
    await frame(w);
    const lifted = [pointer(w)];
    finger(control, "touchend", [A]);
    await frame(w);
    lifted.push(pointer(w));
    expect(lifted).toEqual(["touch --R", "mouse ---"]);
  });

  it("the id of a finger goes to a control, then back, in one frame: each keeps its own release", async () => {
    const w = await openWorld({ target: window, buttons: ["jump"] });
    const control = document.getElementById("gwen-input-overlay")?.children[0];
    if (control === undefined) throw new Error("no virtual button");
    finger(document.body, "touchstart", [A], [A]);
    await frame(w);
    finger(document.body, "touchend", [A]);
    finger(control, "touchstart", [A], [A]);
    await frame(w);
    const seen = [pointer(w)];
    await frame(w);
    finger(control, "touchend", [A]);
    finger(document.body, "touchstart", [A], [A]);
    await frame(w);
    seen.push(pointer(w));
    expect(seen).toEqual(["touch --R", "touch PJ-"]);
  });

  it("a tap that no frame saw, its id then on a control: the next scene does not read it", async () => {
    const w = await openWorld({ target: window, buttons: ["jump"] });
    const control = document.getElementById("gwen-input-overlay")?.children[0];
    if (control === undefined) throw new Error("no virtual button");
    finger(document.body, "touchstart", [A], [A]);
    finger(document.body, "touchend", [A]);
    finger(control, "touchstart", [A], [A]);
    await w.scenes.replace(w.other);
    await frame(w);
    expect(pointer(w)).toBe("mouse ---");
  });
});

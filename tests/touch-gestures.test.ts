/**
 * Ticket #47, the gestures: a tap, a swipe, a pinch and a rotation are seen in the frame that
 * follows them. Real engine, real input plugin, DOM touch events on its event target.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  Keys,
  TouchGesture,
  TouchDevice,
} from "../src/index.js";
import {
  A,
  B,
  blur,
  C,
  cancel,
  closeWorlds,
  end,
  fire,
  frame,
  move,
  openWorld,
  read,
  start,
  touchEvent,
  value,
} from "./fixtures/touch-world.js";

const tap = defineAction("TgTap", { type: "button" });
const swipe = defineAction("TgSwipe", { type: "button" });
const pinch = defineAction("TgPinch", { type: "axis1d" });
const rotate = defineAction("TgRotate", { type: "axis1d" });
const jump = defineAction("TgJump", { type: "button" });
const tapThenKey = defineAction("TgTapThenKey", { type: "button" });
const keyThenTap = defineAction("TgKeyThenTap", { type: "button" });
const keysAB = defineAction("TgKeysAB", { type: "button" });
const keysBA = defineAction("TgKeysBA", { type: "button" });
const context = defineInputContext("tg", {
  priority: 0,
  bindings: [
    bind(tap, TouchGesture.Tap()),
    bind(swipe, TouchGesture.Swipe({ direction: "right" })),
    bind(pinch, TouchGesture.Pinch()),
    bind(rotate, TouchGesture.Rotate()),
    bind(jump, Keys.Space),
    bind(jump, TouchGesture.Tap()),
    bind(tapThenKey, TouchGesture.Tap()),
    bind(tapThenKey, "KeyB"),
    bind(keyThenTap, "KeyB"),
    bind(keyThenTap, TouchGesture.Tap()),
    bind(keysAB, "KeyA"),
    bind(keysAB, "KeyB"),
    bind(keysBA, "KeyB"),
    bind(keysBA, "KeyA"),
  ],
});
const contexts = [context];

/** The first control of the overlay: the button or the joystick of the world. */
const control = (): Element => {
  const el = document.getElementById("gwen-input-overlay")?.children[0];
  if (el === undefined) throw new Error("no virtual control");
  return el;
};

afterEach(closeWorlds);

describe("a tap, a swipe, a pinch and a rotation are seen by the game (#47)", () => {
  it("A3 a tap between two frames starts its action once", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    end(w, A);
    await frame(w);
    const seen = [read(w, tap)];
    await frame(w);
    seen.push(read(w, tap));
    await frame(w);
    seen.push(read(w, tap));
    expect(seen).toEqual(["PT-", "--R", "---"]);
  });

  it("A3 two taps between two frames start the action once", async () => {
    const w = await openWorld({ contexts });
    for (let i = 0; i < 2; i += 1) {
      start(w, A);
      end(w, A);
    }
    await frame(w);
    const seen = [read(w, tap)];
    await frame(w);
    expect([seen[0], read(w, tap)]).toEqual(["PT-", "--R"]);
  });

  it("A3 a tap in each of three frames in a row starts the action each time", async () => {
    const w = await openWorld({ contexts });
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      start(w, A);
      end(w, A);
      await frame(w);
      seen.push(read(w, tap));
    }
    await frame(w);
    seen.push(read(w, tap));
    expect(seen).toEqual(["PT-", "PTR", "PTR", "--R"]);
  });

  it("A3 a swipe in each of two frames in a row starts the action each time", async () => {
    const w = await openWorld({ contexts });
    const seen: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      start(w, A);
      move(w, { ...A, x: 220 });
      end(w, { ...A, x: 220 });
      await frame(w);
      seen.push(read(w, swipe));
    }
    expect(seen).toEqual(["PT-", "PTR"]);
  });

  it("A3 a swipe between two frames starts its action once", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    move(w, { ...A, x: 220 });
    end(w, { ...A, x: 220 });
    await frame(w);
    const seen = [read(w, swipe)];
    await frame(w);
    seen.push(read(w, swipe));
    await frame(w);
    seen.push(read(w, swipe));
    expect(seen).toEqual(["PT-", "--R", "---"]);
  });

  it("A3 a pinch gives the whole move made since the last frame, and a gesture that ends keeps it", async () => {
    const w = await openWorld({ contexts });
    start(w, A, B);
    await frame(w);
    // 200 apart, then 202, 204, 206.
    move(w, { ...A, x: 99 }, { ...B, x: 301 });
    move(w, { ...A, x: 98 }, { ...B, x: 302 });
    move(w, { ...A, x: 97 }, { ...B, x: 303 });
    end(w, { ...A, x: 97 }, { ...B, x: 303 });
    await frame(w);
    const moved = value(w, pinch);
    await frame(w);
    expect([moved, value(w, pinch)]).toEqual([6, 0]);
  });

  it("A3 the first move of a pinch counts", async () => {
    const w = await openWorld({ contexts });
    start(w, A, B);
    await frame(w);
    move(w, { ...A, x: 50 }, { ...B, x: 350 });
    await frame(w);
    const first = value(w, pinch);
    move(w, { ...A, x: 40 }, { ...B, x: 360 });
    await frame(w);
    expect([first, value(w, pinch)]).toEqual([100, 20]);
  });

  it("A3 a rotation gives the whole move made since the last frame", async () => {
    const w = await openWorld({ contexts });
    start(w, A, B);
    await frame(w);
    move(w, A, { ...B, y: 100 });
    move(w, A, { ...B, y: 120 });
    move(w, A, { ...B, y: 140 });
    await frame(w);
    const first = value(w, rotate);
    await frame(w);
    expect([Math.abs(first - Math.atan2(40, 200)) < 1e-6, value(w, rotate)]).toEqual([true, 0]);
  });

  it("A3 a rotation across 180 degrees is the short way round", async () => {
    const w = await openWorld({ contexts });
    // The second finger is just above the first, to its left: angle 3.12 rad, then -3.12 rad.
    start(w, { ...A, x: 300 }, { ...B, x: 100, y: 105 });
    await frame(w);
    move(w, { ...A, x: 300 }, { ...B, x: 100, y: 95 });
    await frame(w);
    expect(Math.abs(value(w, rotate) - 0.05) < 0.001).toBe(true);
  });

  it("A3 a finger that lifts out of three is not a pinch or a rotation of the two that stay", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    fire(w, "touchstart", [B], [A, B]);
    fire(w, "touchstart", [C], [A, B, C]);
    move(w, A, B, C);
    await frame(w);
    await frame(w);
    fire(w, "touchend", [A], [B, C]);
    fire(w, "touchmove", [B], [B, C]);
    await frame(w);
    expect([value(w, pinch), value(w, rotate)]).toEqual([0, 0]);
  });

  it("A5 a finger cancelled by the system gives no tap", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    cancel(w, A);
    await frame(w);
    expect([read(w, tap), read(w, jump)]).toEqual(["---", "---"]);
  });

  it("a tap after a frame with no finger is still seen (second call)", async () => {
    const w = await openWorld({ contexts });
    for (let i = 0; i < 3; i += 1) {
      await frame(w);
      start(w, A);
      end(w, A);
      await frame(w);
      expect([i, read(w, tap)]).toEqual([i, "PT-"]);
    }
  });

  it("a tap and a key bound to one jump: a tap while the key is held is a start, as two keys are (#46)", async () => {
    const w = await openWorld({ contexts });
    w.target.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.Space }));
    await frame(w);
    const seen = [read(w, jump)];
    start(w, A);
    end(w, A);
    await frame(w);
    seen.push(read(w, jump));
    expect(seen).toEqual(["PT-", "PT-"]);
  });

  it("A6 a lost focus between a gesture and its frame gives no gesture", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    end(w, A);
    start(w, B);
    fire(w, "touchstart", [C], [B, C]);
    move(w, { ...B, x: 280 }, { ...C, x: 120 });
    blur();
    await frame(w);
    expect([read(w, tap), value(w, pinch), value(w, rotate)]).toEqual(["---", 0, 0]);
  });

  it("A6 a tap waiting for its frame when the scene changes gives nothing, and a tap in the new scene starts", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      start(w, A);
      end(w, A);
      await w.scenes.replace(w.other);
      await frame(w);
      const dropped = read(w, tap);
      start(w, A);
      end(w, A);
      await frame(w);
      expect([mode, dropped, read(w, tap)]).toEqual([mode, "---", "PT-"]);
    }
  });

  it("A6 a pinch waiting for its frame when the scene changes gives nothing", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      start(w, A, B);
      await frame(w);
      move(w, { ...A, x: 80 }, { ...B, x: 320 });
      move(w, { ...A, x: 60 }, { ...B, x: 340 });
      await w.scenes.replace(w.other);
      await frame(w);
      expect([mode, value(w, pinch)]).toEqual([mode, 0]);
    }
  });

  it("A6 a finger down at a scene change gives no tap when it lifts, as a held key gives no press", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      start(w, A);
      await frame(w);
      await w.scenes.replace(w.other);
      await frame(w);
      end(w, A);
      await frame(w);
      const lifted = read(w, tap);
      start(w, B);
      end(w, B);
      await frame(w);
      expect([mode, lifted, read(w, tap)]).toEqual([mode, "---", "PT-"]);
    }
  });

  it("A6 a finger down at a scene change gives no swipe when it lifts", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      start(w, A);
      move(w, { ...A, x: 220 });
      await frame(w);
      await w.scenes.replace(w.other);
      await frame(w);
      end(w, { ...A, x: 220 });
      await frame(w);
      expect([mode, read(w, swipe)]).toEqual([mode, "---"]);
    }
  });

  it("A6 pause: a tap made before the modal is closed gives nothing in the scene that resumes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      await w.scenes.push(w.modal);
      await frame(w);
      start(w, A);
      end(w, A);
      await w.scenes.back();
      await frame(w);
      expect([mode, read(w, tap)]).toEqual([mode, "---"]);
    }
  });

  it("A3 a touch that begins on a virtual control gives no tap, a touch beside it does", async () => {
    const w = await openWorld({ contexts, target: window, buttons: ["ui"] });
    control().dispatchEvent(touchEvent("touchstart", [A], [A]));
    control().dispatchEvent(touchEvent("touchend", [A], []));
    await frame(w);
    const onControl = read(w, tap);
    window.dispatchEvent(touchEvent("touchstart", [B], [B]));
    window.dispatchEvent(touchEvent("touchend", [B], []));
    await frame(w);
    expect([onControl, read(w, tap)]).toEqual(["---", "PT-"]);
  });

  it("A3 a finger held on a virtual control is not one of the two fingers of a pinch", async () => {
    const w = await openWorld({ contexts, target: window, buttons: ["ui"] });
    control().dispatchEvent(touchEvent("touchstart", [A], [A]));
    window.dispatchEvent(touchEvent("touchstart", [B], [A, B]));
    await frame(w);
    window.dispatchEvent(touchEvent("touchmove", [{ ...B, x: 350 }], [A, { ...B, x: 350 }]));
    await frame(w);
    expect([value(w, pinch), value(w, rotate)]).toEqual([0, 0]);
  });

  it("A3 a tap and a swipe beside a virtual button or a joystick that is held are one-finger gestures", async () => {
    for (const kind of ["button", "joystick"] as const) {
      const w = await openWorld({
        contexts,
        target: window,
        ...(kind === "button" ? { buttons: ["ui"] } : { joysticks: ["ui"] }),
      });
      control().dispatchEvent(touchEvent("touchstart", [A], [A]));
      await frame(w);
      window.dispatchEvent(touchEvent("touchstart", [B], [A, B]));
      window.dispatchEvent(touchEvent("touchend", [B], [A]));
      await frame(w);
      const tapped = read(w, tap);
      const far = { ...C, x: 400 };
      window.dispatchEvent(touchEvent("touchstart", [far], [A, far]));
      window.dispatchEvent(touchEvent("touchmove", [{ ...far, x: 520 }], [A, { ...far, x: 520 }]));
      window.dispatchEvent(touchEvent("touchend", [{ ...far, x: 520 }], [A]));
      await frame(w);
      expect([kind, tapped, read(w, swipe)]).toEqual([kind, "PT-", "PT-"]);
      await closeWorlds();
    }
  });

  it("A3 a tap while a key is held, with the tap bound before or after the key, keeps the action pressed", async () => {
    for (const action of [tapThenKey, keyThenTap]) {
      const w = await openWorld({ contexts });
      w.target.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyB" }));
      await frame(w);
      start(w, A);
      end(w, A);
      const seen: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        await frame(w);
        seen.push(read(w, action));
      }
      expect([action.id, seen]).toEqual([action.id, ["PT-", "P--", "P--"]]);
    }
  });

  it("two keys bound to one action keep the rule of #46: the first binding that releases reads released", async () => {
    const w = await openWorld({ contexts });
    w.target.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    w.target.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyB" }));
    await frame(w);
    w.target.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
    await frame(w);
    // KeyA is the first binding of one action and the second of the other.
    expect([read(w, keysAB), read(w, keysBA)]).toEqual(["--R", "P--"]);
  });

  it("A3 a finger cancelled out of three is not a pinch or a rotation of the two that stay", async () => {
    const w = await openWorld({ contexts });
    start(w, A);
    fire(w, "touchstart", [B], [A, B]);
    fire(w, "touchstart", [C], [A, B, C]);
    move(w, A, B, C);
    await frame(w);
    await frame(w);
    fire(w, "touchcancel", [A], [B, C]);
    fire(w, "touchmove", [B], [B, C]);
    await frame(w);
    expect([value(w, pinch), value(w, rotate)]).toEqual([0, 0]);
  });

  it("A3 a rotation across 180 degrees the other way is the short way round too", async () => {
    const w = await openWorld({ contexts });
    start(w, { ...A, x: 300 }, { ...B, x: 100, y: 95 });
    await frame(w);
    move(w, { ...A, x: 300 }, { ...B, x: 100, y: 105 });
    await frame(w);
    expect(Math.abs(value(w, rotate) + 0.05) < 0.001).toBe(true);
  });

  it("A6 a tap waiting when the scene changes is dropped, and a second tap before the next frame starts", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ contexts, mode });
      start(w, A);
      end(w, A);
      await w.scenes.replace(w.other);
      start(w, B);
      end(w, B);
      await frame(w);
      const seen = [read(w, tap)];
      await frame(w);
      seen.push(read(w, tap));
      expect([mode, seen]).toEqual([mode, ["PT-", "--R"]]);
    }
  });

  it("A6 the gestures of a touch device that is reset are gone", () => {
    const device = new TouchDevice();
    device.attach(window);
    try {
      window.dispatchEvent(touchEvent("touchstart", [A], [A]));
      window.dispatchEvent(touchEvent("touchend", [A], []));
      const source = { _type: "gesture:tap", fingers: 1 } as const;
      const before = device.isGestureActive(source);
      device.reset();
      expect([before, device.isGestureActive(source)]).toEqual([true, false]);
    } finally {
      device.detach(window);
      device.reset();
    }
  });
});

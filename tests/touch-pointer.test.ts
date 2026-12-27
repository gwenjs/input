/**
 * Ticket #47, the finger: `usePointer()` sees a finger in the frame that follows it, as #46 does for
 * a key. Real engine, real input plugin, DOM touch events on its event target.
 */
import { afterEach, describe, expect, it } from "vitest";
import { TouchDevice, usePointer } from "../src/index.js";
import {
  A,
  B,
  blur,
  cancel,
  closeWorlds,
  end,
  fire,
  frame,
  move,
  openWorld,
  pointer,
  start,
  touchEvent,
} from "./fixtures/touch-world.js";

afterEach(closeWorlds);

describe("a finger is seen by the game (#47)", () => {
  it("A1 a finger that comes down is just pressed for one frame, then pressed, then just released for one frame", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    const seen = [pointer(w)];
    await frame(w);
    seen.push(pointer(w));
    end(w, A);
    await frame(w);
    seen.push(pointer(w));
    await frame(w);
    seen.push(pointer(w));
    expect(seen).toEqual(["touch PJ-", "touch P--", "touch --R", "mouse ---"]);
  });

  it("A2 a finger that comes and goes between two frames is just pressed and just released in one frame", async () => {
    const w = await openWorld();
    start(w, A);
    end(w, A);
    await frame(w);
    const seen = [pointer(w)];
    await frame(w);
    seen.push(pointer(w));
    expect(seen).toEqual(["touch -JR", "mouse ---"]);
  });

  it("A2 a finger that replaces another between two frames is a release and a press in that frame", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    end(w, A);
    start(w, B);
    await frame(w);
    const swap = pointer(w);
    await frame(w);
    expect([swap, pointer(w)]).toEqual(["touch PJR", "touch P--"]);
  });

  it("A2 a finger that comes under the id of one that went, between two frames, is a release and a press", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    end(w, A);
    start(w, A);
    await frame(w);
    const swap = pointer(w);
    await frame(w);
    expect([swap, pointer(w)]).toEqual(["touch PJR", "touch P--"]);
  });

  it("A2 a finger that comes under the id of one still down (its touchend was lost) is a release and a press", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    start(w, A);
    await frame(w);
    expect(pointer(w)).toBe("touch PJR");
  });

  it("A2 the first point of a two-finger touch is the pointer", async () => {
    const w = await openWorld();
    start(w, A);
    fire(w, "touchstart", [B], [A, B]);
    await frame(w);
    const p = w.handle.engine.run(() => usePointer());
    expect([pointer(w), p.position.x, w.handle.engine.inject("input").touch.pointCount]).toEqual([
      "touch PJ-",
      100,
      2,
    ]);
  });

  it("A2 the oldest finger down is the pointer, even when a finger came back under the id of a finger that went", async () => {
    const w = await openWorld();
    start(w, A);
    fire(w, "touchstart", [B], [A, B]);
    await frame(w);
    fire(w, "touchend", [A], [B]);
    fire(w, "touchstart", [{ ...A, x: 700 }], [B, { ...A, x: 700 }]);
    await frame(w);
    const p = w.handle.engine.run(() => usePointer());
    expect([pointer(w), p.position.x]).toEqual(["touch P--", 300]);
  });

  it("A5 two fingers at once are both seen", async () => {
    const w = await openWorld();
    start(w, A);
    fire(w, "touchstart", [B], [A, B]);
    await frame(w);
    const { touch } = w.handle.engine.inject("input");
    expect([touch.pointCount, touch.getPoint(1)?.phase, touch.getPoint(2)?.phase]).toEqual([
      2,
      "stationary",
      "stationary",
    ]);
    fire(w, "touchend", [A], [B]);
    await frame(w);
    expect([touch.pointCount, pointer(w)]).toEqual([1, "touch P--"]);
  });

  it("A5 a finger cancelled by the system is a release", async () => {
    const w = await openWorld();
    start(w, A);
    cancel(w, A);
    await frame(w);
    expect(pointer(w)).toBe("touch -JR");
  });

  it("the move of a finger since the last frame is the delta of the pointer, summed", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    move(w, { ...A, x: 120 });
    move(w, { ...A, x: 150, y: 110 });
    await frame(w);
    const dragged = w.handle.engine.run(() => usePointer()).delta;
    await frame(w);
    const still = w.handle.engine.run(() => usePointer()).delta;
    move(w, { ...A, x: 180, y: 110 });
    end(w, { ...A, x: 180, y: 110 });
    await frame(w);
    const lifted = w.handle.engine.run(() => usePointer()).delta;
    expect([dragged, still, lifted]).toEqual([
      { x: 50, y: 10 },
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ]);
  });

  it("a finger that moved reads stationary, with no delta, once a frame has run (as the docs say)", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    move(w, { ...A, x: 150 });
    await frame(w);
    const point = w.handle.engine.inject("input").touch.getPoint(1);
    expect([point?.phase, point?.deltaPosition, point?.position.x]).toEqual([
      "stationary",
      { x: 0, y: 0 },
      150,
    ]);
  });

  it("a tap after a frame with no finger is still seen (second call)", async () => {
    const w = await openWorld();
    for (let i = 0; i < 3; i += 1) {
      await frame(w);
      start(w, A);
      end(w, A);
      await frame(w);
      expect([i, pointer(w)]).toEqual([i, "touch -JR"]);
    }
  });

  it("A6 a lost focus between a tap and its frame gives no press", async () => {
    const w = await openWorld();
    start(w, A);
    end(w, A);
    blur();
    await frame(w);
    expect(pointer(w)).toBe("mouse ---");
  });

  it("A6 a finger held through a lost focus is gone, and its end is no release", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    blur();
    await frame(w);
    const after = [pointer(w), w.handle.engine.inject("input").touch.pointCount];
    end(w, A);
    await frame(w);
    expect([after, pointer(w)]).toEqual([["mouse ---", 0], "mouse ---"]);
  });

  it("A6 a reset of the touch device drops what waits and what the frame holds", async () => {
    const w = await openWorld();
    start(w, A);
    end(w, A);
    w.handle.engine.inject("input").touch.reset();
    await frame(w);
    expect(pointer(w)).toBe("mouse ---");
  });

  it("A6 the blur listener of the touch device is removed at detach", () => {
    const device = new TouchDevice();
    device.attach(window);
    try {
      window.dispatchEvent(touchEvent("touchstart", [A], [A]));
      device.detach(window);
      blur();
      expect(device.pointCount).toBe(1);
    } finally {
      device.detach(window);
      device.reset();
    }
  });

  it("A6 a tap waiting for its frame when the scene changes gives nothing, in both lock modes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ mode });
      start(w, A);
      end(w, A);
      await w.scenes.replace(w.other);
      await frame(w);
      expect([mode, pointer(w)]).toEqual([mode, "mouse ---"]);
    }
  });

  it("A6 a finger held across a scene change is still down, and its release is seen", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ mode });
      start(w, A);
      await frame(w);
      await w.scenes.replace(w.other);
      await frame(w);
      const held = pointer(w);
      end(w, A);
      await frame(w);
      expect([mode, held, pointer(w)]).toEqual([mode, "touch P--", "touch --R"]);
    }
  });

  it("A6 the release of a finger the frame has seen is kept when a tap under the same id is dropped", async () => {
    const w = await openWorld();
    start(w, A);
    await frame(w);
    end(w, A);
    start(w, A);
    end(w, A);
    await w.scenes.replace(w.other);
    await frame(w);
    expect(pointer(w)).toBe("touch --R");
  });

  it("A6 pause: a tap made before the modal is closed gives nothing in the scene that resumes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ mode });
      await w.scenes.push(w.modal);
      await frame(w);
      start(w, A);
      end(w, A);
      await w.scenes.back();
      await frame(w);
      expect([mode, pointer(w)]).toEqual([mode, "mouse ---"]);
    }
  });
});

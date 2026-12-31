import { describe, it, expect } from "vitest";
import { MouseDelta, MouseWheel } from "../src/contexts/mouse-sources.js";
import { MotionGesture } from "../src/contexts/gyro-sources.js";
import { TouchGesture, VirtualJoystick, VirtualButton } from "../src/contexts/touch-sources.js";
import { Composite2D, Composite } from "../src/contexts/composite.js";

describe("MouseDelta", () => {
  it("returns mouse:delta source", () => {
    const src = MouseDelta();
    expect(src._type).toBe("mouse:delta");
  });
});

describe("MouseWheel", () => {
  it("returns mouse:wheel source", () => {
    const src = MouseWheel();
    expect(src._type).toBe("mouse:wheel");
  });
});

describe("MotionGesture", () => {
  it("creates Shake gesture with default threshold", () => {
    const src = MotionGesture.Shake();
    expect(src).toEqual({ _type: "motion:shake", threshold: 15 });
  });

  it("creates Shake gesture with custom threshold", () => {
    const src = MotionGesture.Shake({ threshold: 20 });
    expect(src).toEqual({ _type: "motion:shake", threshold: 20 });
  });

  it("creates Tilt gesture", () => {
    const src = MotionGesture.Tilt({ axis: "roll", degrees: 30 });
    expect(src).toEqual({ _type: "motion:tilt", axis: "roll", degrees: 30 });
  });

  it("creates Tilt with pitch axis", () => {
    const src = MotionGesture.Tilt({ axis: "pitch", degrees: 45 });
    expect(src).toEqual({ _type: "motion:tilt", axis: "pitch", degrees: 45 });
  });
});

describe("TouchGesture", () => {
  it("creates Tap gesture with defaults", () => {
    const src = TouchGesture.Tap();
    expect(src).toEqual({ _type: "gesture:tap", fingers: 1, maxDuration: 0.3 });
  });

  it("creates Tap gesture with 2 fingers", () => {
    const src = TouchGesture.Tap({ fingers: 2 });
    expect(src).toEqual({ _type: "gesture:tap", fingers: 2, maxDuration: 0.3 });
  });

  it("creates Swipe gesture", () => {
    const src = TouchGesture.Swipe({ direction: "left" });
    expect(src).toEqual({ _type: "gesture:swipe", direction: "left", minDistance: 50 });
  });

  it("creates Swipe with custom minDistance", () => {
    const src = TouchGesture.Swipe({ direction: "up", minDistance: 100 });
    expect(src).toEqual({ _type: "gesture:swipe", direction: "up", minDistance: 100 });
  });

  it("creates Pinch gesture", () => {
    const src = TouchGesture.Pinch();
    expect(src._type).toBe("gesture:pinch");
  });

  it("creates Rotate gesture", () => {
    const src = TouchGesture.Rotate();
    expect(src._type).toBe("gesture:rotate");
  });
});

describe("VirtualJoystick / VirtualButton", () => {
  it("creates VirtualJoystick source", () => {
    const src = VirtualJoystick("left");
    expect(src).toEqual({ _type: "virtual:joystick", id: "left" });
  });

  it("creates VirtualButton source", () => {
    const src = VirtualButton("jump");
    expect(src).toEqual({ _type: "virtual:button", id: "jump" });
  });
});

describe("Composite2D", () => {
  it("creates composite2d source", () => {
    const src = Composite2D({ up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" });
    expect(src._type).toBe("composite2d");
    expect(src.up).toBe("KeyW");
    expect(src.down).toBe("KeyS");
    expect(src.left).toBe("KeyA");
    expect(src.right).toBe("KeyD");
  });
});

describe("Composite (1D)", () => {
  it("creates composite1d source", () => {
    const src = Composite({ negative: "KeyA", positive: "KeyD" });
    expect(src._type).toBe("composite1d");
    expect(src.positive).toBe("KeyD");
    expect(src.negative).toBe("KeyA");
  });
});

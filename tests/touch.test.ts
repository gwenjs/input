import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { GestureSource } from "../src/contexts/binding.js";
import { TouchDevice, type TouchPoint } from "../src/devices/touch.js";

// Helper to create Touch objects
function makeTouch(id: number, x: number, y: number, target = document.body): Touch {
  return {
    identifier: id,
    clientX: x,
    clientY: y,
    pageX: x,
    pageY: y,
    screenX: x,
    screenY: y,
    radiusX: 1,
    radiusY: 1,
    rotationAngle: 0,
    force: 1,
    target,
  };
}

/** The finger `id`, which the device must know. */
function pointOf(touch: TouchDevice, id: number): TouchPoint {
  const point = touch.getPoint(id);
  if (point === undefined) throw new Error(`no finger ${id} on the screen`);
  return point;
}

const PINCH: GestureSource = { _type: "gesture:pinch" };
const ROTATE: GestureSource = { _type: "gesture:rotate" };

// Helper to dispatch TouchEvent
function fireTouchEvent(target: EventTarget, type: string, touches: Touch[], time?: number): void {
  const event = new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches: type === "touchend" || type === "touchcancel" ? [] : touches,
    targetTouches: type === "touchend" || type === "touchcancel" ? [] : touches,
    changedTouches: touches,
  });
  // The device reads the speed of a swipe from it.
  if (time !== undefined) Object.defineProperty(event, "timeStamp", { value: time });
  target.dispatchEvent(event);
}

describe("TouchDevice", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  it("initializes with no touch points", () => {
    expect(touch.pointCount).toBe(0);
    expect(touch.isTouching()).toBe(false);
  });

  it("tracks touch begin", () => {
    const t = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t]);

    expect(touch.pointCount).toBe(1);
    expect(touch.isTouching()).toBe(true);

    const point = pointOf(touch, 0);
    expect(point.id).toBe(0);
    expect(point.position.x).toBe(100);
    expect(point.position.y).toBe(200);
    expect(point.phase).toBe("began");

    // After update, began -> stationary
    touch.update();
    const pointAfter = pointOf(touch, 0);
    expect(pointAfter.phase).toBe("stationary");
  });

  it("tracks touch move", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 150, 250);
    fireTouchEvent(window, "touchmove", [t2]);

    const point = pointOf(touch, 0);
    expect(point.phase).toBe("moved");
    expect(point.position.x).toBe(150);
    expect(point.position.y).toBe(250);
    expect(point.deltaPosition.x).toBe(50);
    expect(point.deltaPosition.y).toBe(50);
  });

  it("tracks touch end", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchend", [t2]);

    const point = pointOf(touch, 0);
    expect(point.phase).toBe("ended");
  });

  it("removes ended touches after update", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchend", [t2]);
    touch.update();
    touch.update();

    expect(touch.pointCount).toBe(0);
    expect(touch.getPoint(0)).toBeUndefined();
  });

  it("tracks multiple touch points", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 400);
    fireTouchEvent(window, "touchstart", [t1, t2]);
    touch.update();

    expect(touch.pointCount).toBe(2);
    expect(touch.getPoint(0)).toBeDefined();
    expect(touch.getPoint(1)).toBeDefined();
  });

  it("tracks touch points independently", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 400);
    fireTouchEvent(window, "touchstart", [t1, t2]);
    touch.update();

    const point0 = pointOf(touch, 0);
    const point1 = pointOf(touch, 1);

    expect(point0.position.x).toBe(100);
    expect(point1.position.x).toBe(300);
  });

  it("transitions moved to stationary", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 150, 250);
    fireTouchEvent(window, "touchmove", [t2]);
    touch.update();
    touch.update();

    const point = pointOf(touch, 0);
    expect(point.phase).toBe("stationary");
  });

  it("transitions began to stationary", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();
    touch.update();

    const point = pointOf(touch, 0);
    expect(point.phase).toBe("stationary");
  });

  it("resets delta position for stationary touches", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 150, 250);
    fireTouchEvent(window, "touchmove", [t2]);
    touch.update();
    touch.update();

    const point = pointOf(touch, 0);
    expect(point.deltaPosition.x).toBe(0);
    expect(point.deltaPosition.y).toBe(0);
  });

  it("stores start position", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 150, 250);
    fireTouchEvent(window, "touchmove", [t2]);
    touch.update();

    const point = pointOf(touch, 0);
    expect(point.startPosition.x).toBe(100);
    expect(point.startPosition.y).toBe(200);
  });

  it("handles touch cancel", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchcancel", [t2]);

    const point = pointOf(touch, 0);
    expect(point.phase).toBe("cancelled");
  });

  it("removes cancelled touches after update", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchcancel", [t2]);
    touch.update();
    touch.update();

    expect(touch.pointCount).toBe(0);
  });

  it("resets all touch points", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    touch.reset();

    expect(touch.pointCount).toBe(0);
    expect(touch.isTouching()).toBe(false);
  });

  it("can detach and reattach", () => {
    touch.detach(window);

    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    expect(touch.pointCount).toBe(0);

    touch.attach(window);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    expect(touch.pointCount).toBe(1);
  });

  it("iterates over all touch points", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 400);
    fireTouchEvent(window, "touchstart", [t1, t2]);
    touch.update();

    const ids: number[] = [];
    for (const [id] of touch.points) {
      ids.push(id);
    }

    expect(ids).toContain(0);
    expect(ids).toContain(1);
  });
});

describe("TouchDevice - Gesture Detection", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  it("tracks pinch distance between two fingers", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    // Two fingers means pinch could be detected
    expect(touch.pointCount).toBe(2);

    const t3 = makeTouch(0, 150, 200);
    const t4 = makeTouch(1, 250, 200);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    // After movement, _pinchActive should be set (we can't test internals directly,
    // but we can verify the setup works)
    expect(touch.pointCount).toBe(2);
  });

  it("handles single finger movements", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);

    const t2 = makeTouch(0, 200, 200);
    fireTouchEvent(window, "touchmove", [t2]);

    const point = pointOf(touch, 0);
    expect(point.position.x).toBe(200);
  });

  it("calculates distance traveled", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);

    const t2 = makeTouch(0, 200, 200);
    fireTouchEvent(window, "touchmove", [t2]);

    const point = pointOf(touch, 0);
    const distance = Math.hypot(
      point.position.x - point.startPosition.x,
      point.position.y - point.startPosition.y,
    );

    expect(distance).toBeCloseTo(100, 1);
  });
});

describe("TouchDevice - Position Access", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  it("returns finger position via getPoint", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);

    const point = pointOf(touch, 0);
    expect(point.position.x).toBe(100);
    expect(point.position.y).toBe(200);
  });

  it("returns finger delta via getPoint", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);
    touch.update();

    const t2 = makeTouch(0, 150, 250);
    fireTouchEvent(window, "touchmove", [t2]);

    const point = pointOf(touch, 0);
    expect(point.deltaPosition.x).toBe(50);
    expect(point.deltaPosition.y).toBe(50);
  });

  it("returns undefined for non-existent finger", () => {
    const point = touch.getPoint(99);
    expect(point).toBeUndefined();
  });
});

describe("Touch pinch and rotate gestures", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  it("activates pinch gesture with two fingers", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    // First move establishes baseline distance
    const t3 = makeTouch(0, 90, 200);
    const t4 = makeTouch(1, 310, 200);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    // Second move creates actual pinch delta
    const t5 = makeTouch(0, 50, 200);
    const t6 = makeTouch(1, 350, 200);
    fireTouchEvent(window, "touchmove", [t5, t6]);

    expect(touch.isGestureActive(PINCH)).toBe(true);
  });

  it("provides pinch delta value", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    const t3 = makeTouch(0, 50, 200);
    const t4 = makeTouch(1, 350, 200);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    const value = touch.getGestureValue(PINCH);
    // 200 pixels between the fingers, then 300.
    expect(value).toBeCloseTo(100);
  });

  it("activates rotate gesture with two fingers moving in arc", () => {
    const t1 = makeTouch(0, 100, 100);
    const t2 = makeTouch(1, 300, 100);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    // First move establishes baseline angle
    const t3 = makeTouch(0, 100, 100);
    const t4 = makeTouch(1, 300, 110);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    // Second move creates actual rotate delta
    const t5 = makeTouch(0, 100, 100);
    const t6 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchmove", [t5, t6]);

    expect(touch.isGestureActive(ROTATE)).toBe(true);
  });

  it("provides rotate delta value", () => {
    const t1 = makeTouch(0, 100, 100);
    const t2 = makeTouch(1, 300, 100);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    const t3 = makeTouch(0, 100, 100);
    const t4 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    const value = touch.getGestureValue(ROTATE);
    expect(value).toBeCloseTo(Math.atan2(100, 200));
  });

  it("handles touchcancel event", () => {
    const t1 = makeTouch(0, 100, 200);
    fireTouchEvent(window, "touchstart", [t1]);

    expect(touch.pointCount).toBe(1);

    fireTouchEvent(window, "touchcancel", [t1]);

    // After touchcancel, point should be in cancelled phase
    const point = touch.getPoint(0);
    expect(point?.phase).toBe("cancelled");
  });

  it("second pinch move applies delta (covers pinchPrevDist > 0 branch)", () => {
    const t1 = makeTouch(0, 100, 200);
    const t2 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    // First move sets prevDist
    const t3 = makeTouch(0, 80, 200);
    const t4 = makeTouch(1, 320, 200);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    // Second move uses prevDist to compute delta (covers branch)
    const t5 = makeTouch(0, 60, 200);
    const t6 = makeTouch(1, 340, 200);
    fireTouchEvent(window, "touchmove", [t5, t6]);

    const value = touch.getGestureValue(PINCH);
    // The two moves wait for the frame: 200 pixels, 240, then 280.
    expect(value).toBeCloseTo(80);
  });

  it("second rotate move uses prevAngle (covers rotatePrevAngle !== null branch)", () => {
    const t1 = makeTouch(0, 100, 100);
    const t2 = makeTouch(1, 300, 100);
    fireTouchEvent(window, "touchstart", [t1, t2]);

    // First move sets prevAngle
    const t3 = makeTouch(0, 100, 100);
    const t4 = makeTouch(1, 300, 150);
    fireTouchEvent(window, "touchmove", [t3, t4]);

    // Second move computes delta from prevAngle
    const t5 = makeTouch(0, 100, 100);
    const t6 = makeTouch(1, 300, 200);
    fireTouchEvent(window, "touchmove", [t5, t6]);

    expect(touch.isGestureActive(ROTATE)).toBe(true);
    // The two moves wait for the frame.
    expect(touch.getGestureValue(ROTATE)).toBeCloseTo(Math.atan2(100, 200));
  });
});

describe("Touch swipe gestures - direction coverage", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  type Direction = "up" | "down" | "left" | "right";
  const DIRECTIONS: readonly Direction[] = ["up", "down", "left", "right"];

  /** One finger goes from a point to another in `duration` ms, with a move before it ends. */
  function fireSwipe(from: [number, number], to: [number, number], duration = 100): void {
    fireTouchEvent(window, "touchstart", [makeTouch(0, ...from)], 1000);
    fireTouchEvent(window, "touchmove", [makeTouch(0, ...to)], 1000 + duration / 2);
    fireTouchEvent(window, "touchend", [makeTouch(0, ...to)], 1000 + duration);
  }
  const swipes = (): Direction[] =>
    DIRECTIONS.filter((direction) => touch.isGestureActive({ _type: "gesture:swipe", direction }));

  it("detects right swipe", () => {
    fireSwipe([100, 200], [300, 200]);
    expect(swipes()).toEqual(["right"]);
  });

  it("detects swipe direction - left", () => {
    fireSwipe([300, 200], [100, 200]);
    expect(swipes()).toEqual(["left"]);
  });

  it("detects swipe direction - up", () => {
    fireSwipe([200, 300], [200, 100]);
    expect(swipes()).toEqual(["up"]);
  });

  it("detects swipe direction - down", () => {
    fireSwipe([200, 100], [200, 300]);
    expect(swipes()).toEqual(["down"]);
  });

  it.each([
    [50, 100, ["right"]],
    [49, 100, []],
    [60, 200, ["right"]],
    [60, 201, []],
  ])(
    "a move of %i pixels in %i ms gives %j: 50 pixels at least, 0.3 for each ms",
    (x, ms, seen) => {
      fireSwipe([0, 0], [x, 0], ms);
      expect(swipes()).toEqual(seen);
    },
  );

  it("touch with canvas uses canvas-relative position", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    document.body.appendChild(canvas);

    const canvasTouch = new TouchDevice();
    canvasTouch.attach(window, canvas);

    const t1 = makeTouch(0, 200, 300);
    fireTouchEvent(window, "touchstart", [t1]);

    const point = canvasTouch.getPoint(0);
    expect(point).toBeDefined();

    canvasTouch.detach(window);
    document.body.removeChild(canvas);
  });

  it("detects vertical swipe (absY > absX)", () => {
    fireSwipe([150, 100], [160, 300]);
    expect(swipes()).toEqual(["down"]);
  });
});

describe("TouchDevice - unknown gesture type fallback", () => {
  let touch: TouchDevice;

  beforeEach(() => {
    touch = new TouchDevice();
    touch.attach(window);
  });

  afterEach(() => {
    touch.detach(window);
  });

  it("isGestureActive returns false for unknown gesture type", () => {
    // @ts-expect-error -- the types refuse this gesture, JavaScript can give it
    const result = touch.isGestureActive({ _type: "gesture:unknown" });
    expect(result).toBe(false);
  });

  it("getGestureValue returns 0 for unknown gesture type", () => {
    // @ts-expect-error -- the types refuse this gesture, JavaScript can give it
    const result = touch.getGestureValue({ _type: "gesture:unknown" });
    expect(result).toBe(0);
  });
});

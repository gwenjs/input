/**
 * Two sources on one axis (#96). A position (key, stick, angle) counts once per direction: the
 * strongest. An amount (mouse, wheel, pinch) adds up. Real engine, real plugin, DOM events.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  GyroAxis,
  Keys,
  MotionGesture,
  MouseButton,
  MouseDelta,
  MouseWheel,
  Scale,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
} from "../src/index.js";
import type { ActionRef, BindingEntry, BindingSource } from "../src/index.js";
import {
  closeWorlds,
  frame,
  openWorld,
  touchEvent,
  type World,
  type WorldOptions,
} from "./fixtures/touch-world.js";

const Run = defineAction("AxRun", { type: "axis1d" });
const Move = defineAction("AxMove", { type: "axis2d" });
const ad = Composite({ negative: Keys.A, positive: Keys.D });
const arrows = Composite({ negative: Keys.ArrowLeft, positive: Keys.ArrowRight });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
const arrows2D = Composite2D({
  up: Keys.ArrowUp,
  down: Keys.ArrowDown,
  left: Keys.ArrowLeft,
  right: Keys.ArrowRight,
});
const half = { processors: [Scale(0.5)] };

afterEach(async () => {
  Reflect.deleteProperty(navigator, "getGamepads");
  await closeWorlds();
});

const game = (bindings: BindingEntry[], options: WorldOptions = {}) =>
  openWorld({
    target: window,
    contexts: [defineInputContext("ax", { priority: 0, bindings })],
    ...options,
  });
const state = <T extends "axis1d" | "axis2d">(w: World, action: ActionRef<T>) =>
  w.handle.engine.inject("input").player(0).action(action);
const event = (type: string, values: object) => {
  window.dispatchEvent(Object.assign(new Event(type), values));
};
/** The value of `Run` or `Move` while these keys are held, and no other. */
async function hold<T extends "axis1d" | "axis2d">(
  w: World,
  action: ActionRef<T>,
  codes: string[],
) {
  for (const code of codes) event("keydown", { code });
  await frame(w);
  const seen = state(w, action);
  for (const code of codes) event("keyup", { code });
  await frame(w);
  return seen;
}

describe("two positions on one axis", () => {
  it("in the same direction count once, on axis1d", async () => {
    const w = await game([bind(Run, ad), bind(Run, arrows)]);
    const right = { type: "axis1d", value: 1, rawValue: 1 };
    expect(await hold(w, Run, [Keys.D])).toEqual(right);
    expect(await hold(w, Run, [Keys.D, Keys.ArrowRight])).toEqual(right);
    expect(await hold(w, Run, [Keys.A, Keys.ArrowLeft])).toEqual({
      ...right,
      value: -1,
      rawValue: -1,
    });
  });

  it("in the same direction count once, on axis2d, and its magnitude is 1", async () => {
    const w = await game([bind(Move, wasd), bind(Move, arrows2D)]);
    const right = { type: "axis2d", value: { x: 1, y: 0 }, rawValue: { x: 1, y: 0 }, magnitude: 1 };
    expect(await hold(w, Move, [Keys.D, Keys.ArrowRight])).toEqual(right);
    expect(await hold(w, Move, [Keys.W, Keys.ArrowUp])).toMatchObject({ value: { x: 0, y: -1 } });
  });

  it("in opposite directions give 0, and the two keys of one source end each other first", async () => {
    const w = await game([
      bind(Run, ad),
      bind(Run, arrows),
      bind(Move, wasd),
      bind(Move, arrows2D),
    ]);
    expect(await hold(w, Run, [Keys.A, Keys.D])).toMatchObject({ value: 0 });
    expect(await hold(w, Run, [Keys.A, Keys.ArrowRight])).toMatchObject({ value: 0 });
    expect(await hold(w, Move, [Keys.A, Keys.ArrowRight])).toMatchObject({ value: { x: 0, y: 0 } });
    expect(await hold(w, Move, [Keys.A, Keys.D, Keys.ArrowRight])).toMatchObject({
      value: { x: 1, y: 0 },
    });
  });

  it("of two strengths: the strongest of each side counts, after the processors", async () => {
    const w = await game([bind(Run, ad), bind(Run, arrows, half)]);
    expect(await hold(w, Run, [Keys.ArrowRight])).toMatchObject({ value: 0.5, rawValue: 1 });
    expect(await hold(w, Run, [Keys.D, Keys.ArrowRight])).toMatchObject({ value: 1, rawValue: 1 });
    expect(await hold(w, Run, [Keys.A, Keys.ArrowRight])).toMatchObject({
      value: -0.5,
      rawValue: 0,
    });
  });

  it("a stick pushed halfway and a key give 1, and -0.5 with the key of the other side", async () => {
    const pad = { connected: true, index: 0, axes: [0.5, 0, 0, 0], buttons: [] };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
    const w = await game([bind(Run, ad), bind(Run, GamepadStick.LeftX)]);
    expect(await hold(w, Run, [])).toMatchObject({ value: 0.5, rawValue: 0.5 });
    expect(await hold(w, Run, [Keys.D])).toMatchObject({ value: 1, rawValue: 1 });
    expect(await hold(w, Run, [Keys.A])).toMatchObject({ value: -0.5, rawValue: -0.5 });
  });

  it("are not cut: Scale(2) gives 2, alone or with another source", async () => {
    const w = await game([bind(Run, ad, { processors: [Scale(2)] }), bind(Run, arrows)]);
    expect(await hold(w, Run, [Keys.D])).toMatchObject({ value: 2, rawValue: 1 });
    expect(await hold(w, Run, [Keys.D, Keys.ArrowRight])).toMatchObject({ value: 2, rawValue: 1 });
  });

  it("on two axes: the diagonal of a keyboard keeps its value", async () => {
    const w = await game([bind(Move, wasd), bind(Move, arrows2D)]);
    const { value, magnitude } = await hold(w, Move, [Keys.W, Keys.D]);
    expect([value, magnitude]).toEqual([{ x: 1, y: -1 }, Math.SQRT2]);
    expect(await hold(w, Move, [Keys.W, Keys.ArrowRight])).toMatchObject({
      value: { x: 1, y: -1 },
    });
  });

  it("of two active contexts count once too", async () => {
    const context = (name: string, priority: number, binding: BindingEntry) =>
      defineInputContext(name, { priority, bindings: [binding] });
    const contexts = [context("low", 0, bind(Run, ad)), context("high", 9, bind(Run, arrows))];
    const w = await openWorld({ target: window, contexts });
    expect(await hold(w, Run, [Keys.D, Keys.ArrowRight])).toMatchObject({ value: 1, rawValue: 1 });
  });
});

describe("amounts", () => {
  it("add up, and are added to the positions", async () => {
    const w = await game([
      bind(Move, wasd),
      bind(Move, arrows2D),
      bind(Move, MouseDelta(), half),
      bind(Move, MouseDelta()),
    ]);
    for (const code of [Keys.D, Keys.ArrowRight]) event("keydown", { code });
    event("mousemove", { clientX: 0, clientY: 0, movementX: 10, movementY: -4 });
    await frame(w);
    expect(state(w, Move)).toMatchObject({
      value: { x: 1 + 5 + 10, y: -2 - 4 },
      rawValue: { x: 1 + 10 + 10, y: -4 - 4 },
    });
  });
});

describe("each source of the API that can drive an axis", () => {
  const AMOUNTS = ["MouseDelta", "MouseWheel", "Pinch", "Rotate", "RotationRate"];
  // A new gesture, stick or gyroscope source with no line here does not compile.
  type Listed =
    | keyof typeof GamepadStick
    | keyof typeof GyroAxis
    | keyof typeof TouchGesture
    | keyof typeof MotionGesture;
  const sources: Readonly<Record<string, BindingSource> & Record<Listed, BindingSource>> = {
    Key: Keys.D,
    MouseButton: MouseButton.Left,
    GamepadButton: GamepadButtons.South,
    ...GamepadStick,
    ...GyroAxis,
    Composite: ad,
    Composite2D: wasd,
    MouseDelta: MouseDelta(),
    MouseWheel: MouseWheel(),
    Tap: TouchGesture.Tap(),
    Swipe: TouchGesture.Swipe({ direction: "right" }),
    Shake: MotionGesture.Shake(),
    Tilt: MotionGesture.Tilt({ axis: "roll", degrees: 10 }),
    Pinch: TouchGesture.Pinch(),
    Rotate: TouchGesture.Rotate(),
    VirtualButton: VirtualButton("fire"),
    VirtualJoystick: VirtualJoystick("stick"),
    VirtualJoystickX: VirtualJoystick("stick", { axis: "x" }),
  };
  const TWO_AXES = [
    "Left",
    "Right",
    "RotationRate",
    "Composite2D",
    "MouseDelta",
    "VirtualJoystick",
  ];

  it.each(Object.entries(sources))("%s, bound twice", async (name, source) => {
    const two = TWO_AXES.includes(name);
    const action = (id: string) => defineAction(id, { type: two ? "axis2d" : "axis1d" });
    const [once, twice] = [action("AxOnce"), action("AxTwice")];
    const pad = {
      connected: true,
      index: 0,
      axes: [0.5, -0.5, 0.75, -0.75],
      buttons: Array.from({ length: 17 }, () => ({ pressed: true, touched: true, value: 1 })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
    const w = await game([bind(once, source), bind(twice, source), bind(twice, source)], {
      buttons: ["fire"],
      joysticks: ["stick"],
      config: { gyro: { smoothing: 1, deadZone: 0 } },
    });
    await frame(w);

    const [button, stick] = document.getElementById("gwen-input-overlay")?.children ?? [];
    const [a, b, far] = [1, 2, 3].map((id) => ({ id, x: id * 100, y: id * id * 10 }));
    if (!a || !b || !far) throw new Error("three fingers");
    for (const control of [button, stick]) {
      const at = { id: control === stick ? 8 : 9, x: 300, y: 200 };
      control?.dispatchEvent(touchEvent("touchstart", [at], [at]));
      control?.dispatchEvent(touchEvent("touchmove", [at], [at]));
    }
    if (name === "Tap" || name === "Swipe") {
      const last = { ...a, x: name === "Tap" ? a.x : a.x + 200 };
      window.dispatchEvent(touchEvent("touchstart", [a], [a]));
      window.dispatchEvent(touchEvent("touchmove", [last], [last]));
      window.dispatchEvent(touchEvent("touchend", [last], []));
    } else {
      window.dispatchEvent(touchEvent("touchstart", [a, b], [a, b]));
      window.dispatchEvent(touchEvent("touchmove", [{ ...far, id: 2 }], [a, { ...far, id: 2 }]));
    }
    event("keydown", { code: Keys.D });
    event("mousedown", { button: 0, clientX: 0, clientY: 0 });
    event("mousemove", { clientX: 0, clientY: 0, movementX: 10, movementY: -4 });
    event("wheel", { deltaX: 0, deltaY: 100, deltaMode: 0 });
    event("deviceorientation", { alpha: 30, beta: 45, gamma: 20 });
    event("devicemotion", {
      rotationRate: { alpha: 1, beta: 2, gamma: 3 },
      acceleration: { x: 20, y: 0, z: 0 },
    });
    await frame(w);

    const [one, both] = [state(w, once), state(w, twice)].map(({ value }) =>
      typeof value === "number" ? [value] : [value.x, value.y],
    );
    expect(one?.some((n) => n !== 0)).toBe(true);
    const times = AMOUNTS.includes(name) ? 2 : 1;
    expect(both).toEqual(one?.map((n) => n * times));
  });
});

describe("a source that throws", () => {
  // Only a frame reads the factor. The plugin catches the error, and the game goes on.
  const broken = Scale(1);
  Object.defineProperty(broken, "factor", {
    get: () => {
      throw new Error("a broken processor");
    },
  });
  const leftover = async <T extends "axis1d" | "axis2d">(
    action: ActionRef<T>,
    source: BindingSource,
    unused: BindingSource,
  ) => {
    const other = await game([{ action, source: unused, processors: [], interactions: [] }]);
    const entry = { action, source, processors: [], interactions: [] };
    const bad = await game([entry, { ...entry, processors: [broken] }]);
    event("keydown", { code: Keys.D });
    await frame(bad);
    await frame(other);
    event("keyup", { code: Keys.D });
    return state(other, action);
  };

  it("leaves nothing to the action of another engine, on axis1d", async () => {
    expect(await leftover(Run, ad, arrows)).toEqual({ type: "axis1d", value: 0, rawValue: 0 });
  });

  it("leaves nothing to the action of another engine, on axis2d", async () => {
    const zero = { x: 0, y: 0 };
    expect(await leftover(Move, wasd, arrows2D)).toMatchObject({ value: zero, rawValue: zero });
  });
});

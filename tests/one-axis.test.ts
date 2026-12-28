/**
 * Ticket #57: one axis of an on-screen joystick drives a one-axis action, and a source of two axes
 * bound to one is refused. Real engine, real input plugin, DOM touch events on the joystick.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadStick,
  GyroAxis,
  Invert,
  Keys,
  MouseDelta,
  Scale,
  VirtualJoystick,
} from "../src/index.js";
import type { ActionRef, BindingSource } from "../src/index.js";
import {
  closeWorlds,
  frame,
  openWorld,
  touchEvent,
  value,
  type Finger,
  type World,
} from "./fixtures/touch-world.js";

const steer = defineAction("OaSteer", { type: "axis1d" });
const climb = defineAction("OaClimb", { type: "axis1d" });
const tuned = defineAction("OaTuned", { type: "axis1d" });
const move = defineAction("OaMove", { type: "axis2d" });
const context = defineInputContext("oa", {
  priority: 0,
  bindings: [
    bind(steer, VirtualJoystick("stick", { axis: "x" })),
    bind(steer, Keys.ArrowLeft),
    bind(climb, VirtualJoystick("stick", { axis: "y" })),
    bind(tuned, VirtualJoystick("stick", { axis: "x" }), { processors: [Invert(), Scale(0.5)] }),
    bind(move, VirtualJoystick("stick")),
  ],
});
const options = { contexts: [context], joysticks: ["stick"] };

/** In jsdom the joystick is at 0,0: the place of the finger is the push. */
const finger = (x: number, y: number): Finger => ({ id: 1, x, y });
const stick = (): Element => {
  const el = document.getElementById("gwen-input-overlay")?.children[0];
  if (el === undefined) throw new Error("no virtual joystick");
  return el;
};
async function push(w: World, x: number, y: number): Promise<void> {
  const at = finger(x, y);
  stick().dispatchEvent(touchEvent("touchstart", [at], [at]));
  stick().dispatchEvent(touchEvent("touchmove", [at], [at]));
  await frame(w);
}
async function release(w: World): Promise<void> {
  stick().dispatchEvent(touchEvent("touchend", [finger(0, 0)], []));
  await frame(w);
}
const state = <T extends "axis1d" | "axis2d">(w: World, action: ActionRef<T>) =>
  w.handle.engine.inject("input").player(0).action(action);

afterEach(closeWorlds);

describe("one axis of an on-screen joystick (#57)", () => {
  it("axis x gives the horizontal value from -1 to 1, axis y the vertical one, 0 at rest", async () => {
    const w = await openWorld(options);
    const seen: Record<string, number[]> = {};
    const note = (name: string): void => {
      seen[name] = [value(w, steer), value(w, climb)].map((n) => Math.round(n * 1000) / 1000 + 0);
    };
    await frame(w);
    note("rest");
    await push(w, 500, 0);
    note("right");
    await release(w);
    note("released");
    await push(w, -500, 0);
    note("left");
    await release(w);
    await push(w, 0, 500);
    note("down");
    await release(w);
    await push(w, 500, -500);
    note("up and right");
    expect(seen).toEqual({
      rest: [0, 0],
      right: [1, 0],
      released: [0, 0],
      left: [-1, 0],
      down: [0, 1],
      "up and right": [0.707, -0.707],
    });
  });

  it("without axis, an axis2d action reads the whole joystick", async () => {
    const w = await openWorld(options);
    await push(w, 0, -500);
    const { x, y } = state(w, move).value;
    await release(w);
    expect([Math.round(x), Math.round(y), state(w, move).value]).toEqual([0, -1, { x: 0, y: 0 }]);
  });

  it("processors apply to the axis, and the bindings of one action are summed", async () => {
    const w = await openWorld({
      ...options,
      contexts: [
        defineInputContext("sum", {
          priority: 0,
          bindings: [
            bind(steer, VirtualJoystick("stick", { axis: "x" })),
            bind(steer, VirtualJoystick("stick", { axis: "x" }), { processors: [Scale(0.5)] }),
            bind(tuned, VirtualJoystick("stick", { axis: "x" }), {
              processors: [Invert(), Scale(0.5)],
            }),
          ],
        }),
      ],
    });
    await push(w, 500, 0);
    expect({ sum: value(w, steer), tuned: state(w, tuned) }).toEqual({
      sum: 1.5,
      tuned: { type: "axis1d", value: -0.5, rawValue: 1 },
    });
  });
});

describe("the names of the two axes of a joystick (#57)", () => {
  it("differ in a rebinding screen", async () => {
    const w = await openWorld(options);
    const actions = w.handle.engine.inject("input").player(0).getRemappableActions();
    const names = [steer, climb, move].map(
      (action) => actions.find(({ name }) => name === action.name)?.bindings[0]?.displayName,
    );
    expect(names).toEqual([
      "Virtual Joystick X (stick)",
      "Virtual Joystick Y (stick)",
      "Virtual Joystick (stick)",
    ]);
  });
});

/** The type of a source read from a JavaScript file or from data. */
const untyped = (source: BindingSource): BindingSource => source;

async function refusal(source: BindingSource): Promise<string> {
  const bindings = [bind(climb, Keys.W), bind(steer, untyped(source))];
  return openWorld({ contexts: [defineInputContext("bad", { priority: 0, bindings })] }).then(
    () => "registered",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

describe("a source of two axes on a one-axis action, types bypassed (#57)", () => {
  it("is refused when the context is registered, with the action, the source and the fix", async () => {
    const wasd = { up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D };
    const cases: Array<[BindingSource, string, string]> = [
      [GamepadStick.Left, "GamepadStick.Left", "GamepadStick.LeftX or GamepadStick.LeftY"],
      [GamepadStick.Right, "GamepadStick.Right", "GamepadStick.RightX or GamepadStick.RightY"],
      [VirtualJoystick("s"), 'VirtualJoystick("s")', '("s", { axis: "x" }) or { axis: "y" }'],
      [Composite2D(wasd), "Composite2D", "Composite({ negative, positive })"],
      [MouseDelta(), "MouseDelta()", 'an "axis2d" action'],
      [GyroAxis.RotationRate, "GyroAxis.RotationRate", 'an "axis2d" action'],
    ];
    const seen = await Promise.all(
      cases.map(async ([source, name, fix]) => {
        const message = await refusal(source);
        return [
          name,
          message.includes("CORE:PLUGIN_OPTIONS_INVALID"),
          message.includes('"OaSteer"'),
          message.includes(`received ${name}`),
          message.includes(fix),
        ];
      }),
    );
    expect(seen).toEqual(cases.map(([, name]) => [name, true, true, true, true]));
  });

  it("one-axis sources, keys and custom key codes are registered", async () => {
    const sources = [GamepadStick.LeftX, GyroAxis.Roll, Keys.W, "MyKey", 7];
    const seen = await Promise.all(sources.map((source) => refusal(source)));
    expect(seen).toEqual(sources.map(() => "registered"));
  });
});

import { expectTypeOf, test } from "vitest";
import { defineAction } from "../../src/actions/define-action.js";
import { defineInputSchema } from "../../src/actions/define-input-schema.js";
import { GamepadStick, GyroAxis } from "../../src/constants/gamepad.js";
import { Keys, type KeyCode } from "../../src/constants/keys.js";
import {
  bind,
  type BindingEntry,
  type BindingSource,
  type VirtualSource,
} from "../../src/contexts/binding.js";
import { Composite, Composite2D } from "../../src/contexts/composite.js";
import { MouseDelta, MouseWheel } from "../../src/contexts/mouse-sources.js";
import { TouchGesture, VirtualButton, VirtualJoystick } from "../../src/contexts/touch-sources.js";
import { Scale } from "../../src/processors/scale.js";
import type { ActionRef, ActionType } from "../../src/types.js";

const Steer = defineAction("Steer", { type: "axis1d" });
const Move = defineAction("Move", { type: "axis2d" });
const Jump = defineAction("Jump", { type: "button" });
const wasd = { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" };

test("a two-axis source on an axis1d action is a type error", () => {
  // @ts-expect-error the whole joystick has two axes.
  bind(Steer, VirtualJoystick("stick"));
  // @ts-expect-error the whole left stick has two axes.
  bind(Steer, GamepadStick.Left);
  // @ts-expect-error the whole right stick has two axes.
  bind(Steer, GamepadStick.Right);
  // @ts-expect-error four keys have two axes.
  bind(Steer, Composite2D(wasd));
  // @ts-expect-error the mouse moves on two axes.
  bind(Steer, MouseDelta());
  // @ts-expect-error the rotation rate has two axes.
  bind(Steer, GyroAxis.RotationRate);
  // @ts-expect-error an axis is "x" or "y".
  VirtualJoystick("stick", { axis: "z" });
});

test("a two-axis source on an axis1d action of a schema is a type error", () => {
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error the whole left stick has two axes.
    actions: { Steer: { type: "axis1d", bindings: [GamepadStick.Left] } },
  });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error so has the mouse, beside a key.
    actions: { Steer: { type: "axis1d", bindings: [Keys.A, MouseDelta()] } },
  });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error also in a source with options.
    actions: { Steer: { type: "axis1d", bindings: [{ source: GamepadStick.Left }] } },
  });
});

test("a source typed string does not hide the two-axis source beside it", () => {
  const code: string = "MyKey";
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error the whole left stick has two axes.
    actions: { S: { type: "axis1d", bindings: [code, GamepadStick.Left] } },
  });
});

test("a typo in an option of a binding of a schema is a type error, for every type of action", () => {
  const typo = { procesors: [Scale(2)] };
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error `procesors` does not exist.
    actions: { S: { type: "axis1d", bindings: [{ source: Keys.A, ...typo }] } },
  });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error `procesors` does not exist.
    actions: { S: { type: "axis2d", bindings: [{ source: GamepadStick.Left, ...typo }] } },
  });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error `procesors` does not exist.
    actions: { S: { type: "button", bindings: [{ source: Keys.A, ...typo }] } },
  });
});

test("the other sources of a schema keep their types", () => {
  const code: string = "MyKey";
  const { actions } = defineInputSchema("a", {
    priority: 0,
    actions: {
      Steer: {
        type: "axis1d",
        bindings: [
          Keys.A,
          7,
          code,
          VirtualJoystick("stick", { axis: "x" }),
          Composite({ negative: "KeyA", positive: "KeyD" }),
          { source: GamepadStick.LeftX, processors: [Scale(2)] },
        ],
      },
      Move: { type: "axis2d", bindings: [Composite2D(wasd), { source: GamepadStick.Left }] },
    },
  });
  expectTypeOf(actions.Steer).toEqualTypeOf<ActionRef<"axis1d">>();
  expectTypeOf(actions.Move).toEqualTypeOf<ActionRef<"axis2d">>();
  const variable = { Fire: { type: "axis1d" as const, bindings: ["KeyF", 0] } };
  defineInputSchema("a", { priority: 0, actions: variable });
});

test("a source with no two axes on an axis2d action is a type error (#65)", () => {
  // @ts-expect-error one axis of the joystick.
  bind(Move, VirtualJoystick("stick", { axis: "x" }));
  // @ts-expect-error one axis of the stick.
  bind(Move, GamepadStick.LeftX);
  // @ts-expect-error one axis of the gyroscope.
  bind(Move, GyroAxis.Roll);
  // @ts-expect-error two keys have one axis.
  bind(Move, Composite({ negative: "KeyA", positive: "KeyD" }));
  // @ts-expect-error the wheel has one axis.
  bind(Move, MouseWheel());
  // @ts-expect-error a pinch has one axis.
  bind(Move, TouchGesture.Pinch());
  // @ts-expect-error a key has none.
  bind(Move, Keys.W);
  // @ts-expect-error an on-screen button has none.
  bind(Move, VirtualButton("b"));
  // @ts-expect-error a gamepad button has none.
  bind(Move, 7);
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error also in a schema.
    actions: { Move: { type: "axis2d", bindings: [GamepadStick.LeftX] } },
  });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error also in a source with options.
    actions: { Move: { type: "axis2d", bindings: [{ source: Keys.W }] } },
  });
});

test("a helper for some types of action takes any source that fits them all (#65)", () => {
  const press = <T extends "button">(ref: ActionRef<T>) => bind(ref, Keys.W);
  const hold = <T extends "button" | "axis1d">(ref: ActionRef<T>, key: KeyCode) => bind(ref, key);
  const pad = <T extends "button" | "axis1d">(ref: ActionRef<T>) => bind(ref, 7);
  expectTypeOf(press(Jump)).toEqualTypeOf<BindingEntry>();
  expectTypeOf(hold(Steer, Keys.A)).toEqualTypeOf<BindingEntry>();
  expectTypeOf(pad(Steer)).toEqualTypeOf<BindingEntry>();
});

test("two-axis sources, and sources typed wider, drive an axis2d action", () => {
  const code: string = "MyKey";
  const move = (source: BindingSource) => bind(Move, source);
  const joystick = (source: VirtualSource) => bind(Move, source);
  const either = (first: boolean) => bind(Move, first ? GamepadStick.Left : GamepadStick.Right);
  bind(Move, GamepadStick.Right);
  bind(Move, GyroAxis.RotationRate);
  bind(Move, MouseDelta());
  bind(Move, code);
  expectTypeOf(move).returns.toEqualTypeOf<BindingEntry>();
  expectTypeOf(joystick).returns.toEqualTypeOf<BindingEntry>();
  expectTypeOf(either).returns.toEqualTypeOf<BindingEntry>();
});

test("one-axis sources drive an axis1d action", () => {
  const code: string = "MyKey";
  expectTypeOf(bind(Steer, VirtualJoystick("stick", { axis: "x" }))).toEqualTypeOf<BindingEntry>();
  bind(Steer, GamepadStick.LeftX);
  bind(Steer, GyroAxis.Roll);
  bind(Steer, Composite({ negative: "KeyA", positive: "KeyD" }));
  bind(Steer, MouseWheel());
  bind(Steer, TouchGesture.Pinch());
  bind(Steer, Keys.A);
  bind(Steer, 7);
  bind(Steer, code);
});

test("the other calls keep their types", () => {
  bind(Move, VirtualJoystick("stick"));
  bind(Move, GamepadStick.Left);
  bind(Move, Composite2D(wasd));
  bind(Jump, VirtualJoystick("stick"));
  bind<"axis1d">(Steer, Keys.A);
  const read = (ref: ActionRef<ActionType>, source: BindingSource) => bind(ref, source);
  const steer = (source: BindingSource) => bind(Steer, source);
  const both = <T extends ActionType>(ref: ActionRef<T>, key: string, pad: BindingSource) => [
    bind(ref, key),
    bind(ref, pad),
  ];
  expectTypeOf(both(Steer, "KeyA", 7)).toEqualTypeOf<BindingEntry[]>();
  expectTypeOf(read).returns.toEqualTypeOf<BindingEntry>();
  expectTypeOf(steer).returns.toEqualTypeOf<BindingEntry>();
});

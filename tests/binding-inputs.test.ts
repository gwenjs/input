/**
 * Ticket #98, the table "What one input is": which inputs each source reads. Two bindings share an
 * input when they have one name in common. What the package exports makes each source, but the saved ones.
 */
import { describe, expect, it } from "vitest";
import * as constants from "../src/constants/index.js";
import {
  bind,
  Composite,
  Composite2D,
  MotionGesture,
  MouseButton,
  MouseDelta,
  MouseWheel,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
  type BindingSource,
} from "../src/contexts/index.js";
import type { InteractionDescriptor } from "../src/contexts/binding.js";
import { conditionInputs, inputsOf, isConditional } from "../src/contexts/inputs.js";
import { AllOf, ChordedWith, Hold, Press, Tap } from "../src/interactions/index.js";
import { defineAction } from "../src/index.js";

const { GamepadButtons, GamepadStick, GyroAxis, Keys } = constants;
const save = defineAction("Save", { type: "button" });
const turn = defineAction("Turn", { type: "axis1d" });

/** `true` when a context that binds `a` would take something from `b`. */
const share = (a: BindingSource, b: BindingSource): boolean =>
  inputsOf(a).some((input) => inputsOf(b).includes(input));

describe("the inputs of a source (#98)", () => {
  it("a key, a mouse button and a gamepad button are themselves", () => {
    expect(inputsOf(Keys.W)).toEqual(["KeyW"]);
    expect(inputsOf(MouseButton.Right)).toEqual(["mouse:button:2"]);
    // 0 is a button too.
    expect(inputsOf(GamepadButtons.South)).toEqual(["gamepad:button:0"]);
    const buttons = Object.values(GamepadButtons).flatMap(inputsOf);
    expect(new Set(buttons).size).toBe(new Set(Object.values(GamepadButtons)).size);
  });

  it("a composite is each of its keys", () => {
    const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
    expect(inputsOf(wasd)).toEqual(["KeyW", "KeyS", "KeyA", "KeyD"]);
    expect(inputsOf(Composite({ negative: Keys.A, positive: Keys.D }))).toEqual(["KeyA", "KeyD"]);
  });

  it("a stick is its two axes, and one axis leaves the other", () => {
    expect(share(GamepadStick.Left, GamepadStick.LeftX)).toBe(true);
    expect(share(GamepadStick.Left, GamepadStick.LeftY)).toBe(true);
    expect(share(GamepadStick.Right, GamepadStick.RightX)).toBe(true);
    expect(share(GamepadStick.Right, GamepadStick.RightY)).toBe(true);
    expect(inputsOf(GamepadStick.Left)).toHaveLength(2);
    expect(share(GamepadStick.LeftX, GamepadStick.LeftY)).toBe(false);
    expect(share(GamepadStick.Left, GamepadStick.Right)).toBe(false);
  });

  it("a joystick on the screen is its two axes, and its id", () => {
    const x = VirtualJoystick("move", { axis: "x" });
    const y = VirtualJoystick("move", { axis: "y" });
    expect(share(VirtualJoystick("move"), x)).toBe(true);
    expect(share(VirtualJoystick("move"), y)).toBe(true);
    expect(inputsOf(VirtualJoystick("move"))).toHaveLength(2);
    expect(share(x, y)).toBe(false);
    expect(share(VirtualJoystick("move"), VirtualJoystick("aim"))).toBe(false);
  });

  it("a gyroscope axis, the mouse, the wheel and a button on the screen are themselves", () => {
    const gyro = Object.values(GyroAxis);
    expect(gyro.map((axis) => inputsOf(axis))).toEqual(gyro.map((axis) => [axis]));
    // A saved binding can have the object form.
    expect(inputsOf({ _type: "gyro:roll" })).toEqual(inputsOf(GyroAxis.Roll));
    expect(inputsOf(MouseDelta())).toEqual(["mouse:delta"]);
    expect(inputsOf(MouseWheel())).toEqual(["mouse:wheel"]);
    expect(share(VirtualButton("fire"), VirtualButton("fire"))).toBe(true);
    expect(share(VirtualButton("fire"), VirtualButton("jump"))).toBe(false);
    expect(share(VirtualButton("move"), VirtualJoystick("move"))).toBe(false);
  });

  it("a tap is its number of fingers", () => {
    const one = TouchGesture.Tap();
    expect(share(one, TouchGesture.Tap({ fingers: 1, maxDuration: 1 }))).toBe(true);
    expect(share(one, { _type: "gesture:tap" })).toBe(true);
    expect(share(one, TouchGesture.Tap({ fingers: 2 }))).toBe(false);
  });

  it("a swipe is its direction and its number of fingers", () => {
    const up = TouchGesture.Swipe({ direction: "up" });
    expect(share(up, TouchGesture.Swipe({ direction: "up", minDistance: 200 }))).toBe(true);
    expect(share(up, TouchGesture.Swipe({ direction: "down" }))).toBe(false);
    expect(share(up, { _type: "gesture:swipe", direction: "up", fingers: 2 })).toBe(false);
  });

  it("a pinch, a rotation and a shake are themselves, a tilt is its axis and its angle", () => {
    expect(inputsOf(TouchGesture.Pinch())).toEqual(["gesture:pinch"]);
    expect(inputsOf(TouchGesture.Rotate())).toEqual(["gesture:rotate"]);
    expect(share(MotionGesture.Shake(), MotionGesture.Shake({ threshold: 30 }))).toBe(true);
    const roll = MotionGesture.Tilt({ axis: "roll", degrees: 30 });
    expect(share(roll, MotionGesture.Tilt({ axis: "roll", degrees: 30 }))).toBe(true);
    expect(share(roll, MotionGesture.Tilt({ axis: "roll", degrees: -30 }))).toBe(false);
    expect(share(roll, MotionGesture.Tilt({ axis: "pitch", degrees: 30 }))).toBe(false);
  });

  describe("of a saved binding, which can hold anything", () => {
    const saved = (json: string): BindingSource => JSON.parse(json);

    it("a composite of gamepad buttons is these buttons", () => {
      const pad = saved(
        '{ "_type": "composite2d", "up": 12, "down": 13, "left": 14, "right": 15 }',
      );
      expect(inputsOf(pad)).toEqual([12, 13, 14, 15].flatMap(inputsOf));
      expect(share(pad, GamepadButtons.DPadUp)).toBe(true);
    });

    it("a composite with a part missing is its other key", () => {
      expect(inputsOf(saved('{ "_type": "composite1d", "positive": "KeyW" }'))).toEqual(["KeyW"]);
    });

    it("a composite in a composite has no input: the devices do not read it", () => {
      const inner = '{ "_type": "composite1d", "negative": "KeyA", "positive": "KeyD" }';
      const outer = saved(`{ "_type": "composite1d", "negative": ${inner}, "positive": "KeyW" }`);
      expect(inputsOf(outer)).toEqual(["KeyW"]);
    });

    it("a gesture whose fingers are no number has one finger", () => {
      const tap = saved('{ "_type": "gesture:tap", "fingers": "2" }');
      expect(inputsOf(tap)).toEqual(inputsOf(TouchGesture.Tap()));
    });

    it("a swipe with no direction is the four of them", () => {
      const any = saved('{ "_type": "gesture:swipe" }');
      const ways = (["up", "down", "left", "right"] as const).map((direction) =>
        TouchGesture.Swipe({ direction }),
      );
      expect(inputsOf(any)).toEqual(ways.flatMap(inputsOf));
    });

    it("a tilt with no axis is a roll, and one with no angle is nothing", () => {
      const roll = MotionGesture.Tilt({ axis: "roll", degrees: 30 });
      expect(inputsOf(saved('{ "_type": "motion:tilt", "degrees": 30 }'))).toEqual(inputsOf(roll));
      expect(inputsOf(saved('{ "_type": "motion:tilt", "degrees": "30" }'))).toEqual([]);
    });

    it("an object that is no known source has no input", () => {
      const none = ["null", "{}", '{ "_type": 3 }', '{ "_type": "KeyW" }'].map(saved);
      expect(none.map(inputsOf)).toEqual([[], [], [], []]);
    });
  });
});

describe("the conditions of a binding (#98)", () => {
  it("AllOf is a condition, and reads its keys and its buttons", () => {
    const entry = bind(save, Keys.S, {
      interactions: [AllOf(Keys.ControlLeft, MouseButton.Left), Press()],
    });
    expect(isConditional(entry)).toBe(true);
    expect(conditionInputs(entry)).toEqual(["ControlLeft", "mouse:button:0"]);
    // A binding written by hand can hold the number of a gamepad button.
    const shoulder: InteractionDescriptor = { _type: "allof", keys: [GamepadButtons.LeftBump] };
    const byHand = bind(save, Keys.S, { interactions: [shoulder] });
    expect(conditionInputs(byHand)).toEqual(inputsOf(GamepadButtons.LeftBump));
  });

  it("ChordedWith is a condition, and reads an action, not a key", () => {
    const entry = bind(save, Keys.S, { interactions: [ChordedWith(save, "isPressed")] });
    expect(isConditional(entry)).toBe(true);
    expect(conditionInputs(entry)).toEqual([]);
  });

  it("Hold and Tap are no conditions", () => {
    const interactions = [Hold({ holdTime: 1 }), Tap()];
    const held = bind(save, Keys.S, { interactions });
    const both = bind(save, Keys.S, { interactions: [...interactions, AllOf(Keys.A)] });
    expect([held, both].map(isConditional)).toEqual([false, true]);
  });

  it("an axis action has no condition: it does not read its interactions", () => {
    const interactions = [AllOf(Keys.ControlLeft), ChordedWith(save, "isPressed")];
    const axis = bind(turn, GamepadStick.LeftX, { interactions });
    const button = bind(save, Keys.S, { interactions });
    expect([axis, button].map(isConditional)).toEqual([false, true]);
    expect([axis, button].map(conditionInputs)).toEqual([[], ["ControlLeft"]]);
  });
});

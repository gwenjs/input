/** Ticket #58: the device each source reads. Every source the package exports is in the table. */
import { describe, expect, it } from "vitest";
import * as constants from "../src/constants/index.js";
import * as sources from "../src/contexts/index.js";
import { deviceOf, type BindingSource } from "../src/contexts/binding.js";

const { MotionGesture, TouchGesture } = sources;
const wasd = { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" };

/** Every export that gives sources: the sources, and the device they read. */
const table: Record<string, readonly [string | undefined, readonly BindingSource[]]> = {
  Keys: [undefined, Object.values(constants.Keys)],
  GamepadButtons: ["gamepad", Object.values(constants.GamepadButtons)],
  GamepadStick: ["gamepad", Object.values(constants.GamepadStick)],
  GyroAxis: ["gyro", Object.values(constants.GyroAxis)],
  Composite: [undefined, [sources.Composite({ negative: "KeyA", positive: "KeyD" })]],
  Composite2D: [undefined, [sources.Composite2D(wasd)]],
  MouseDelta: [undefined, [sources.MouseDelta()]],
  MouseWheel: [undefined, [sources.MouseWheel()]],
  // Its values are numbers, and a number is a gamepad button when an action is evaluated.
  MouseButton: ["gamepad", Object.values(sources.MouseButton)],
  TouchGesture: [
    "touch",
    [
      TouchGesture.Tap(),
      TouchGesture.Swipe({ direction: "up" }),
      TouchGesture.Pinch(),
      TouchGesture.Rotate(),
    ],
  ],
  // No device gives these two yet: an action bound to them stays idle in every build.
  MotionGesture: [
    undefined,
    [MotionGesture.Shake(), MotionGesture.Tilt({ axis: "roll", degrees: 30 })],
  ],
  VirtualJoystick: [
    "virtual",
    [sources.VirtualJoystick("a"), sources.VirtualJoystick("a", { axis: "x" })],
  ],
  VirtualButton: ["virtual", [sources.VirtualButton("a")]],
};

describe("deviceOf (#58)", () => {
  it("knows the device of every source the package exports", () => {
    const seen = Object.entries(table).map(([name, [, list]]) => [
      name,
      [...new Set(list.map((source) => deviceOf(source)))],
    ]);
    expect(seen).toEqual(Object.entries(table).map(([name, [device]]) => [name, [device]]));
  });

  it("no exported source is missing from the table", () => {
    const makers = ["bind", "defineInputContext"];
    const exported = [...Object.keys(sources), ...Object.keys(constants)];
    expect(exported.filter((name) => !makers.includes(name)).sort()).toEqual(
      Object.keys(table).sort(),
    );
    expect(table["TouchGesture"]?.[1].length).toBe(Object.keys(TouchGesture).length);
    expect(table["MotionGesture"]?.[1].length).toBe(Object.keys(MotionGesture).length);
  });
});

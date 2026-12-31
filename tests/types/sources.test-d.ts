// What a source can hold (#86). Any object with a `_type` was accepted: the action read 0 for ever.
import { test } from "vitest";
import type { BindingSource } from "../../src/contexts/binding.js";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputSchema,
  MotionGesture,
  TouchGesture,
  VirtualJoystick,
} from "../../src/index.js";

const source = (value: BindingSource) => value;
const Zoom = defineAction("Zoom", { type: "axis1d" });
const Fire = defineAction("Fire", { type: "button" });
const Move = defineAction("Move", { type: "axis2d" });

test("each source takes its own values", () => {
  source({ _type: "composite2d", up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" });
  source({ _type: "composite1d", negative: "KeyA", positive: "KeyD" });
  source({ _type: "mouse:delta" });
  source({ _type: "mouse:wheel" });
  source({ _type: "gesture:tap" });
  source({ _type: "gesture:tap", fingers: 2, maxDuration: 0.3 });
  source({ _type: "gesture:swipe", direction: "left", fingers: 2, minDistance: 50 });
  source({ _type: "gesture:pinch" });
  source({ _type: "gesture:rotate" });
  source({ _type: "motion:shake", threshold: 15 });
  source({ _type: "motion:tilt", axis: "roll", degrees: -30 });
  source({ _type: "gyro:roll" });
  source({ _type: "gyro:pitch" });
  source({ _type: "gyro:yaw" });
  source({ _type: "gyro:rotation-rate" });
  source({ _type: "virtual:joystick", id: "move", axis: "x" });
  source({ _type: "virtual:button", id: "fire" });
});

test("a source of no kind is refused", () => {
  // @ts-expect-error there is no such gesture.
  source({ _type: "gesture:tapp" });
  // @ts-expect-error there is no such axis: it is `rotation-rate`.
  source({ _type: "gyro:rotationRate" });
  // @ts-expect-error there is no such source.
  source({ _type: "custom:thing" });
  // @ts-expect-error `bind()` refuses it too.
  bind(Fire, { _type: "gesture:tapp" });
  defineInputSchema("a", {
    priority: 0,
    // @ts-expect-error and `defineInputSchema()`.
    actions: { Fire: { type: "button", bindings: [{ _type: "gesture:tapp" }] } },
  });
  // @ts-expect-error `bind()` refuses it too, for an axis.
  bind(Zoom, { _type: "gyro:rol" });
});

test("`bind()` refuses a wrong value, and a value that is missing", () => {
  // @ts-expect-error `fingers` is a number.
  bind(Fire, { _type: "gesture:tap", fingers: "2" });
  // @ts-expect-error the direction is required.
  bind(Fire, { _type: "gesture:swipe" });
  // @ts-expect-error the threshold is required.
  bind(Fire, { _type: "motion:shake" });
  // @ts-expect-error `degrees` is required.
  bind(Fire, { _type: "motion:tilt", axis: "roll", angle: 30 });
});

test("the speed of the rotation has two axes, as an object too", () => {
  bind(Move, { _type: "gyro:rotation-rate" });
  bind(Zoom, { _type: "gyro:roll" });
  // @ts-expect-error it has two axes, and the action has one.
  bind(Zoom, { _type: "gyro:rotation-rate" });
  // @ts-expect-error it has one axis, and the action has two.
  bind(Move, { _type: "gyro:roll" });
});

// #103 The guide says: make a source with its function, it sees a mistake in a name.
test("a function that makes a source refuses a wrong name", () => {
  TouchGesture.Tap({ fingers: 2 });
  // @ts-expect-error `finger` is not `fingers`.
  TouchGesture.Tap({ finger: 2 });
  // @ts-expect-error `distance` is not `minDistance`.
  TouchGesture.Swipe({ direction: "left", distance: 50 });
  // @ts-expect-error `force` is not `threshold`.
  MotionGesture.Shake({ force: 15 });
  // @ts-expect-error `angle` is not `degrees`.
  MotionGesture.Tilt({ axis: "roll", angle: 30 });
  // @ts-expect-error `plus` is not `positive`.
  Composite({ negative: "KeyA", plus: "KeyD" });
  // @ts-expect-error `forward` is not `up`.
  Composite2D({ forward: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" });
  // @ts-expect-error `axes` is not `axis`.
  VirtualJoystick("move", { axes: "x" });
  // The limit that the guide gives: `bind()` takes the same mistake in an object.
  bind(Fire, { _type: "gesture:tap", finger: 2 });
});

// `bind()` keeps the type of what it gets, so it takes a name that no source has: `finger`.
test("in a value typed `BindingSource`, a wrong name is refused too", () => {
  // @ts-expect-error `finger` is not `fingers`.
  source({ _type: "gesture:tap", finger: 2 });
  // @ts-expect-error `fingers` is a number.
  source({ _type: "gesture:tap", fingers: "2" });
  // @ts-expect-error the direction is required.
  source({ _type: "gesture:swipe" });
  // @ts-expect-error there is no such direction.
  source({ _type: "gesture:swipe", direction: "forward" });
  // @ts-expect-error a pinch has no value.
  source({ _type: "gesture:pinch", fingers: 2 });
  // @ts-expect-error the threshold is required.
  source({ _type: "motion:shake" });
  // @ts-expect-error `angle` is not `degrees`.
  source({ _type: "motion:tilt", axis: "roll", angle: 30 });
  // @ts-expect-error a phone does not tilt on `yaw`.
  source({ _type: "motion:tilt", axis: "yaw", degrees: 30 });
  // @ts-expect-error `plus` is not `positive`.
  source({ _type: "composite1d", negative: "KeyA", plus: "KeyD" });
});

// What a processor and an interaction can hold (#86). A wrong name was accepted: the action read NaN,
// or never triggered.
import { test } from "vitest";
import type { InteractionDescriptor, ProcessorDescriptor } from "../../src/contexts/binding.js";
import { DoubleTap, Hold, Repeat, Tap } from "../../src/interactions/index.js";
import { DeadZone, Scale } from "../../src/processors/index.js";

const processor = (value: ProcessorDescriptor) => value;
const interaction = (value: InteractionDescriptor) => value;

test("each processor takes its own values", () => {
  processor({ _type: "deadzone", threshold: 0.1 });
  processor({ _type: "scale", factor: 2 });
  processor({ _type: "smooth", factor: 0.1 });
  processor({ _type: "clamp", min: 0, max: 1 });
  processor({ _type: "invert" });
  processor({ _type: "invertx" });
  processor({ _type: "inverty" });
  processor({ _type: "normalize" });
  processor({ _type: "swizzlexy" });
});

test("each processor refuses a name it does not have", () => {
  // @ts-expect-error `thresholdx` is not `threshold`.
  processor({ _type: "deadzone", thresholdx: 0.1 });
  // @ts-expect-error `factorx` is not `factor`.
  processor({ _type: "scale", factorx: 2 });
  // @ts-expect-error `factorx` is not `factor`.
  processor({ _type: "smooth", factorx: 0.1 });
  // @ts-expect-error `minx` is not `min`.
  processor({ _type: "clamp", minx: 0, max: 1 });
  // @ts-expect-error `maxx` is not `max`.
  processor({ _type: "clamp", min: 0, maxx: 1 });
  // @ts-expect-error it has no value.
  processor({ _type: "invert", factor: 1 });
  // @ts-expect-error it has no value.
  processor({ _type: "invertx", factor: 1 });
  // @ts-expect-error it has no value.
  processor({ _type: "inverty", factor: 1 });
  // @ts-expect-error it has no value.
  processor({ _type: "normalize", factor: 1 });
  // @ts-expect-error it has no value.
  processor({ _type: "swizzlexy", factor: 1 });
  // @ts-expect-error there is no such processor.
  processor({ _type: "mine" });
});

test("each processor refuses a value of the wrong type", () => {
  // @ts-expect-error `threshold` is not of this type.
  processor({ _type: "deadzone", threshold: "1" });
  // @ts-expect-error `factor` is not of this type.
  processor({ _type: "scale", factor: "1" });
  // @ts-expect-error `factor` is not of this type.
  processor({ _type: "smooth", factor: "1" });
  // @ts-expect-error `min` is not of this type.
  processor({ _type: "clamp", min: "1", max: 1 });
  // @ts-expect-error `max` is not of this type.
  processor({ _type: "clamp", min: 0, max: "1" });
});

test("each interaction takes its own values", () => {
  interaction({ _type: "tap", maxDuration: 0.2 });
  interaction({ _type: "hold", holdTime: 0.5 });
  interaction({ _type: "doubletap", maxGap: 0.3 });
  interaction({ _type: "repeat", interval: 0.1, delay: 0.4 });
  interaction({ _type: "allof", keys: ["KeyW", 0] });
  interaction({ _type: "chordedwith", actionId: "a", condition: "isPressed" });
  interaction({ _type: "press" });
  interaction({ _type: "release" });
  interaction({ _type: "toggle" });
});

test("each interaction refuses a name it does not have", () => {
  // @ts-expect-error `maxDurationx` is not `maxDuration`.
  interaction({ _type: "tap", maxDurationx: 0.2 });
  // @ts-expect-error `holdTimex` is not `holdTime`.
  interaction({ _type: "hold", holdTimex: 0.5 });
  // @ts-expect-error `maxGapx` is not `maxGap`.
  interaction({ _type: "doubletap", maxGapx: 0.3 });
  // @ts-expect-error `intervalx` is not `interval`.
  interaction({ _type: "repeat", intervalx: 0.1, delay: 0.4 });
  // @ts-expect-error `delayx` is not `delay`.
  interaction({ _type: "repeat", interval: 0.1, delayx: 0.4 });
  // @ts-expect-error `keysx` is not `keys`.
  interaction({ _type: "allof", keysx: ["KeyW", 0] });
  // @ts-expect-error `actionIdx` is not `actionId`.
  interaction({ _type: "chordedwith", actionIdx: "a", condition: "isPressed" });
  // @ts-expect-error `conditionx` is not `condition`.
  interaction({ _type: "chordedwith", actionId: "a", conditionx: "isPressed" });
  // @ts-expect-error it has no value.
  interaction({ _type: "press", factor: 1 });
  // @ts-expect-error it has no value.
  interaction({ _type: "release", factor: 1 });
  // @ts-expect-error it has no value.
  interaction({ _type: "toggle", factor: 1 });
  // @ts-expect-error there is no such interaction.
  interaction({ _type: "mine" });
});

test("each interaction refuses a value of the wrong type", () => {
  // @ts-expect-error `maxDuration` is not of this type.
  interaction({ _type: "tap", maxDuration: "1" });
  // @ts-expect-error `holdTime` is not of this type.
  interaction({ _type: "hold", holdTime: "1" });
  // @ts-expect-error `maxGap` is not of this type.
  interaction({ _type: "doubletap", maxGap: "1" });
  // @ts-expect-error `interval` is not of this type.
  interaction({ _type: "repeat", interval: "1", delay: 0.4 });
  // @ts-expect-error `delay` is not of this type.
  interaction({ _type: "repeat", interval: 0.1, delay: "1" });
  // @ts-expect-error `keys` is not of this type.
  interaction({ _type: "allof", keys: true });
  // @ts-expect-error `actionId` is not of this type.
  interaction({ _type: "chordedwith", actionId: true, condition: "isPressed" });
  // @ts-expect-error `condition` is not of this type.
  interaction({ _type: "chordedwith", actionId: "a", condition: true });
});

test("the factories refuse the same mistakes", () => {
  // @ts-expect-error `tapTime` is not `maxDuration`.
  Tap({ tapTime: 0.2 });
  // @ts-expect-error `maxInterval` is not `maxGap`.
  DoubleTap({ maxInterval: 0.3 });
  // @ts-expect-error `duration` is not `holdTime`.
  Hold({ duration: 0.5 });
  // @ts-expect-error the `interval` is required.
  Repeat({ delay: 0.4 });
  // @ts-expect-error a threshold is a number.
  DeadZone("0.1");
  // @ts-expect-error the factor is required.
  Scale();
});

/** Which inputs a binding reads (#98): two bindings share an input when they have one name here. */
import type { BindingEntry, BindingSource } from "./binding.js";

const both = (name: string): string[] => [`${name}:x`, `${name}:y`];
const DIRECTIONS = ["up", "down", "left", "right"];

// A saved binding can hold anything. It has the names of what the devices read for it.
const fingersOf = ({ fingers }: { readonly fingers?: number }): number =>
  typeof fingers === "number" ? fingers : 1;

/** A composite in a composite is never "down". Not read: from JavaScript, it can hold itself. */
export const isComposite = (source: BindingSource): boolean =>
  typeof source === "object" &&
  (source?._type === "composite1d" || source?._type === "composite2d");

/**
 * The parts of a composite, two by two, and none for another source. In a saved file, one can be a
 * number, a button on the screen, a tilt, or nothing.
 */
export function partsOf(source: BindingSource): BindingSource[] {
  if (typeof source !== "object") return [];
  if (source?._type === "composite1d") return [source.negative, source.positive];
  if (source?._type !== "composite2d") return [];
  return [source.left, source.right, source.up, source.down];
}

/** The inputs of one part. A composite in a composite is never read: it has none. */
export const partInputs = (part: BindingSource): string[] =>
  isComposite(part) ? [] : inputsOf(part);

/** The inputs of a source: the keys of a composite, the two axes of a stick, else itself. */
export function inputsOf(source: BindingSource): string[] {
  if (typeof source === "number") return [`gamepad:button:${source}`];
  if (typeof source === "string")
    return source === "gamepad:stick:left" || source === "gamepad:stick:right"
      ? both(source)
      : [source];
  switch (source?._type) {
    case "composite2d":
      return [source.up, source.down, source.left, source.right].flatMap(partInputs);
    case "composite1d":
      return [source.negative, source.positive].flatMap(partInputs);
    case "virtual:joystick": {
      const name = `${source._type}:${source.id}`;
      return source.axis === undefined ? both(name) : [`${name}:${source.axis}`];
    }
    case "virtual:button":
      return [`${source._type}:${source.id}`];
    case "gesture:tap":
      return [`${source._type}:${fingersOf(source)}`];
    case "gesture:swipe": {
      const name = `${source._type}:${fingersOf(source)}`;
      const ways = source.direction === undefined ? DIRECTIONS : [source.direction];
      return ways.map((way) => `${name}:${way}`);
    }
    case "motion:tilt":
      return typeof source.degrees === "number"
        ? [`${source._type}:${source.axis === "pitch" ? "pitch" : "roll"}:${source.degrees}`]
        : [];
    case "mouse:press-position":
    case "mouse:release-position":
      return [`${source._type}:${source.button}`];
    case "motion:shake":
    case "gesture:pinch":
    case "gesture:rotate":
    case "mouse:delta":
    case "mouse:wheel":
    case "gyro:roll":
    case "gyro:pitch":
    case "gyro:yaw":
    case "gyro:rotation-rate":
      return [source._type];
  }
  return [];
}

/** The keys and buttons that the `AllOf` of a button binding reads. */
export function conditionInputs({ action, interactions }: BindingEntry): string[] {
  if (action.type !== "button") return [];
  return (interactions ?? []).flatMap((interaction) =>
    interaction?._type === "allof" && Array.isArray(interaction.keys)
      ? interaction.keys.flatMap((key: string | number) => inputsOf(key))
      : [],
  );
}

/** `true` when the binding takes its input only while an `AllOf` or a `ChordedWith` is met. */
export const isConditional = ({ action, interactions }: BindingEntry): boolean =>
  action.type === "button" &&
  (interactions ?? []).some((i) => i?._type === "allof" || i?._type === "chordedwith");

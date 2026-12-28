import type { BindingEntry, BindingSource, CompositeSource, MouseDeltaSource } from "./binding.js";
import type { ActionType } from "../types.js";

/** The sources that give `{ x, y }`. An `axis1d` action needs one number. */
type TwoAxisSource =
  | "gamepad:stick:left"
  | "gamepad:stick:right"
  | "gyro:rotation-rate"
  | CompositeSource
  | MouseDeltaSource
  | { readonly _type: "virtual:joystick"; readonly axis?: undefined };

/**
 * The type `bind()` asks for a source: the source, or a sentence when it has two axes and the
 * action has one. A source typed wider (`string`, `BindingSource`) passes: a dev build checks it.
 */
export type SourceFor<T extends ActionType, Source> = [T] extends ["axis1d"]
  ? [Source] extends [TwoAxisSource]
    ? "This source has two axes and the action has one: bind one axis, such as GamepadStick.LeftX"
    : Source
  : Source;

const WHOLE = 'make it an "axis2d" action and read value.x or value.y';

/** The name of a two-axis source and what to bind in its place. `undefined` for the others. */
function twoAxes(source: BindingSource): { name: string; fix: string } | undefined {
  switch (typeof source === "object" ? source?._type : source) {
    case "gamepad:stick:left":
      return { name: "GamepadStick.Left", fix: "bind GamepadStick.LeftX or GamepadStick.LeftY" };
    case "gamepad:stick:right":
      return { name: "GamepadStick.Right", fix: "bind GamepadStick.RightX or GamepadStick.RightY" };
    case "gyro:rotation-rate":
      return { name: "GyroAxis.RotationRate", fix: WHOLE };
    case "mouse:delta":
      return { name: "MouseDelta()", fix: WHOLE };
    case "composite2d":
      return { name: "Composite2D", fix: "bind Composite({ negative, positive })" };
    case "virtual:joystick": {
      if (typeof source !== "object" || !("id" in source)) return undefined;
      if ("axis" in source && (source.axis === "x" || source.axis === "y")) return undefined;
      const id = JSON.stringify(source.id);
      return {
        name: `VirtualJoystick(${id})`,
        fix: `bind VirtualJoystick(${id}, { axis: "x" }) or { axis: "y" }`,
      };
    }
    default:
      return undefined;
  }
}

/** What is wrong with a binding: a two-axis source on an `axis1d` action, which would read 0. */
export function axisMistake({
  action,
  source,
}: BindingEntry): { expected: string; received: string } | undefined {
  const found = action.type === "axis1d" ? twoAxes(source) : undefined;
  return (
    found && {
      expected: `a one-axis source for the "axis1d" action ${JSON.stringify(action.name)}: ${found.fix}`,
      received: `${found.name}, which has two axes`,
    }
  );
}

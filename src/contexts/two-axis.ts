import type {
  BindingEntry,
  BindingSource,
  CompositeSource,
  MouseDeltaSource,
  MousePositionSource,
} from "./binding.js";
import type { ActionType } from "../types.js";
import { shown, typeName } from "./received.js";

// Set by `gwen()`. No define (the config load, tests, a plain bundler) means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

/** The whole of an on-screen joystick. */
interface JoystickSource {
  readonly _type: "virtual:joystick";
  readonly id: string;
  readonly axis?: undefined;
}
/** The sources that give `{ x, y }`: an `axis2d` action needs one, an `axis1d` action takes none. */
type TwoAxisSource =
  | "gamepad:stick:left"
  | "gamepad:stick:right"
  | "gyro:rotation-rate"
  | { readonly _type: "gyro:rotation-rate" }
  | CompositeSource
  | MouseDeltaSource
  | MousePositionSource
  | JoystickSource;

/** `never` when no value of the type `Source` has two axes. */
type MaybeTwoAxis<Source> = Extract<Source, TwoAxisSource> | Extract<TwoAxisSource, Source>;

/**
 * What `bind()` asks of a source beside its type: nothing, or an `error` that no source has when its
 * axes are not those of the action. A source typed wider (`string`, `BindingSource`) passes: a dev
 * build checks it. A table and not a condition: in a helper for `"button" | "axis1d"` it is known.
 */
export type SourceFor<T extends ActionType, Source> = {
  button: unknown;
  axis1d: [Source] extends [TwoAxisSource]
    ? {
        error: "This source has two axes and the action has one: bind one axis, such as GamepadStick.LeftX";
      }
    : unknown;
  axis2d: [MaybeTwoAxis<Source>] extends [never]
    ? {
        error: "The action has two axes and this source does not: bind GamepadStick.Left or Composite2D(...)";
      }
    : unknown;
}[T];

const TWO_AXES = [
  "gamepad:stick:left",
  "gamepad:stick:right",
  "gyro:rotation-rate",
  "mouse:delta",
  "mouse:press-position",
  "mouse:release-position",
  "composite2d",
];

/** The tag of an object source, else the source. `undefined`: no source, a snapshot can hold anything. */
function kindOf(source: BindingSource): string | number | undefined {
  if (typeof source === "string" || typeof source === "number") return source;
  const kind: unknown = typeof source === "object" ? source?._type : undefined;
  return typeof kind === "string" ? kind : undefined;
}

/** The `axis` of an on-screen joystick. `undefined`: the whole joystick. */
const axisOf = (source: BindingSource): unknown =>
  typeof source === "object" && source !== null && "axis" in source ? source.axis : undefined;

/**
 * What is wrong with a field of an object source: each one is a text, a number or a boolean. JSON can
 * fail on another value, and then no key is saved. A key of a composite can be a virtual button too,
 * from JavaScript.
 */
function brokenField(
  source: object,
  kind: string,
): { expected: string; received: string } | undefined {
  const button: unknown = "button" in source ? source.button : undefined;
  if (kind.endsWith("-position") && typeof button !== "number") {
    return { expected: `a number for "button" of "${kind}"`, received: typeName(button) };
  }
  const fields: [string, unknown][] = Object.entries(source);
  for (const [field, value] of fields) {
    if (value === null || ["string", "number", "boolean", "undefined"].includes(typeof value))
      continue;
    if (kind.startsWith("composite") && typeof value === "object" && "_type" in value) {
      const part = value._type;
      if (typeof part === "string" && !part.startsWith("composite") && !brokenField(value, part))
        continue;
    }
    const expected = `a text or a number for "${field}" of the source "${kind}"`;
    return { expected, received: typeName(value) };
  }
  return undefined;
}

/** What is wrong with a source that no frame can read. */
export function brokenSource(
  source: BindingSource,
): { expected: string; received: string } | undefined {
  const kind = kindOf(source);
  if (kind === undefined)
    return {
      expected: "a source, such as Keys.Space",
      received: typeName(source),
    };
  const axis = kind === "virtual:joystick" ? axisOf(source) : undefined;
  if (axis === undefined || axis === "x" || axis === "y")
    return typeof source === "object" ? brokenField(source, String(kind)) : undefined;
  return {
    expected: 'an axis "x" or "y" for VirtualJoystick()',
    received: typeof axis === "string" ? JSON.stringify(axis) : typeName(axis),
  };
}

/** `false` when the action would read 0 whatever the player does. */
function fits({ action, source }: BindingEntry): boolean {
  if (action.type === "button") return true;
  const kind = kindOf(source);
  if (kind === undefined) return false;
  const axis = kind === "virtual:joystick" ? axisOf(source) : undefined;
  if (axis !== undefined) return action.type === "axis1d" && (axis === "x" || axis === "y");
  const two = kind === "virtual:joystick" || TWO_AXES.some((name) => name === kind);
  return two === (action.type === "axis2d");
}

const KEYS = "bind Composite2D({ up, down, left, right })";
const WHOLE = 'make it an "axis2d" action and read value.x or value.y';
const LEFT = "bind GamepadStick.LeftX or GamepadStick.LeftY";
const RIGHT = "bind GamepadStick.RightX or GamepadStick.RightY";
const STICK = "bind GamepadStick.Left or GamepadStick.Right";

/** The name of a source, and what to bind in its place on an axis action it does not fit. */
function nameAndFix({ action, source }: BindingEntry): { name: string; fix: string } {
  const kind = kindOf(source);
  if (kind === undefined) {
    return { name: shown(source), fix: action.type === "axis1d" ? LEFT : STICK };
  }
  if (typeof kind === "number") return { name: `gamepad button ${kind}`, fix: STICK };
  if (kind === "virtual:joystick" && typeof source === "object") {
    const id = "id" in source ? shown(source.id) : "id";
    const axis = axisOf(source);
    const given = axis === undefined ? "" : `, { axis: ${shown(axis)} }`;
    const fix = action.type === "axis1d" ? `, { axis: "x" }) or { axis: "y" }` : ")";
    return { name: `VirtualJoystick(${id}${given})`, fix: `bind VirtualJoystick(${id}${fix}` };
  }
  switch (kind) {
    case "gamepad:stick:left":
      return { name: "GamepadStick.Left", fix: LEFT };
    case "gamepad:stick:right":
      return { name: "GamepadStick.Right", fix: RIGHT };
    case "gyro:rotation-rate":
      return { name: "GyroAxis.RotationRate", fix: WHOLE };
    case "mouse:delta":
      return { name: "MouseDelta()", fix: WHOLE };
    case "mouse:press-position":
      return { name: "MousePressPosition()", fix: WHOLE };
    case "mouse:release-position":
      return { name: "MouseReleasePosition()", fix: WHOLE };
    case "composite2d":
      return { name: "Composite2D", fix: "bind Composite({ negative, positive })" };
    case "composite1d":
      return { name: "Composite", fix: KEYS };
  }
  const axis = /^gamepad:stick:(left|right):([xy])$/.exec(kind);
  if (axis !== null) {
    const stick = axis[1] === "left" ? "GamepadStick.Left" : "GamepadStick.Right";
    return { name: `${stick}${axis[2]?.toUpperCase()}`, fix: `bind ${stick}` };
  }
  const name = JSON.stringify(kind);
  if (/^(motion:|virtual:button|gesture:(tap|swipe))/.test(name.slice(1)))
    return { name, fix: 'make it a "button" action' };
  const key = typeof source === "string" && !source.startsWith("gyro:");
  return { name, fix: key ? KEYS : 'make it an "axis1d" action' };
}

/** What is wrong with a binding whose source does not have the axes of its action: it would read 0. */
function axisMistake(binding: BindingEntry): { expected: string; received: string } | undefined {
  if (fits(binding)) return undefined;
  const { type, name } = binding.action;
  const source = nameAndFix(binding);
  const wanted = type === "axis1d" ? "one-axis source" : "two-axis source";
  let has = type === "axis1d" ? "has two axes" : "has no two axes";
  if (type === "axis1d" && axisOf(binding.source) !== undefined) has = 'has no axis "x" or "y"';
  if (kindOf(binding.source) === undefined) has = "is no source";
  return {
    expected: `a ${wanted} for the "${type}" action ${JSON.stringify(name)}: ${source.fix}`,
    received: `${source.name}, which ${has}`,
  };
}

/**
 * What is wrong with the source of a binding. In every build, a source that no frame can read: it
 * would stop the bindings after it. In a dev build, the wrong axes too.
 */
export function sourceMistake(
  binding: BindingEntry,
): { expected: string; received: string } | undefined {
  return (DEV ? axisMistake(binding) : undefined) ?? brokenSource(binding.source);
}

/** The same at run time (`rebind()`, `importBindings()`). A production build says the axes in short. */
export function sourceRefusal(binding: BindingEntry): string | undefined {
  const mistake = sourceMistake(binding);
  if (mistake) return `expected ${mistake.expected}, received ${mistake.received}`;
  return fits(binding) ? undefined : "the source does not have the axes of the action";
}

// The checks of a recording file and of its values. Not exported by the package.

/** Dev builds: what `InputRecording.fromJSON()` made. The check of the options does not read it again. */
export const readRecordings = /* @__PURE__ */ new WeakSet<object>();

/** `true` for a number that is neither `NaN` nor infinite. */
export function isFiniteNumber(value: unknown): value is number {
  return Number.isFinite(value);
}

/** `true` for an object whose `x` and `y` are finite numbers, small enough to have a magnitude. */
export function isAxis2D(value: unknown): value is { x: number; y: number } {
  return (
    isRecord(value) &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    isFiniteNumber(value.x * value.x + value.y * value.y)
  );
}

/** What is wrong with a value that is for no action, after its name: `.y must be a finite number`. */
export function valueMistake(value: unknown): string {
  if (isRecord(value))
    for (const axis of ["x", "y"])
      if (!isFiniteNumber(value[axis])) return `.${axis} must be a finite number`;
  return " must be boolean | number | {x,y}, with finite numbers";
}

export function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/** `true` for an object, a list too: its fields can be read, and each one is `unknown`. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

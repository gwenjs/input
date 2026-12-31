// What a recorded value can be. Not exported by the package.

/** `true` for a number that is neither `NaN` nor infinite. */
export function isFiniteNumber(value: unknown): value is number {
  return Number.isFinite(value);
}

/** `true` for an object whose `x` and `y` are finite numbers, small enough to have a magnitude. */
export function isAxis2D(value: unknown): value is { x: number; y: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    isFiniteNumber(value.x * value.x + value.y * value.y)
  );
}

/** What is wrong with a value that is for no action, after its name: `.y must be a finite number`. */
export function valueMistake(value: unknown): string {
  if (typeof value === "object" && value !== null)
    for (const axis of ["x", "y"])
      if (!isFiniteNumber(Reflect.get(value, axis))) return `.${axis} must be a finite number`;
  return " must be boolean | number | {x,y}, with finite numbers";
}

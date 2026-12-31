import type { BindingSource } from "../contexts/binding.js";

/**
 * The sources that say how much something moved, or its speed. All the others are a position: a key,
 * a stick, the angle of the device. A new source that is an amount gets its line here.
 */
const AMOUNTS: ReadonlySet<unknown> = new Set([
  "mouse:delta",
  "mouse:wheel",
  "gesture:pinch",
  "gesture:rotate",
  "gyro:rotation-rate",
]);

/** `true` when two sources like this one add up. A saved binding can hold anything. */
export const isAmount = (source: BindingSource): boolean =>
  AMOUNTS.has(typeof source === "object" ? source?._type : source);

type Point = Readonly<{ x: number; y: number }>;
/** What a source gives, before or after the processors. */
type Value = boolean | number | Point;

/**
 * The sources of one action, on one axis or on two. Of the positions, the strongest of each
 * direction counts: two keys for the right are not twice the speed. The amounts are added.
 */
export class AxisSum {
  // For `x` then for `y`: the positive side, the negative side, the amounts.
  private readonly _parts = new Float64Array(6);

  private _add(at: number, value: number, amount: boolean): void {
    const parts = this._parts;
    if (amount) parts[at + 2] += value;
    else if (value > parts[at]) parts[at] = value;
    else if (value < parts[at + 1]) parts[at + 1] = value;
  }

  /** Starts an action. The one before can have stopped in the middle, on a source that throws. */
  start(): void {
    this._parts.fill(0);
  }

  /** Adds a source of one axis, or a button. A point has no place on one axis. */
  addNumber(value: Value, amount: boolean): void {
    if (typeof value !== "object") this._add(0, Number(value), amount);
  }

  /** Adds a source of two axes. A number has no place on two. */
  addPoint(value: Value, amount: boolean): void {
    if (typeof value !== "object") return;
    this._add(0, value.x, amount);
    this._add(3, value.y, amount);
  }

  /** The value on one axis. */
  number(): number {
    const parts = this._parts;
    return parts[0] + parts[1] + parts[2];
  }

  /** Writes the value on two axes. */
  pointTo(out: { x: number; y: number }): void {
    const parts = this._parts;
    out.x = parts[0] + parts[1] + parts[2];
    out.y = parts[3] + parts[4] + parts[5];
  }
}

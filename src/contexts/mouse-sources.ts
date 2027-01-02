import type { MouseDeltaSource, MousePositionSource, MouseWheelSource } from "./binding.js";

/**
 * The mouse buttons, as binding sources. `useMouse()` takes them too, or the number of the DOM
 * (0 is the left button). In a binding, a plain number is a gamepad button.
 *
 * @example
 * ```typescript
 * bind(Attack, MouseButton.Left)
 * ```
 */
export const MouseButton = {
  Left: "mouse:button:0",
  Middle: "mouse:button:1",
  Right: "mouse:button:2",
  Back: "mouse:button:3",
  Forward: "mouse:button:4",
} as const;

const PREFIX = "mouse:button:";
/** A mouse button as a binding source. A mouse can have more than the five of `MouseButton`. */
export type MouseButtonSource = `${typeof PREFIX}${number}`;

/** The source of the button the DOM numbers `button`. */
export const mouseButtonSource = (button: number): MouseButtonSource => `${PREFIX}${button}`;

export const isMouseButton = (source: unknown): source is MouseButtonSource =>
  typeof source === "string" && source.startsWith(PREFIX);

/** The DOM number of a mouse button. */
export const mouseButtonIndex = (button: number | MouseButtonSource): number =>
  typeof button === "number" ? button : Number(button.slice(PREFIX.length));

/** `"Left"` for `MouseButton.Left`, `undefined` for a button with no name. */
export const mouseButtonName = (source: MouseButtonSource): string | undefined =>
  Object.entries(MouseButton).find(([, value]) => value === source)?.[0];

/**
 * Creates a mouse movement delta source → `axis2d`.
 *
 * Emits the mouse movement delta since the last frame, in pixels of the game.
 * Combine with `Scale()` to convert to a sensitivity-adjusted value.
 *
 * @example
 * ```typescript
 * bind(Camera, MouseDelta(), { processors: [Scale(0.003)] })
 * ```
 */
export function MouseDelta(): MouseDeltaSource {
  return { _type: "mouse:delta" };
}

/**
 * Creates a source that gives where a button was last pressed → `axis2d`, in pixels of the game.
 * A recording keeps it.
 *
 * @example
 * ```typescript
 * bind(Order, MouseButton.Right)
 * bind(OrderAt, MousePressPosition(MouseButton.Right))
 * ```
 */
export function MousePressPosition(button: MouseButtonSource): MousePositionSource {
  return { _type: "mouse:press-position", button: mouseButtonIndex(button) };
}

/** The same as `MousePressPosition()`, for where the button was last released. */
export function MouseReleasePosition(button: MouseButtonSource): MousePositionSource {
  return { _type: "mouse:release-position", button: mouseButtonIndex(button) };
}

/**
 * Creates a mouse wheel scroll source → `axis1d`.
 *
 * Emits the wheel delta this frame (positive = scroll up, negative = scroll down).
 *
 * @example
 * ```typescript
 * bind(Zoom, MouseWheel(), { processors: [Scale(0.1)] })
 * ```
 */
export function MouseWheel(): MouseWheelSource {
  return { _type: "mouse:wheel" };
}

import { injectInput } from "./inject-input.js";

/** Module flag of `inputTouch`, declared in `module.ts`: no define means on. */
declare const __GWEN_INPUT_TOUCH__: boolean | undefined;
const TOUCH = typeof __GWEN_INPUT_TOUCH__ !== "undefined" ? __GWEN_INPUT_TOUCH__ : true;

/**
 * Unified pointer state — abstracts mouse and touch into a single interface.
 * On desktop: `position` = mouse position, `isPressed` = left mouse button.
 * On touch: `position` = first touch point, `isPressed` = any touch active.
 *
 * Touch takes priority over mouse when any touch point is active.
 */
export interface PointerState {
  readonly position: Readonly<{ x: number; y: number }>;
  readonly isPressed: boolean;
  readonly isJustPressed: boolean;
  readonly isJustReleased: boolean;
  readonly type: "mouse" | "touch";
  readonly delta: Readonly<{ x: number; y: number }>;
}

/**
 * Returns the current unified pointer state (mouse or touch, whichever is active).
 *
 * When any touch point is detected, touch takes priority over mouse.
 * Falls back to mouse when no touch is active.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * const pointer = usePointer()
 * if (pointer.isJustPressed) {
 *   handleTap(pointer.position)
 * }
 * ```
 */
export function usePointer(): PointerState {
  const input = injectInput("usePointer");
  const mouse = input.mouse;
  // A build without touch reads the mouse only.
  const touch = TOUCH ? input.touch : undefined;

  if (touch?.isTouching()) {
    // Use the first active touch point as the pointer
    const firstPoint = touch.points.values().next().value;
    const position = firstPoint ? firstPoint.position : { x: 0, y: 0 };
    const delta = firstPoint ? firstPoint.deltaPosition : { x: 0, y: 0 };

    return {
      type: "touch",
      position,
      delta,
      isPressed: true,
      isJustPressed: firstPoint?.phase === "began",
      isJustReleased: false,
    };
  }

  return {
    type: "mouse",
    position: { x: mouse.position.x, y: mouse.position.y },
    delta: { x: mouse.delta.x, y: mouse.delta.y },
    isPressed: mouse.isButtonPressed(0),
    isJustPressed: mouse.isButtonJustPressed(0),
    isJustReleased: mouse.isButtonJustReleased(0),
  };
}

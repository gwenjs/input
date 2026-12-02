import { injectInput } from "./inject-input.js";
import type { MouseDevice } from "../devices/mouse.js";

/**
 * Returns the raw `MouseDevice` instance.
 * Use for escape-hatch access to raw mouse states.
 * Prefer `useAction()` for game logic, or `usePointer()` for unified pointer input.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * const mouse = useMouse()
 * console.log(mouse.position.x, mouse.position.y)
 * ```
 */
export function useMouse(): MouseDevice {
  const input = injectInput("useMouse");
  return input.mouse;
}

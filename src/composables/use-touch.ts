import { injectInput } from "./inject-input.js";
import type { TouchDevice } from "../devices/touch.js";

/**
 * Returns the `TouchDevice` for reading touch points and virtual control state.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * const touch = useTouch()
 * ```
 */
export function useTouch(): TouchDevice {
  const input = injectInput("useTouch");
  return input.touch;
}

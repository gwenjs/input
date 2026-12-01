import { injectInput } from "./inject-input.js";
import type { GyroDevice } from "../devices/gyro.js";

/**
 * Returns the `GyroDevice` for reading orientation and rotation rate.
 * Check `gyro.isAvailable` before using orientation values — it becomes `true`
 * only after the first `deviceorientation` event fires.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * const gyro = useGyroscope()
 * if (gyro.isAvailable) {
 *   console.log(gyro.orientation.roll)
 * }
 * ```
 */
export function useGyroscope(): GyroDevice {
  const input = injectInput("useGyroscope");
  return input.gyro;
}

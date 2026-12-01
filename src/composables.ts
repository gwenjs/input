import { injectInput } from "./composables/inject-input.js";
import type { InputService } from "./players/input-service.js";
import type { PlayerInput } from "./players/player-input.js";
import type { InputRecorder } from "./recording/recorder.js";
import type { InputPlayback } from "./recording/playback.js";
import "./augment.js";

/**
 * Returns the Input service registered by InputPlugin.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 */
export function useInput(): InputService {
  return injectInput("useInput");
}

/**
 * Returns the PlayerInput for the given player slot.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @param index - Player slot index (0-based).
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 * @throws {RangeError} If index is out of bounds.
 *
 * @example
 * ```typescript
 * const p2 = usePlayer(1)
 * const jumpState = p2.action(Jump)
 * ```
 */
export function usePlayer(index = 0): PlayerInput {
  return injectInput("usePlayer").player(index);
}

/**
 * Returns the `InputRecorder` for the active `InputPlugin`.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 */
export function useInputRecorder(): InputRecorder {
  return injectInput("useInputRecorder").recorder;
}

/**
 * Returns the `InputPlayback` for the active `InputPlugin`.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 */
export function useInputPlayback(): InputPlayback {
  return injectInput("useInputPlayback").playback;
}

import { injectInput } from "./inject-input.js";
import type { KeyboardDevice } from "../devices/keyboard.js";

/**
 * Returns the raw `KeyboardDevice` instance.
 * Use for escape-hatch access to raw key states.
 * Prefer `useAction()` for game logic.
 *
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * const kb = useKeyboard()
 * if (kb.isJustPressed('Space')) { ... }
 * ```
 */
export function useKeyboard(): KeyboardDevice {
  const input = injectInput("useKeyboard");
  return input.keyboard;
}

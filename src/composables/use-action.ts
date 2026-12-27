import { injectInput } from "./inject-input.js";
import type { ActionRef, ActionType, ActionState } from "../types.js";

/**
 * Returns the current per-frame state of an action for a given player.
 *
 * @param ref - The action reference (from `defineAction` or `defineInputSchema`).
 * @param playerIndex - Player slot (0-based). Default: 0.
 * @returns The typed `ActionState` for this action.
 * The state is a copy of the current frame: call it inside `onUpdate()`, a state kept from an
 * earlier call never changes.
 * Must be called inside an active engine context (inside `defineSystem()`,
 * `engine.run()`, or a plugin lifecycle hook).
 *
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 *
 * @example
 * ```typescript
 * onUpdate(() => {
 *   const jump = useAction(Jump)               // ButtonActionState for player 0
 *   const move = useAction(Move, 1)            // Axis2DActionState for player 1
 * })
 * ```
 */
export function useAction<T extends ActionType>(
  ref: ActionRef<T>,
  playerIndex = 0,
): ActionState<T> {
  const input = injectInput("useAction");
  return input.player(playerIndex).action(ref);
}

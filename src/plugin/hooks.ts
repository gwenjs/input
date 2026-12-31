import { defineHooks } from "#gwen/core";

/**
 * The runtime hooks `@gwenjs/input` emits, all in the `input` namespace.
 * `augment.ts` merges them into `GwenRuntimeHooks`, so `engine.hooks.hook` and `useHook` type them.
 *
 * @example
 * ```typescript
 * engine.hooks.hook('input:contextActivated', (name, priority) => {
 *   console.log(`Context "${name}" activated at priority ${priority}`)
 * })
 * ```
 */
export const InputHooks = defineHooks({
  /**
   * Fired when a player activates an input context.
   * @param name - Context name.
   * @param priority - Context priority level.
   */
  "input:contextActivated": (_name: string, _priority: number): void => undefined,
  /**
   * Fired when a player deactivates an input context.
   * @param name - Context name.
   */
  "input:contextDeactivated": (_name: string): void => undefined,
  /**
   * Fired when a gamepad connects or disconnects.
   * @param type - Always 'gamepad' today.
   * @param event - 'connected' or 'disconnected'.
   * @param index - Slot of the gamepad.
   * @param player - Index of the player that has the gamepad, or `undefined` when no player has it.
   */
  "input:deviceChanged": (
    _type: "gamepad" | "touch" | "gyro",
    _event: "connected" | "disconnected",
    _index: number,
    _player: number | undefined,
  ): void => undefined,
  /**
   * Fired when a player's binding for an action changes (via rebind/reset).
   * @param playerId - Player slot index.
   * @param action - Action name (ActionRef.name).
   * @param index - The number given to `rebind()`. `getRemappableActions()` says its context.
   */
  "input:bindingChanged": (_playerId: number, _action: string, _index: number): void => undefined,
  /**
   * Fired when the recording/playback state changes.
   * @param state - New recording state.
   */
  "input:recordingState": (_state: "started" | "stopped" | "playing" | "paused"): void => undefined,
});

/**
 * Creates one instance per player by calling `factory(playerIndex)` for each
 * index in `[0, count)`.
 *
 * Useful for registering a parameterised system once per local player without
 * duplicating logic.
 *
 * @param count   - Number of players. Must match `InputPlugin({ players: N })`.
 * @param factory - A function that takes a zero-based player index and returns `T`.
 * @returns An array of `T` values, one per player index.
 *
 * @example
 * ```typescript
 * // src/scenes/level.ts
 * import { defineScene, useSystem } from '@gwenjs/core/scene'
 * import { forPlayers } from '@gwenjs/input'
 * import { MovementSystem } from '../systems'
 *
 * // One movement system for each of 2 players
 * export const Level = defineScene('Level', () => {
 *   for (const system of forPlayers(2, MovementSystem)) useSystem(system)
 * })
 * ```
 */
export function forPlayers<T>(count: number, factory: (playerIndex: number) => T): T[] {
  return Array.from({ length: count }, (_, i) => factory(i));
}

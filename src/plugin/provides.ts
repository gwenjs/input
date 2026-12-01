import type { InputPluginConfig } from "./config.js";

/** The service keys the input plugin provides. */
export type InputServiceKey = "input" | "player:0" | "player:1" | "player:2" | "player:3";

const PLAYER_KEYS = ["player:0", "player:1", "player:2", "player:3"] as const;

/**
 * The keys one `InputPlugin(options)` provides: `input` and one `player:<i>` per player.
 * An invalid `players` count gives no player key; `setup` rejects it with its own message.
 */
export function inputProvides(options: Readonly<InputPluginConfig>): readonly InputServiceKey[] {
  const players = options.players ?? 1;
  const count = Number.isInteger(players) && players >= 1 && players <= 4 ? players : 0;
  return ["input", ...PLAYER_KEYS.slice(0, count)];
}

import type { GwenConfigIssue } from "@gwenjs/schema";
import type { InputPluginConfig } from "./config.js";

/** The service keys the input plugin provides. */
export type InputServiceKey = "input" | "player:0" | "player:1" | "player:2" | "player:3";

const PLAYER_KEYS = ["player:0", "player:1", "player:2", "player:3"] as const;

function isPlayerCount(players: number): boolean {
  return Number.isInteger(players) && players >= 1 && players <= PLAYER_KEYS.length;
}

/**
 * The keys one `InputPlugin(options)` provides: `input` and one `player:<i>` per player.
 * An invalid `players` count gives no player key; `validateInputOptions` reports it.
 * It never throws: it runs when the factory is called, before the options are validated.
 */
export function inputProvides(options: Readonly<InputPluginConfig>): readonly InputServiceKey[] {
  const players = options.players ?? 1;
  const count = isPlayerCount(players) ? players : 0;
  return ["input", ...PLAYER_KEYS.slice(0, count)];
}

/** The issues `engine.use()` rejects with `CORE:PLUGIN_OPTIONS_INVALID`, before `setup` runs. */
export function validateInputOptions(
  options: Readonly<InputPluginConfig>,
): readonly GwenConfigIssue[] {
  const issues: GwenConfigIssue[] = [];
  const players = options.players ?? 1;
  if (!isPlayerCount(players)) {
    issues.push({
      path: "players",
      expected: "an integer from 1 to 4",
      received: String(players),
      owner: "@gwenjs/input",
    });
  }
  const clock: unknown = options.clock;
  if (clock !== undefined && clock !== "real" && clock !== "simulation") {
    issues.push({
      path: "clock",
      expected: '"real" or "simulation"',
      received: String(clock),
      owner: "@gwenjs/input",
    });
  }
  issues.push(...unknownContexts(options));
  return issues;
}

/** One issue per name of `defaultActiveContexts` that no context of `contexts` has. */
function unknownContexts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const names = (options.contexts ?? []).map((context) => JSON.stringify(context.name));
  const expected = `a context name of contexts: ${names.length > 0 ? names.join(", ") : "none declared"}`;
  return (options.defaultActiveContexts ?? []).flatMap((name, index) =>
    names.includes(JSON.stringify(name))
      ? []
      : [
          {
            path: `defaultActiveContexts.${index}`,
            expected,
            received: JSON.stringify(name),
            owner: "@gwenjs/input",
          },
        ],
  );
}

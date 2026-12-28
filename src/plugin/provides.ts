import type { GwenConfigIssue } from "@gwenjs/schema";
import type { InputContextDef } from "../contexts/define-input-context.js";
import { axisMistake } from "../contexts/two-axis.js";
import type { InputPluginConfig } from "./config.js";

// Set by `gwen()`. No define (the config load, tests, a plain bundler) means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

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
  issues.push(...misnamedContexts(options), ...unknownContexts(options));
  if (DEV) issues.push(...twoAxisBindings(options));
  return issues;
}

/** One issue per two-axis source bound to an `axis1d` action: it would read 0, in silence. */
function twoAxisBindings(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return contextEntries(options).flatMap(([key, context]) =>
    (isContext(context) ? context.bindings : []).flatMap((binding, index) => {
      const mistake = axisMistake(binding);
      const path = `contexts.${key}.bindings.${index}`;
      return mistake ? [{ path, ...mistake, owner: "@gwenjs/input" }] : [];
    }),
  );
}

/** The issues of `input({ ... })` in `gwen.config.ts`. A list of contexts is refused there. */
export function validateModuleOptions(
  options: Readonly<InputPluginConfig>,
): readonly GwenConfigIssue[] {
  if (!Array.isArray(options.contexts)) return validateInputOptions(options);
  return [
    {
      path: "contexts",
      expected: "a record by name, such as contexts: { menu: MenuContext }",
      received: "a list",
      owner: "@gwenjs/input",
    },
  ];
}

function isContext(value: unknown): value is InputContextDef {
  if (typeof value !== "object" || value === null) return false;
  return (
    "name" in value &&
    typeof value.name === "string" &&
    "bindings" in value &&
    Array.isArray(value.bindings)
  );
}

/** The entries of `contexts` with their key in the record, or their index in the list. */
function contextEntries({ contexts }: Readonly<InputPluginConfig>): [string, unknown][] {
  return Object.entries<unknown>(contexts ?? {});
}

/**
 * One issue per entry that is no context, whose key is not its name, or whose name another entry
 * holds. The entry under its own name holds it, whatever the order; in a list, the first one does.
 */
function misnamedContexts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const isList = Array.isArray(options.contexts);
  const holders = new Map<string, string>();
  for (const [key, context] of contextEntries(options)) {
    if (!isContext(context) || holders.has(context.name)) continue;
    if (isList || key === context.name) holders.set(context.name, key);
  }
  return contextEntries(options).flatMap(([key, context]) => {
    const issue = { path: `contexts.${key}`, owner: "@gwenjs/input" };
    if (!isContext(context)) {
      const expected = "a context, from defineInputContext() or defineInputSchema()";
      return [{ ...issue, expected, received: context === null ? "null" : typeof context }];
    }
    const name = JSON.stringify(context.name);
    const holder = holders.get(context.name);
    if (holder === key) return [];
    const expected =
      holder === undefined
        ? `a context named ${JSON.stringify(key)}, its key`
        : `one context named ${name}, contexts.${holder} has this name`;
    return [{ ...issue, expected, received: name }];
  });
}

/** One issue per name of `defaultActiveContexts` that no context of `contexts` has. */
function unknownContexts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const names = contextEntries(options).flatMap(([, context]) =>
    isContext(context) ? [JSON.stringify(context.name)] : [],
  );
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

import type { GwenConfigIssue } from "@gwenjs/schema";
import type { BindingEntry } from "../contexts/binding.js";
import type { InputContextDef } from "../contexts/define-input-context.js";
import { keyMistakes } from "../contexts/key-code.js";
import { axisMistake } from "../contexts/two-axis.js";
import type { InputPluginConfig } from "./config.js";

// Set by `gwen()`. No define (the config load, tests, a plain bundler) means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

/** The service keys the input plugin provides. */
export type InputServiceKey = "input" | "player:0" | "player:1" | "player:2" | "player:3";

export const PLAYER_KEYS = ["player:0", "player:1", "player:2", "player:3"] as const;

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
  issues.push(...brokenBindings(options), ...mixedActions(options));
  if (DEV) issues.push(...deadSources(options));
  return issues;
}

/** One issue per source that reads 0 in silence: the wrong axes, or the name of a key. */
function deadSources(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return bindingEntries(options).flatMap(({ path, binding }) => {
    if (!isBinding(binding)) return [];
    const axes = axisMistake(binding);
    return (axes ? [axes] : keyMistakes(binding)).map((mistake) => ({
      path,
      ...mistake,
      owner: "@gwenjs/input",
    }));
  });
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

/** The entries of `contexts` with their key. */
function contextEntries({ contexts }: Readonly<InputPluginConfig>): [string, unknown][] {
  return Object.entries<unknown>(contexts ?? {});
}

/** The bindings of every context, with their place. JavaScript and JSON can put anything there. */
function bindingEntries(
  options: Readonly<InputPluginConfig>,
): { key: string; path: string; binding: unknown }[] {
  return contextEntries(options).flatMap(([key, context]) =>
    // `Array.from` gives a hole of the list too, and `map` skips it.
    Array.from(isContext(context) ? context.bindings : [], (binding: unknown, index) => ({
      key,
      path: `contexts.${key}.bindings.${index}`,
      binding,
    })),
  );
}

/** Whether a binding has an action with an `id`: the rest of the checks can read it. */
function isBinding(value: unknown): value is BindingEntry {
  if (typeof value !== "object" || value === null || !("action" in value)) return false;
  const { action } = value;
  return (
    typeof action === "object" && action !== null && "id" in action && typeof action.id === "string"
  );
}

/** One issue per entry of `bindings` that is no binding. */
function brokenBindings(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return bindingEntries(options).flatMap(({ path, binding }) =>
    isBinding(binding)
      ? []
      : [
          {
            path,
            expected: "a binding, from bind(), with an action from defineAction()",
            received: binding === null ? "null" : typeof binding,
            owner: "@gwenjs/input",
          },
        ],
  );
}

/** One issue for a list, else one per entry that is no context or whose key is not its name. */
function misnamedContexts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const entries = contextEntries(options);
  if (Array.isArray(options.contexts)) {
    const expected = "a record by name, such as contexts: { menu: MenuContext }";
    return [{ path: "contexts", expected, received: "a list", owner: "@gwenjs/input" }];
  }
  return entries.flatMap(([key, context]) => {
    const issue = { path: `contexts.${key}`, owner: "@gwenjs/input" };
    if (!isContext(context)) {
      const expected = "a context, from defineInputContext() or defineInputSchema()";
      return [{ ...issue, expected, received: context === null ? "null" : typeof context }];
    }
    if (context.name === key) return [];
    const name = JSON.stringify(context.name);
    // Another entry has this name, under its own key: two contexts with one name.
    const taken = entries.some(
      ([other, held]) => other === context.name && isContext(held) && held.name === other,
    );
    const expected = taken
      ? `one context named ${name}, contexts.${context.name} has this name`
      : `a context named ${JSON.stringify(key)}, its key`;
    return [{ ...issue, expected, received: name }];
  });
}

/** One issue per context and type where an action has not its first type: an `id` is one action. */
function mixedActions(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const first = new Map<string, { type: string; key: string }>();
  const issues = new Map<string, GwenConfigIssue>();
  for (const { key, path, binding } of bindingEntries(options)) {
    if (!isBinding(binding)) continue;
    const { id, type } = binding.action;
    const known = first.get(id) ?? { type, key };
    first.set(id, known);
    const place = JSON.stringify([key, id, type]);
    if (known.type === type || issues.has(place)) continue;
    issues.set(place, {
      path,
      expected:
        `one type for the action ${JSON.stringify(id)}, "${known.type}" in contexts.${known.key}: ` +
        `give one of them another name, such as ${JSON.stringify(`my-package:${id}`)}`,
      received: JSON.stringify(type),
      owner: "@gwenjs/input",
    });
  }
  return [...issues.values()];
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

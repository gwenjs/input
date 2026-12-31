import type { GwenConfigIssue } from "@gwenjs/schema";
import type {
  BindingEntry,
  InteractionDescriptor,
  ProcessorDescriptor,
} from "../contexts/binding.js";
import type { InputContextDef } from "../contexts/define-input-context.js";
import { keyMistakes } from "../contexts/key-code.js";
import { plain, shown, typeName } from "../contexts/received.js";
import { sourceMistake } from "../contexts/two-axis.js";
import type { InputPluginConfig } from "./config.js";
import { checkList, wrongTypes } from "./option-types.js";
import { takenAtStart } from "./taken-at-start.js";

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
      received: plain(players),
      owner: "@gwenjs/input",
    });
  }
  const clock: unknown = options.clock;
  if (clock !== undefined && clock !== "real" && clock !== "simulation") {
    issues.push({
      path: "clock",
      expected: '"real" or "simulation"',
      received: plain(clock),
      owner: "@gwenjs/input",
    });
  }
  issues.push(...misnamedContexts(options), ...unknownContexts(options));
  issues.push(...brokenBindings(options), ...brokenParts(options), ...mixedActions(options));
  issues.push(...wrongSources(options));
  // The developer writes these options: the config load and a dev build tell a mistake.
  if (DEV) issues.push(...wrongTypes(options), ...wrongPriorities(options));
  const active: unknown = options.defaultActiveContexts;
  // A context with a mistake can hold anything: the line to write would be wrong, so it waits.
  const wrong = issues.some(({ path }) => `${path}.`.startsWith("contexts."));
  if (DEV && !wrong && (active === undefined || active === null)) {
    const contexts = contextEntries(options).map(([, context]) => context);
    issues.push(...takenAtStart(contexts.filter(isContext)));
  }
  return issues;
}

/**
 * One issue per source that no frame can read. In a dev build, one per source that reads 0 in
 * silence too: the wrong axes, or the name of a key.
 */
function wrongSources(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return bindingEntries(options).flatMap(({ path, binding }) => {
    if (!isBinding(binding) || wrongAction(binding)) return [];
    const mistake = sourceMistake(binding);
    const mistakes = mistake ? [mistake] : DEV ? keyMistakes(binding) : [];
    return mistakes.map((each) => ({ path, ...each, owner: "@gwenjs/input" }));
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

/** One issue per context whose priority is no number: it cannot be compared with the others. */
function wrongPriorities(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return contextEntries(options).flatMap(([key, context]) => {
    if (!isContext(context)) return [];
    const priority: unknown = context.priority;
    if (typeof priority === "number" && !Number.isNaN(priority)) return [];
    const path = `contexts.${key}.priority`;
    return [{ path, expected: "a number", received: plain(priority), owner: "@gwenjs/input" }];
  });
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

/** What is wrong with the action of a binding. The name is what `exportBindings()` saves. */
function wrongAction({ action }: BindingEntry): { expected: string; received: string } | undefined {
  const type: unknown = action.type;
  const name: unknown = action.name;
  if (type !== "button" && type !== "axis1d" && type !== "axis2d")
    return { expected: 'an action of type "button", "axis1d" or "axis2d"', received: shown(type) };
  if (typeof name === "string") return undefined;
  return { expected: "an action whose name is a text", received: typeName(name) };
}

/** One issue per entry of `bindings` that is no binding. */
function brokenBindings(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return bindingEntries(options).flatMap(({ path, binding }) => {
    const expected = "a binding, from bind(), with an action from defineAction()";
    const mistake = isBinding(binding)
      ? wrongAction(binding)
      : { expected, received: typeName(binding) };
    return mistake ? [{ path, ...mistake, owner: "@gwenjs/input" }] : [];
  });
}

/** Each `_type` of an interaction: a new one that is not here does not compile. */
const INTERACTIONS: Readonly<Record<InteractionDescriptor["_type"], true>> = {
  press: true,
  release: true,
  toggle: true,
  tap: true,
  hold: true,
  doubletap: true,
  repeat: true,
  allof: true,
  chordedwith: true,
};
/** The same for a processor. */
const PROCESSORS: Readonly<Record<ProcessorDescriptor["_type"], true>> = {
  deadzone: true,
  scale: true,
  smooth: true,
  clamp: true,
  invert: true,
  invertx: true,
  inverty: true,
  normalize: true,
  swizzlexy: true,
};
const PARTS = [
  ["interactions", INTERACTIONS, "an interaction, such as Hold({ holdTime: 0.3 })"],
  ["processors", PROCESSORS, "a processor, such as DeadZone(0.15)"],
] as const;

/** One issue per entry of `interactions` and `processors` that is not one, or for a list that is not there. */
function brokenParts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  return bindingEntries(options).flatMap(({ path, binding }) => {
    if (!isBinding(binding)) return [];
    return PARTS.flatMap(([list, types, expected]) => {
      const parts: unknown = binding[list];
      const place = { path: `${path}.${list}`, owner: "@gwenjs/input" };
      if (!Array.isArray(parts))
        return [
          { ...place, expected: `a list of ${list}, [] for none`, received: typeName(parts) },
        ];
      return Array.from<unknown>(parts).flatMap((part, index) => {
        const type =
          typeof part === "object" && part !== null && "_type" in part ? part._type : undefined;
        if (typeof type === "string" && Object.hasOwn(types, type)) return [];
        const received = typeof type === "string" ? JSON.stringify(type) : typeName(part);
        return [{ ...place, path: `${place.path}.${index}`, expected, received }];
      });
    });
  });
}

/** One issue for a list, else one per entry that is no context or whose key is not its name. */
function misnamedContexts(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const entries = contextEntries(options);
  const given: unknown = options.contexts ?? {};
  if (typeof given !== "object" || Array.isArray(given)) {
    const expected = "a record by name, such as contexts: { menu: MenuContext }";
    const received = Array.isArray(given) ? "a list" : typeof given;
    return [{ path: "contexts", expected, received, owner: "@gwenjs/input" }];
  }
  return entries.flatMap(([key, context]) => {
    const issue = { path: `contexts.${key}`, owner: "@gwenjs/input" };
    if (!isContext(context)) {
      const expected = "a context, from defineInputContext() or defineInputSchema()";
      return [{ ...issue, expected, received: typeName(context) }];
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
    if (!isBinding(binding) || wrongAction(binding)) continue;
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
  const given: unknown = options.defaultActiveContexts;
  return checkList("defaultActiveContexts", given, "context names", (name, path) =>
    names.includes(shown(name))
      ? []
      : [{ path, expected, received: shown(name), owner: "@gwenjs/input" }],
  );
}

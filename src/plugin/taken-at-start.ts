import type { GwenConfigIssue } from "@gwenjs/schema";
import type { InputContextDef } from "../contexts/define-input-context.js";
import { conditionInputs, inputsOf, isConditional } from "../contexts/inputs.js";

/** What `high` takes from `low` with no condition: the first input, and the action that loses it. */
function taken(high: InputContextDef, low: InputContextDef): string | undefined {
  if (!(high.priority > low.priority)) return undefined;
  const inputs = new Set(
    high.bindings.flatMap((entry) => (isConditional(entry) ? [] : inputsOf(entry.source))),
  );
  for (const entry of low.bindings) {
    const read = [...inputsOf(entry.source), ...conditionInputs(entry)];
    const input = read.find((name) => inputs.has(name));
    if (input !== undefined) return `${input} from the action ${JSON.stringify(entry.action.name)}`;
  }
  return undefined;
}

/**
 * With no `defaultActiveContexts` every context is active at the start, so a menu would take the
 * keys of the game with no menu on the screen (#98). From the lowest priority up, a context is kept
 * when it takes nothing from those kept. One issue per other context, with the line to write.
 */
export function takenAtStart(contexts: readonly InputContextDef[]): GwenConfigIssue[] {
  const kept: InputContextDef[] = [];
  const reasons: string[] = [];
  for (const high of [...contexts].sort((a, b) => a.priority - b.priority)) {
    const low = kept.find((context) => taken(high, context) !== undefined);
    if (low === undefined) kept.push(high);
    else reasons.push(`contexts.${high.name} takes ${taken(high, low)} of contexts.${low.name}`);
  }
  const list = kept.map(({ name }) => JSON.stringify(name)).join(", ");
  return reasons.map((why) => ({
    path: "defaultActiveContexts",
    expected: `the contexts that are active at the start, write defaultActiveContexts: [${list}]: ${why}`,
    received: "nothing, and every context is active",
    owner: "@gwenjs/input",
  }));
}

/**
 * What a frame reads: each action with its bindings in use, in order. Made when a context or a
 * binding changes and kept for the frames after it: a frame where nothing changes makes no list and
 * no map (#121).
 */
import type { BindingEntry } from "../contexts/binding.js";
import type { ActionRef, ActionType } from "../types.js";
import type { PlayerInput } from "./player-input.js";
import { inOrder, named } from "./taken.js";

// Build flags: with no scene that covers or sleeps, nothing here names what is suspended.
const SCENE_STACK = typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true;
const SCENE_KEEPALIVE =
  typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true;

/** One action to read. */
interface Step {
  readonly ref: ActionRef<ActionType>;
  readonly bindings: readonly BindingEntry[];
}
export type FramePlan = readonly Step[];

/** The actions that the `ChordedWith` of a step name. */
const namedIn = ({ bindings }: Step): string[] => bindings.flatMap(named);

/** Every action, those of the closed contexts too: they read rest. */
function makePlan(player: PlayerInput): FramePlan {
  const actions = new Map<string, ActionRef<ActionType>>();
  for (const { bindings } of player._context.getAllRegistered())
    for (const { action } of bindings) actions.set(action.id, action);
  const needs = player._taken?.needs;
  const steps: Step[] = [...(needs ? inOrder(actions, needs) : actions.values())].map((ref) => ({
    ref,
    bindings: player._context.getBindingsForAction(
      ref,
      player._bindingOverrides.get(ref.id),
      SCENE_STACK || SCENE_KEEPALIVE ? player._suspended : undefined,
    ),
  }));
  if (needs) return steps;
  // Each action after those that its `ChordedWith` name (#175).
  return [...steps].map(() => {
    const free = steps.findIndex((step) => !namedIn(step).some((id) => actions.has(id)));
    // None is free: they name each other, or wait for those that do. The first one that is named.
    const next =
      free < 0 ? steps.findIndex(({ ref }) => steps.flatMap(namedIn).includes(ref.id)) : free;
    const [step] = steps.splice(next, 1);
    actions.delete(step.ref.id);
    return step;
  });
}

/** The actions to read in this frame. `updateTaken` drops the plan at each change. */
export const planOf = (player: PlayerInput): FramePlan => (player._plan ??= makePlan(player));

/**
 * The bindings of a player change at once: `resetBinding()`, `resetBindings()`, `importBindings()`
 * (#124). A button action that gets a held key reads rest until it is released once, as after
 * `rebind()`. A binding that keeps its source goes on, though its object is another one.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { sourceDown } from "./held-lock.js";
import type { PlayerInput } from "./player-input.js";
import { readContexts } from "./read-contexts.js";
import { lockChosen } from "./rebind-lock.js";

/** A binding with its context. */
type Placed = readonly [context: string, entry: BindingEntry];

/** Every binding of the player, in the order of the declared contexts, active or not. */
export const bindingsOf = (player: PlayerInput): Placed[] =>
  player._context
    .getAllRegistered()
    .flatMap(({ name }) =>
      player._context
        .getEntriesOf(name, player._bindingOverrides)
        .map((entry): Placed => [name, entry]),
    );

/** The source as a text. A saved file can have the fields of a composite in another order. */
const textOf = ({ source }: BindingEntry): string =>
  JSON.stringify(
    typeof source === "object"
      ? Object.entries(source).sort(([a], [b]) => (a < b ? -1 : 1))
      : source,
  );

/** `rebind()` keeps the list of the declared binding: most are one object, and no text is made. */
const isEqual = (a: readonly object[], b: readonly object[]): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** The same action on the same source, with the same interactions and processors. */
const isSame = (a: BindingEntry, b: BindingEntry): boolean =>
  a.action.id === b.action.id &&
  textOf(a) === textOf(b) &&
  isEqual(a.interactions, b.interactions) &&
  isEqual(a.processors, b.processors);

/** A binding as `rebind()` names it: its action, and its number among those of the action. */
export type Changed = readonly [action: string, bindingIndex: number];

/** The bindings that are not the same as in `before`, in the order of the declared contexts. */
export function changesSince(player: PlayerInput, before: readonly Placed[]): Changed[] {
  const numbers = new Map<string, number>();
  return bindingsOf(player).flatMap(([, entry], place): Changed[] => {
    const number = numbers.get(entry.action.id) ?? 0;
    numbers.set(entry.action.id, number + 1);
    const last = before[place];
    return last && isSame(last[1], entry) ? [] : [[entry.action.name, number]];
  });
}

/** What is down is no press of `entry` until it is released once. An axis waits for no stick. */
export function lockHeld(player: PlayerInput, entry: BindingEntry): void {
  const { slot } = player._deviceAssignment;
  // Keys and buttons, with the press that waits for a frame. Then a source with a value.
  lockChosen(player._chosen, entry, player._devices, slot);
  if (entry.action.type === "button" && sourceDown(player, entry))
    (player._locked ??= new Set()).add(entry);
}

/** What is kept for each binding: a `Map` or a `WeakMap`. */
interface States<State> {
  get(entry: BindingEntry): State | undefined;
  set(entry: BindingEntry, state: State): unknown;
  delete(entry: BindingEntry): boolean;
}

/** What is kept of `last` is now of `next`. */
function move<State>(states: States<State>, last: BindingEntry, next: BindingEntry): void {
  const state = states.get(last);
  if (state === undefined) return;
  states.delete(last);
  states.set(next, state);
}

/** `next` goes on where `last` is: its interactions, its processors, its locks and what is taken. */
function goOn(player: PlayerInput, last: BindingEntry, next: BindingEntry): void {
  // Moved, not shared: a closed context can still have `last`.
  move(player._interactionPipelines, last, next);
  move(player._processorPipelines, last, next);
  move(player._chosen, last, next);
  if (player._parts) move(player._parts, last, next);
  if (player._locked?.has(last)) player._locked.add(next);
  if (player._taken) move(player._taken.from, last, next);
}

/** Call after the change, with what `bindingsOf` gave before it. */
export function settleBindings(player: PlayerInput, before: readonly Placed[]): void {
  const read = readContexts(player);
  // One object can be in two contexts. The one of a closed context is not in use for another one.
  const isIn = (all: readonly Placed[], context: string, entry: BindingEntry): boolean =>
    all.some(([name, other]) => other === entry && (name === context || read.includes(name)));
  const after = bindingsOf(player);
  // What is not used any more can go on in another object, or at another place of its context.
  const gone = before.filter(([context, entry]) => !isIn(after, context, entry));
  const settled = new Set<BindingEntry>();
  // First the contexts that are read: what is held is theirs.
  const isRead = ([context]: Placed): boolean => read.includes(context);
  const ordered = [...after.filter(isRead), ...after.filter((each) => !isRead(each))];
  for (const [context, next] of ordered) {
    if (settled.has(next) || isIn(before, context, next)) continue;
    settled.add(next);
    // A declared binding comes back: nothing is left from the last time it was used.
    player._interactionPipelines.delete(next);
    player._processorPipelines.delete(next);
    const place = gone.findIndex(([name, entry]) => name === context && isSame(entry, next));
    const [last] = place < 0 ? [] : gone.splice(place, 1);
    if (last) goOn(player, last[1], next);
    if (next.action.type !== "button") continue;
    if (!last) lockHeld(player, next);
    // A closed context still has the object, with nothing left of its press.
    else if (after.some(([, entry]) => entry === last[1])) lockHeld(player, last[1]);
  }
}

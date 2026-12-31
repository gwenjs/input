/**
 * A button that is held when the player changes what reads it is not a press of what comes next: its
 * binding reads idle until its source is released once. For a context that opens (#98), in any
 * game, and for a scene change (`scene-input.ts`). Axis actions are never locked.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { isComposite } from "../contexts/inputs.js";
import { ProcessorPipeline, type RawValue } from "../processors/pipeline.js";
import { chordHeld, resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { readContexts } from "./read-contexts.js";
import { lockChosen, pressedAgain } from "./rebind-lock.js";
import { valueLeft } from "./taken.js";

/** Keeps nothing: it reads with no `Smooth`. */
const STEADY = new ProcessorPipeline();

/** `true` when a processed value is a press. */
export const isPress = (value: RawValue): boolean =>
  typeof value === "object"
    ? Math.sqrt(value.x ** 2 + value.y ** 2) > 0
    : value !== 0 && value !== false;

/** `true` when `value` of the source of `entry` is a press after its processors, with no `Smooth`. */
export const pressOf = ({ processors }: BindingEntry, value: RawValue): boolean =>
  isPress(STEADY.process(value, processors, true));

/**
 * The source is down as of the last frame, its `AllOf` met or not: what a lock waits for. A held
 * stick is down before `Smooth` lets it through. Without the keys that a higher context takes: see
 * `valueLeft`.
 */
export const sourceDown = (player: PlayerInput, entry: BindingEntry): boolean =>
  pressOf(entry, valueLeft(player, entry));

/** The same, with the keys that a higher context takes: the last frame can have read them. */
export const wholeDown = (player: PlayerInput, entry: BindingEntry): boolean =>
  pressOf(entry, resolveSource(entry.source, player._devices, player._deviceAssignment.slot));

/** The source is up, and what `Smooth` has left of it is still a press. */
export function onlySmoothed(player: PlayerInput, entry: BindingEntry): boolean {
  const smoothed = player._processorPipelines.get(entry)?._smoothed;
  return smoothed !== undefined && isPress(smoothed) && !sourceDown(player, entry);
}

/** The keys of its `AllOf` are down. */
export const chordMet = (player: PlayerInput, { interactions }: BindingEntry, slot: number) =>
  interactions.every((interaction) => chordHeld(interaction, player._devices, slot));

/**
 * True when the source of a button binding is down, after its processors and its AllOf gate.
 * The same reading as `PlayerInput._evaluateButtonBindings`, as of the last frame, with no `Smooth`.
 */
export const rawPressed = (player: PlayerInput, entry: BindingEntry, slot: number): boolean =>
  sourceDown(player, entry) && chordMet(player, entry, slot);

const inUse = (player: PlayerInput, contexts: readonly string[]): BindingEntry[] =>
  contexts.flatMap((name) => player._context.getEntriesOf(name, player._bindingOverrides));

/** The bindings of the context `name`, less those that another read context has too: these go on. */
function opened(player: PlayerInput, name: string): BindingEntry[] {
  const others = inUse(
    player,
    readContexts(player).filter((context) => context !== name),
  );
  return inUse(player, [name]).filter((entry) => !others.includes(entry));
}

/**
 * The context `name` is read again: `Smooth` starts from 0, not from what was held before (#125).
 *
 * @param keep - A button that is down goes on: see `openAtRest`.
 */
export function smoothFromRest(player: PlayerInput, name: string, keep: boolean): void {
  const slot = player._deviceAssignment.slot;
  for (const entry of opened(player, name))
    if (!keep || entry.action.type !== "button" || !rawPressed(player, entry, slot))
      player._processorPipelines.get(entry)?.rest();
}

/**
 * A scene gives the context `name` back. What is still down goes on, and a button that was let go in
 * between is up, with no release (#128).
 */
export function goOn(player: PlayerInput, name: string): void {
  const slot = player._deviceAssignment.slot;
  smoothFromRest(player, name, true);
  for (const entry of opened(player, name)) {
    const interactions = player._interactionPipelines.get(entry);
    if (!interactions?._down) continue;
    // Down as of the last frame: the next one sees a key that was let go since.
    if (rawPressed(player, entry, slot)) interactions._back = true;
    else interactions.rest();
  }
}

/**
 * The context `name` opens. Its button actions start at rest: no edge is left from the last time it
 * was open, and what is down now, seen by a frame or not, is no press until it is released once.
 *
 * @param keep - What is down is a press: a scene opens it, with `lockHeldOnSceneChange: false`.
 */
export function openAtRest(player: PlayerInput, name: string, keep: boolean): void {
  const slot = player._deviceAssignment.slot;
  const locked = (player._locked ??= new Set());
  smoothFromRest(player, name, keep);
  for (const entry of opened(player, name)) {
    if (entry.action.type !== "button") continue;
    const interactions = player._interactionPipelines.get(entry);
    if (keep && rawPressed(player, entry, slot)) {
      if (interactions?._down) interactions._back = true;
      continue;
    }
    interactions?.rest();
    if (keep) continue;
    // A key or a button, with the press that waits for a frame. Then what is down with a value.
    lockChosen(player._chosen, entry, player._devices, slot);
    if (sourceDown(player, entry)) locked.add(entry);
  }
}

/**
 * Ends the locks whose source is up, or was let go and is down again: its `AllOf` can be up, its
 * context closed or suspended. Before the bindings are read.
 */
export function endHeldLocks(player: PlayerInput): void {
  const locked = player._locked;
  if (locked === undefined || locked.size === 0) return;
  for (const entry of locked) {
    const again = pressedAgain(player, entry);
    if (!again && sourceDown(player, entry)) continue;
    locked.delete(entry);
    // The keys of a composite are up: a short press of this frame can be from before that (#158).
    if (!again && isComposite(entry.source) && !player._chosen.has(entry))
      player._chosen.set(entry, "over");
  }
}

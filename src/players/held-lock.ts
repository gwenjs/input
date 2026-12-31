/**
 * A button that is held when the player changes what reads it is not a press of what comes next: its
 * binding reads idle until its source is released once. For a context that opens (#98), in any
 * game, and for a scene change (`scene-input.ts`). Axis actions are never locked.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { chordHeld, resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { lockChosen } from "./rebind-lock.js";

// Build flags set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENE_STACK = typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true;
const SCENE_KEEPALIVE =
  typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true;
const SUSPENDS = SCENE_STACK || SCENE_KEEPALIVE;

/**
 * True when the source of a button binding is down, after its processors and its AllOf gate.
 * The same reading as `PlayerInput._evaluateButtonBindings`, as of the last frame.
 */
export function rawPressed(player: PlayerInput, entry: BindingEntry, slot: number): boolean {
  const devices = player._devices;
  const processed = player
    ._getOrCreatePP(entry)
    .process(resolveSource(entry.source, devices, slot), entry.processors);
  const down =
    typeof processed === "boolean"
      ? processed
      : typeof processed === "number"
        ? processed !== 0
        : Math.sqrt(processed.x ** 2 + processed.y ** 2) > 0;
  if (!down) return false;
  return entry.interactions.every((interaction) => chordHeld(interaction, devices, slot));
}

/** The contexts of the player whose bindings are read: active, and not suspended by a scene. */
export function readContexts(player: PlayerInput): readonly string[] {
  const names = player._context.activeContextNames;
  return SUSPENDS ? names.filter((name) => !player._suspended?.has(name)) : names;
}

const inUse = (player: PlayerInput, contexts: readonly string[]): BindingEntry[] =>
  contexts.flatMap((name) => player._context.getEntriesOf(name, player._bindingOverrides));

/**
 * The context `name` opens. Its button actions start at rest: no edge is left from the last time it
 * was open, and what is down now, seen by a frame or not, is no press until it is released once.
 *
 * @param keep - What is down is a press: a scene opens it, with `lockHeldOnSceneChange: false`.
 */
export function openAtRest(player: PlayerInput, name: string, keep: boolean): void {
  const slot = player._deviceAssignment.slot;
  const locked = (player._locked ??= new Set());
  // A binding object that another read context has too goes on.
  const others = inUse(
    player,
    readContexts(player).filter((context) => context !== name),
  );
  for (const entry of inUse(player, [name])) {
    if (entry.action.type !== "button" || others.includes(entry)) continue;
    const down = rawPressed(player, entry, slot);
    if (keep && down) continue;
    player._interactionPipelines.get(entry)?.rest();
    if (keep) continue;
    // A key or a button, with the press that waits for a frame. Then what is down with a value.
    lockChosen(player._chosen, entry, player._devices, slot);
    if (down) locked.add(entry);
  }
}

/**
 * Ends the locks whose source is up. The evaluation does it for what a frame reads: this one is for
 * a context that is closed or suspended, too.
 */
export function endHeldLocks(player: PlayerInput): void {
  const locked = player._locked;
  if (locked === undefined || locked.size === 0) return;
  const slot = player._deviceAssignment.slot;
  for (const entry of locked) if (!rawPressed(player, entry, slot)) locked.delete(entry);
}

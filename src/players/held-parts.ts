/**
 * Each key of a composite counts, or waits alone until it is released once: a button action reads the
 * composite of the keys that count (#163). A held key waits when the scene changes, when its context
 * opens, when its binding is new, when the player gets the gamepad, and when a menu gives it back. It
 * waits too when the keys that count gave 0 just before a menu took one, and would start the action
 * without it: A and D are held, and the menu has A. Another source waits whole: `held-lock.ts`.
 */
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { inputsOf } from "../contexts/inputs.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { isNewPress, type Lock, pendingPress } from "./rebind-lock.js";

/** A key or a button of a composite that waits. */
interface Waiting {
  readonly part: BindingSource;
  /** Its names: a source that is loaded again has other objects. */
  readonly inputs: readonly string[];
  /** `undefined`: its wait ends in this frame. */
  lock: Lock | undefined;
}
/** What waits in one composite. */
export interface HeldParts {
  readonly waits: readonly Waiting[];
  /** Their names. */
  readonly inputs: readonly string[];
  /** What a higher context takes, when `read` was made. */
  now?: readonly string[];
  /** Reads the source without them. One of them ends its wait: another object, with no `read`. */
  read?: () => ReturnType<typeof resolveSource> | undefined;
}

const isDown = (player: PlayerInput, part: BindingSource): boolean =>
  resolveSource(part, player._devices, player._deviceAssignment.slot) === true;

/** Two by two. In a saved file, one can be a button on the screen, a tilt, or nothing. */
export function partsOf(source: BindingSource): BindingSource[] {
  if (typeof source !== "object") return [];
  if (source?._type === "composite1d") return [source.negative, source.positive];
  if (source?._type !== "composite2d") return [];
  return [source.left, source.right, source.up, source.down];
}

/**
 * What waits in `entry` from now on: each of its keys that `lockOf` gives a state, from the one that
 * it has. `false` when it is nothing.
 */
function hold(
  player: PlayerInput,
  entry: BindingEntry,
  lockOf: (part: BindingSource, was: Lock | undefined) => Lock | undefined,
): boolean {
  const had = player._parts?.get(entry)?.waits;
  const waits = partsOf(entry.source).flatMap((part) => {
    const inputs = inputsOf(part);
    const lock = lockOf(part, had?.find((each) => each.inputs[0] === inputs[0])?.lock);
    return lock ? [{ part, inputs, lock }] : [];
  });
  const names = waits.flatMap(({ inputs }) => inputs);
  if (waits.length > 0) (player._parts ??= new Map()).set(entry, { waits, inputs: names });
  else player._parts?.delete(entry);
  return waits.length > 0;
}

/**
 * The keys of the composite of `entry` that are down as of the last frame wait. `true` when one
 * waits, or did already.
 *
 * @param opens - The context opens, or the binding is new: with the presses that no frame saw.
 */
export const holdParts = (player: PlayerInput, entry: BindingEntry, opens = false): boolean =>
  // What waits keeps its state: a press that no frame saw is not down in the last one.
  hold(player, entry, (part, was) => {
    const lock = opens ? pendingPress(part, player._devices) : was;
    return lock ?? (isDown(player, part) ? "held" : undefined);
  });

/**
 * A context takes or gives back a key (#156): those of `back` wait, and those of `left`, less a new
 * press of this frame when it is `read`. Between two frames, the next one sees the new press.
 */
export function holdInputs(
  player: PlayerInput,
  entry: BindingEntry,
  back: readonly string[],
  left: readonly string[],
  read: boolean,
): void {
  hold(player, entry, (part, was) => {
    const isIn = (list: readonly string[]) => inputsOf(part).some((name) => list.includes(name));
    if (isIn(back)) return pendingPress(part, player._devices) ?? "held";
    return isIn(left) && !(read && isNewPress(part, player._devices)) ? "held" : was;
  });
}

/** The state of a key that waits, in this frame. `undefined` when its wait ends. */
function next(player: PlayerInput, { part, lock }: Waiting): Lock | undefined {
  const down = isDown(player, part);
  const again = lock === "tapped" ? down : lock === "held" && isNewPress(part, player._devices);
  // The press that no frame saw was for the menu: it is at rest in this frame too.
  if (again || lock === "over" || (lock === "held" && !down)) return undefined;
  return down ? "held" : "over";
}

/** Ends the wait of each key that was let go. Once per frame, before the bindings are read. */
export function endHeldParts(player: PlayerInput): void {
  player._parts?.forEach(({ waits }, entry) => {
    let ended = false;
    // Not `for…of`: in each frame, it makes an iterator for each composite that waits.
    for (let i = 0; i < waits.length; i += 1) {
      waits[i].lock = next(player, waits[i]);
      ended ||= waits[i].lock === undefined;
    }
    if (ended) hold(player, entry, (_part, was) => was);
  });
}

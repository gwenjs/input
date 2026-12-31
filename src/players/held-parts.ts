/**
 * The keys of a composite that a button action reads wait one by one: a key that is held at a scene
 * change, when the player gets the gamepad (#157, #163), or when a menu gives it back (#156), reads
 * at rest until it is released once. The other keys act. Another source waits whole: `held-lock.ts`.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { inputsOf } from "../contexts/inputs.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { type Lock, partsOf, pendingPress } from "./rebind-lock.js";

/** A key or a button of a composite that waits. A saved composite can hold numbers. */
interface Waiting {
  readonly part: string | number;
  /** `undefined`: its wait ends in this frame. */
  lock: Lock | undefined;
}
/** What waits in one composite. */
export interface HeldParts {
  readonly waits: readonly Waiting[];
  /** What a higher context takes, when `read` was made. */
  now?: readonly string[];
  /** Reads the source without them. One of them ends its wait: another object, with no `read`. */
  read?: () => ReturnType<typeof resolveSource> | undefined;
}

const isDown = (player: PlayerInput, part: string | number): boolean =>
  resolveSource(part, player._devices, player._deviceAssignment.slot) === true;

/** A key that waits was down before this frame: when it goes down in it, this is a new press. */
function isNewPress({ _devices: devices }: PlayerInput, part: string | number): boolean {
  if (isMouseButton(part)) return devices.mouse.buttons.wasPressed(mouseButtonIndex(part));
  return typeof part === "string" && devices.keyboard.machine.wasPressed(part);
}

/**
 * What waits in `entry` from now on: each of its keys that `lockOf` gives a state, from the one that
 * it has. `false` when it is nothing.
 */
function hold(
  player: PlayerInput,
  entry: BindingEntry,
  lockOf: (part: string | number, was: Lock | undefined) => Lock | undefined,
): boolean {
  const had = player._parts?.get(entry)?.waits;
  const waits = partsOf(entry.source).flatMap((part) => {
    const lock = lockOf(part, had?.find((each) => each.part === part)?.lock);
    return lock ? [{ part, lock }] : [];
  });
  if (waits.length > 0) (player._parts ??= new Map()).set(entry, { waits });
  else player._parts?.delete(entry);
  return waits.length > 0;
}

/**
 * The keys of the composite of `entry` that are down as of the last frame wait. `true` when one
 * waits, or did already.
 */
export const holdParts = (player: PlayerInput, entry: BindingEntry): boolean =>
  // What waits keeps its state: a press that no frame saw is not down in the last one.
  hold(player, entry, (part, was) => was ?? (isDown(player, part) ? "held" : undefined));

/** A context gives `inputs` back, and another key holds the action (#156): those of them wait. */
export function holdBack(
  player: PlayerInput,
  entry: BindingEntry,
  inputs: readonly string[],
): void {
  hold(player, entry, (part, was) =>
    inputsOf(part).some((input) => inputs.includes(input))
      ? (pendingPress(part, player._devices) ?? "held")
      : was,
  );
}

/** The state of a key that waits, in this frame. `undefined` when its wait ends. */
function next(player: PlayerInput, { part, lock }: Waiting): Lock | undefined {
  const down = isDown(player, part);
  const again = lock === "tapped" ? down : lock === "held" && isNewPress(player, part);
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

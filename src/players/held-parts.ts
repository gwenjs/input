/**
 * Two keys of a composite are held at a scene change, or when the player gets the gamepad (#157).
 * One can hide the other, so the value of the composite does not say what is held: each key reads
 * at rest until it is released once, and the other keys act. One key alone: `held-lock.ts`.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { inputsOf } from "../contexts/inputs.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { type Lock, partsOf, pendingPress } from "./rebind-lock.js";

/** The keys and buttons of a composite that wait. A saved one can hold numbers. */
export type HeldParts = Map<BindingEntry, Map<string | number, Lock>>;

const isDown = (player: PlayerInput, part: string | number): boolean =>
  resolveSource(part, player._devices, player._deviceAssignment.slot) === true;

/** A key that waits was down before this frame: when it goes down in it, this is a new press. */
function isNewPress({ _devices: devices }: PlayerInput, part: string | number): boolean {
  if (isMouseButton(part)) return devices.mouse.buttons.wasPressed(mouseButtonIndex(part));
  return typeof part === "string" && devices.keyboard.machine.wasPressed(part);
}

/**
 * `true` when two keys of the composite of `entry` are down as of the last frame, or when one waits
 * already: those that are down wait.
 */
export function holdParts(player: PlayerInput, entry: BindingEntry): boolean {
  const down = partsOf(entry.source).filter((part) => isDown(player, part));
  if (down.length < 2 && !player._parts?.has(entry)) return false;
  const parts = new Map(down.map((part): [string | number, Lock] => [part, "held"]));
  // What waits keeps its state: a press that no frame saw is not down in the last one.
  for (const [part, lock] of player._parts?.get(entry) ?? []) parts.set(part, lock);
  (player._parts ??= new Map()).set(entry, parts);
  return true;
}

/** A context gives `inputs` back, and another key holds the action (#156): those of them wait. */
export function holdBack(
  player: PlayerInput,
  entry: BindingEntry,
  inputs: readonly string[],
): void {
  const parts = player._parts?.get(entry) ?? new Map<string | number, Lock>();
  for (const part of partsOf(entry.source))
    if (inputsOf(part).some((input) => inputs.includes(input)))
      parts.set(part, pendingPress(part, player._devices) ?? "held");
  if (parts.size > 0) (player._parts ??= new Map()).set(entry, parts);
}

/** Ends the wait of each key that was let go. Once per frame, before the bindings are read. */
export function endHeldParts(player: PlayerInput): void {
  const waiting = player._parts;
  if (waiting === undefined) return;
  for (const [entry, parts] of waiting) {
    for (const [part, lock] of parts) {
      const down = isDown(player, part);
      const again = lock === "tapped" ? down : lock === "held" && isNewPress(player, part);
      // The press that no frame saw was for the menu: it is at rest in this frame too.
      if (again || lock === "over" || (lock === "held" && !down)) parts.delete(part);
      else parts.set(part, down ? "held" : "over");
    }
    if (parts.size === 0) waiting.delete(entry);
  }
}

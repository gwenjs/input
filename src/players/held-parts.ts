/**
 * Two keys of a composite are held at a scene change, or when the player gets the gamepad (#157).
 * One can hide the other, so the value of the composite does not say what is held: each key reads
 * at rest until it is released once, and the other keys act. One key alone: `held-lock.ts`.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";
import { partsOf } from "./rebind-lock.js";

/** The keys and buttons of a composite that wait. A saved one can hold numbers. */
export type HeldParts = Map<BindingEntry, readonly (string | number)[]>;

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
  (player._parts ??= new Map()).set(entry, down);
  return true;
}

/** Ends the wait of each key that was let go. Once per frame, before the bindings are read. */
export function endHeldParts(player: PlayerInput): void {
  const waiting = player._parts;
  if (waiting === undefined) return;
  for (const [entry, parts] of waiting) {
    const left = parts.filter((part) => isDown(player, part) && !isNewPress(player, part));
    if (left.length === 0) waiting.delete(entry);
    else waiting.set(entry, left);
  }
}

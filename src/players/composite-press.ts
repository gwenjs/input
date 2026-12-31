/**
 * A key of a composite went down and up between two frames, or up and down (#158). The composite
 * has one value for the frame, where its keys ended: what it was in between is read from here.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { inputsOf } from "../contexts/inputs.js";
import type { RawValue } from "../processors/pipeline.js";
import { pressedAndReleased, resolveSource } from "./binding-resolver.js";
import { pressOf } from "./held-lock.js";
import type { PlayerInput } from "./player-input.js";
import { partsLeft } from "./rebind-lock.js";
import { waitingIn } from "./taken.js";

/** What each key of a composite adds to its value. */
const MOVES: Readonly<Record<string, readonly [x: number, y: number]>> = {
  negative: [-1, 0],
  positive: [1, 0],
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/**
 * `true` when the composite of `entry` was a press between two frames and is none now, or the
 * opposite. Without the keys that a higher context takes.
 *
 * @param value - Its value now, before the processors.
 * @param pressed - It is a press now, with `Smooth`.
 */
export function changedBetween(
  player: PlayerInput,
  entry: BindingEntry,
  value: RawValue,
  pressed: boolean,
): boolean {
  const { _devices: devices, _deviceAssignment: assigned } = player;
  // Most frames end here: no list is made.
  const { keyboard, mouse, virtualControls } = devices;
  const onScreen = virtualControls?.machine.both.size ?? 0;
  if (keyboard.machine.both.size + mouse.buttons.both.size + onScreen === 0) return false;
  const waits = waitingIn(player, entry);
  const short = partsLeft(player, entry).filter(
    (part) => pressedAndReleased(part, devices) && !waits.includes(inputsOf(part)[0]),
  );
  if (short.length === 0) return false;
  const now = pressOf(entry, value);
  // `Smooth` goes on from what it read: a short release does not bring it to 0, as a rule.
  if ((now || pressed) && entry.processors.some(({ _type }) => _type === "smooth")) return false;
  /** The composite changes when each key of `turned` is as it was before its last change. */
  const changesWith = (turned: readonly unknown[]): boolean => {
    const is2D = typeof value === "object";
    let { x, y } = is2D ? value : { x: Number(value), y: 0 };
    for (const [name, part] of Object.entries(entry.source)) {
      const move = MOVES[name];
      if (move === undefined || !turned.includes(part)) continue;
      const way = resolveSource(part, devices, assigned.slot) === true ? -1 : 1;
      x += way * move[0];
      y += way * move[1];
    }
    return pressOf(entry, is2D ? { x, y } : x) !== now;
  };
  // The order of the keys is not known: whichever is first, or all of them at once.
  return short.every((part) => changesWith([part])) || changesWith(short);
}

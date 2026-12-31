/**
 * The press that chooses a control is not a press of its action: a binding made by `rebind()` with
 * a source that is down reads idle until that source is released once. The same for the buttons of
 * a context that opens (`held-lock.ts`). For a key, a mouse button, a gamepad button and a virtual
 * button. The composite of an axis action waits until none of its keys is down, less those that a
 * higher context takes, or until all those that are down were let go and pressed again. The one of a
 * button action never has this lock: `held-parts.ts`. Not part of `scene-input.ts`: a game with no
 * scene has a controls menu too.
 */
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { inputsOf } from "../contexts/inputs.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import type { ButtonStateMachine } from "../devices/button-state-machine.js";
import { pressedAndReleased, resolveSource, type DeviceSet } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";

// Set by `gwen:features`. A game with no scene has nothing of this.
const SCENES = typeof __GWEN_SCENES__ !== "undefined" ? __GWEN_SCENES__ : true;

/**
 * `unseen`: down, and no frame saw the press yet. `tapped`: the same, and already up.
 * `over`: up now, the next frame ends the lock.
 */
export type Lock = "unseen" | "tapped" | "held" | "over";
export type RebindLocks = Map<BindingEntry, Lock>;

/** The keys and buttons of a composite, none for another source. A saved one can hold numbers. */
export function partsOf(source: BindingSource): (string | number)[] {
  // A context that opens can hold a source written by hand, with no `_type`.
  if (typeof source !== "object" || !source?._type?.startsWith("composite")) return [];
  const parts = Object.entries(source).map(([name, part]): unknown => name !== "_type" && part);
  return parts.filter((part) => typeof part === "string" || typeof part === "number");
}

const isDown = (source: BindingSource, devices: DeviceSet, slot: number): boolean =>
  resolveSource(source, devices, slot) === true ||
  partsOf(source).some((part) => isDown(part, devices, slot));

function pending<K extends string | number>(m: ButtonStateMachine<K>, key: K): Lock | undefined {
  if (!m.pendingDown.has(key)) return undefined;
  return m.down.has(key) ? "unseen" : "tapped";
}

/** A key, a mouse button or a button on the screen that went down since the last frame. */
export function pendingPress(
  source: BindingSource,
  { keyboard, mouse, virtualControls }: DeviceSet,
): Lock | undefined {
  if (isMouseButton(source)) return pending(mouse.buttons, mouseButtonIndex(source));
  if (typeof source === "string") return pending(keyboard.machine, source);
  if (typeof source !== "object" || source?._type !== "virtual:button") return undefined;
  return virtualControls && pending(virtualControls.machine, source.id);
}

/** A source that waits was down before this frame: when it goes down in it, this is a new press. */
export function isNewPress(source: BindingSource, devices: DeviceSet): boolean {
  if (isMouseButton(source)) return devices.mouse.buttons.wasPressed(mouseButtonIndex(source));
  if (typeof source === "string") return devices.keyboard.machine.wasPressed(source);
  // "all" locks no button of the screen: its machine always sees that it was let go.
  return pressedAndReleased(source, devices);
}

/** Locks `entry`, made by `rebind()`, when its source is down now. */
export function lockChosen(
  locks: RebindLocks,
  entry: BindingEntry,
  devices: DeviceSet,
  slot: number,
): void {
  const { source } = entry;
  const lock = pendingPress(source, devices);
  if (lock !== undefined) locks.set(entry, lock);
  else if (partsOf(source).some((part) => pendingPress(part, devices))) locks.set(entry, "unseen");
  else if (isDown(source, devices, slot)) locks.set(entry, "held");
}

/** The keys of a composite without those that a higher context takes. */
export function partsLeft(player: PlayerInput, entry: BindingEntry): (string | number)[] {
  const taken = player._taken?.from.get(entry)?.taken.now() ?? [];
  const isLeft = (part: string | number) => !inputsOf(part).some((each) => taken.includes(each));
  return partsOf(entry.source).filter(isLeft);
}

/** The source of `entry` was let go and is down again, with no frame in between to see it. */
function pressedAgain(
  player: PlayerInput,
  entry: BindingEntry,
  parts: readonly (string | number)[],
): boolean {
  const { _devices: devices, _deviceAssignment: assigned } = player;
  if (isNewPress(entry.source, devices)) return true;
  const down = parts.filter((part) => isDown(part, devices, assigned.slot));
  return down.length > 0 && down.every((part) => pressedAndReleased(part, devices));
}

/**
 * The keys of a composite that a chosen lock waits for. A scene that gives a key back locks nothing
 * with `lockHeldOnSceneChange: false`: there, a key that waits is waited for, though a menu has it.
 */
function partsToWait(player: PlayerInput, entry: BindingEntry): (string | number)[] {
  if (SCENES && player._entered !== undefined) return partsOf(entry.source);
  return partsLeft(player, entry);
}

/** Ends the locks whose source was released. Once per frame, before the bindings are read. */
export function endLocks(player: PlayerInput): void {
  const { _chosen: locks, _devices: devices, _deviceAssignment: assigned } = player;
  for (const [entry, lock] of locks) {
    const parts = partsToWait(player, entry);
    // No key left: the whole source, though a menu has it.
    const read = parts.length > 0 ? parts : [entry.source];
    const down = read.some((part) => isDown(part, devices, assigned.slot));
    const again =
      (lock === "tapped" && down) || (lock === "held" && pressedAgain(player, entry, parts));
    // Released in a frame before, or pressed again: this frame reads the source.
    if (lock === "over" || again) locks.delete(entry);
    else locks.set(entry, down ? "held" : "over");
  }
}

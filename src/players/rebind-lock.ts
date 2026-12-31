/**
 * The press that chooses a control is not a press of its action: a binding made by `rebind()` with
 * a source that is down reads idle until that source is released once. The same for the buttons of
 * a context that opens (`held-lock.ts`). For a key, a mouse button, a gamepad button and a virtual
 * button. A composite waits until none of its keys is down. Not part of `scene-input.ts`: a game
 * with no scene has a controls menu too.
 */
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import type { ButtonStateMachine } from "../devices/button-state-machine.js";
import { pressedAndReleased, resolveSource, type DeviceSet } from "./binding-resolver.js";

/**
 * `unseen`: down, and no frame saw the press yet. `tapped`: the same, and already up.
 * `over`: up now, the next frame ends the lock.
 */
type Lock = "unseen" | "tapped" | "held" | "over";
export type RebindLocks = Map<BindingEntry, Lock>;

/** The keys and buttons of a composite, none for another source. */
function partsOf(source: BindingSource): string[] {
  // A context that opens can hold a source written by hand, with no `_type`.
  if (typeof source !== "object" || !source?._type?.startsWith("composite")) return [];
  const parts: unknown[] = Object.values(source);
  return parts.filter((part) => typeof part === "string");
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

/** Ends the locks whose source was released. Once per frame, before the bindings are read. */
export function endLocks(locks: RebindLocks, devices: DeviceSet, slot: number): void {
  for (const [entry, lock] of locks) {
    const down = isDown(entry.source, devices, slot);
    const again =
      (lock === "tapped" && down) || (lock === "held" && pressedAndReleased(entry.source, devices));
    // Released in a frame before, or pressed again: this frame reads the source.
    if (lock === "over" || again) locks.delete(entry);
    else locks.set(entry, down ? "held" : "over");
  }
}

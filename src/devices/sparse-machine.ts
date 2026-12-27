import type { ButtonStateMachine } from "./button-state-machine.js";

/**
 * `machine.update()` for keys that come and go (touch ids, virtual buttons): a key that is idle and
 * up is forgotten, and a frame with nothing to move allocates nothing. Apart from the machine, so a
 * build with no touch does not carry it.
 */
export function updateSparse<K extends string | number>(machine: ButtonStateMachine<K>): void {
  const { states, pendingDown, pendingUp, down } = machine;
  if (states.size === 0 && pendingDown.size === 0 && pendingUp.size === 0) return;
  machine.update();
  for (const [key, state] of states) {
    if (state === "idle" && !down.has(key)) states.delete(key);
  }
}

/**
 * Forget a press no frame has seen. Its release goes with it, unless a frame saw an earlier press
 * of the key: that release stays. `true` when nothing of the key is left to read.
 */
export function forgetUnseen<K extends string | number>(
  machine: ButtonStateMachine<K>,
  key: K,
): boolean {
  if (!machine.pendingDown.delete(key)) return false;
  const seen = machine.states.get(key);
  if (seen === "held" || seen === "justPressed") return false;
  machine.pendingUp.delete(key);
  return true;
}

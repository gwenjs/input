/**
 * What `@gwenjs/input` does on a scene change. Reached only when the build has scenes
 * (`__GWEN_SCENES__`): a game with no scene carries none of this module.
 */
import type { BindingEntry } from "../contexts/binding.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";

/**
 * True when the source of a button binding is down, after its processors and its AllOf gate.
 * The same reading as `PlayerInput._evaluateButtonBindings`, kept here so the frame path of a game
 * with no scene is unchanged.
 */
function rawPressed(player: PlayerInput, entry: BindingEntry, slot: number): boolean {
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
  for (const interaction of entry.interactions) {
    const keys: unknown = interaction.keys;
    if (interaction._type !== "allof" || !Array.isArray(keys)) continue;
    const chord: readonly unknown[] = keys;
    const all = chord.every((k) =>
      typeof k === "number"
        ? devices.gamepad.isButtonPressed(slot, k)
        : typeof k === "string" && devices.keyboard.isPressed(k),
    );
    if (!all) return false;
  }
  return true;
}

/**
 * The scene stack changed: every button binding whose source is down now (as of the last frame)
 * reads "not pressed", with no release edge, until its source is released once. Axis actions are
 * not locked. Every registered context is covered, active or not: the next scene may activate one.
 */
export function lockHeldActions(players: readonly PlayerInput[]): void {
  for (const player of players) {
    const slot = player._deviceAssignment.slot;
    const locked = (player._locked ??= new Set());
    // A lock whose source went up while its context was inactive is stale.
    for (const entry of locked) if (!rawPressed(player, entry, slot)) locked.delete(entry);
    const lock = (entry: BindingEntry): void => {
      if (entry.action.type !== "button" || !rawPressed(player, entry, slot)) return;
      locked.add(entry);
      // Fresh interaction state: no release edge, no Hold or Repeat carried over.
      player._interactionPipelines.delete(entry);
    };
    for (const ctx of player._context.getAllRegistered()) ctx.bindings.forEach(lock);
    for (const overrides of player._bindingOverrides.values()) overrides.forEach(lock);
  }
}

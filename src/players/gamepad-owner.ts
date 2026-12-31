/**
 * Whose a gamepad is (#123). A gamepad moves one player: the player of type `"gamepad"` that has its
 * slot, the one assigned last when there are two, else player 0 when it has this slot. The keyboard
 * and the mouse are of every player. Worked out when an assignment changes, not in each frame.
 */
import { conditionInputs, inputsOf } from "../contexts/inputs.js";
import type { BindingEntry } from "../contexts/binding.js";
import { sourceDown } from "./held-lock.js";
import { holdParts } from "./held-parts.js";
import type { PlayerInput } from "./player-input.js";
import { readContexts } from "./read-contexts.js";

// Set by `gwen()`. No define means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;
/** The slot of a player that reads no gamepad: no gamepad has it. */
const NONE = -1;

const readsGamepad = (entry: BindingEntry): boolean =>
  [...inputsOf(entry.source), ...conditionInputs(entry)].some((name) =>
    name.startsWith("gamepad:"),
  );

/**
 * The player reads the gamepad of `slot` from now on. The actions of the last one end with no edge,
 * and what is held is no press before it is released once.
 */
function give(player: PlayerInput, slot: number): void {
  const had = player._deviceAssignment.slot !== NONE;
  player._deviceAssignment = { ...player._assigned, slot };
  // Active or not, as for a scene change.
  const contexts = player._context.getAllRegistered();
  const usedIn = (name: string) => player._context.getEntriesOf(name, player._bindingOverrides);
  const used = contexts.flatMap(({ name }) => usedIn(name));
  // With the bindings that the player replaced: `resetBindings()` gives them back.
  const all = [...contexts.flatMap(({ bindings }) => bindings), ...used];
  const ended = new Set(all.filter(readsGamepad));
  // A key that waits for an action of the gamepad ends with it, and so does one that waits for this
  // key. Not while another key holds the action.
  const holds = readContexts(player)
    .flatMap(usedIn)
    .filter((entry) => player._interactionPipelines.get(entry)?._pressed);
  const ends = (id: string): boolean =>
    used.some((entry) => entry.action.id === id && ended.has(entry)) &&
    !holds.some((entry) => entry.action.id === id && !ended.has(entry));
  for (let size = had ? 0 : ended.size; size !== ended.size;) {
    size = ended.size;
    for (const entry of used)
      if (entry.interactions.some((i) => i._type === "chordedwith" && ends(i.actionId)))
        ended.add(entry);
  }
  for (const entry of ended) {
    // `Toggle` is off again, and `Smooth` starts from 0.
    player._interactionPipelines.delete(entry);
    player._processorPipelines.delete(entry);
    if (entry.action.type !== "button") continue;
    // The keys of a composite wait one by one. Then nothing of it is down.
    holdParts(player, entry);
    if (sourceDown(player, entry)) (player._locked ??= new Set()).add(entry);
  }
}

/** The gamepads of one engine, and the players that read them. */
export class GamepadOwners {
  /** The player assigned last is the first. */
  private order: readonly PlayerInput[];
  private changed = false;
  /** The conflicts told already, until they end. */
  private told = new Set<string>();

  constructor(private readonly players: readonly PlayerInput[]) {
    this.order = players;
    for (const player of players) player._gamepads = this;
    this.update();
  }

  /** The player that reads the gamepad of `slot`, plugged or not. */
  ownerOf(slot: number): PlayerInput | undefined {
    const has = (player: PlayerInput): boolean => player._assigned.slot === slot;
    const [first] = this.players;
    return (
      this.order.find((player) => player._assigned.type === "gamepad" && has(player)) ??
      (first && has(first) ? first : undefined)
    );
  }

  /** `player` has a new assignment. */
  assigned(player: PlayerInput): void {
    this.order = [player, ...this.order.filter((other) => other !== player)];
    this.changed = true;
    this.update();
  }

  private update(): void {
    for (const player of this.players) {
      const { slot } = player._assigned;
      const reads = this.ownerOf(slot) === player ? slot : NONE;
      if (reads !== player._deviceAssignment.slot) give(player, reads);
    }
  }

  /**
   * Dev builds: tells the players of type `"gamepad"` that have the slot of another one. Called by
   * the next frame, as two players that exchange their gamepads have one slot between the two calls.
   */
  tellShared(): void {
    if (!DEV || !this.changed) return;
    this.changed = false;
    const shared = new Set<string>();
    for (const player of this.players) {
      const { type, slot } = player._assigned;
      const owner = this.ownerOf(slot);
      if (type !== "gamepad" || owner === undefined || owner === player) continue;
      const message =
        `[@gwenjs/input] player ${owner.index} and player ${player.index} are both assigned to the gamepad of slot ${slot}: ` +
        `player ${owner.index} reads it, as the last one assigned, and player ${player.index} reads no gamepad. ` +
        `Give another slot to one of them with assignDevice("gamepad", slot).`;
      if (!this.told.has(message)) player._log?.warn(message);
      shared.add(message);
    }
    this.told = shared;
  }
}

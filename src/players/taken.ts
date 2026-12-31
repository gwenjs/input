/**
 * An active context takes each input that it binds from the active contexts of a lower priority
 * (#98): their bindings read it at rest. Computed when a context opens, closes or is suspended, and
 * when a binding changes. With one priority there is nothing here, and a frame does no work for it.
 */
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { inputsOf, isConditional } from "../contexts/inputs.js";
import { resolveSource } from "./binding-resolver.js";
import { readContexts } from "./held-lock.js";
import type { PlayerInput } from "./player-input.js";
import { lockChosen, pendingPress } from "./rebind-lock.js";

type Value = ReturnType<typeof resolveSource>;
/** No key has this code. */
const NO_KEY = "\0";

interface Lost {
  /** The inputs that a higher context takes from the binding. */
  readonly inputs: readonly string[];
  /** No frame has read the binding since they were computed. */
  fresh: boolean;
}
/** What each binding loses. A binding that loses nothing is not here. */
export type Taken = ReadonlyMap<BindingEntry, Lost>;

function compute(player: PlayerInput): Taken | undefined {
  const context = player._context;
  const names = readContexts(player);
  const priority = (name: string | undefined) => context.getPriorityOf(name ?? "");
  const from = new Map<BindingEntry, Lost>();
  const seen = new Set<BindingEntry>();
  const taken = new Set<string>();
  let level: BindingEntry[] = [];
  // From the highest. The bindings of one level take nothing from each other.
  names.forEach((name, i) => {
    for (const entry of context.getEntriesOf(name, player._bindingOverrides)) {
      // One binding object in two contexts is the one of the higher context.
      if (seen.has(entry)) continue;
      seen.add(entry);
      level.push(entry);
      const inputs = inputsOf(entry.source).filter((input) => taken.has(input));
      if (inputs.length > 0) from.set(entry, { inputs, fresh: true });
    }
    if (priority(names[i + 1]) === priority(name)) return;
    for (const entry of level) {
      // A binding with a condition takes nothing: its key would be lost with the condition not met.
      if (isConditional(entry)) continue;
      for (const input of inputsOf(entry.source)) taken.add(input);
    }
    level = [];
  });
  return from.size === 0 ? undefined : from;
}

/** The value of `source` with only the inputs that `reads` accepts. The others are at rest. */
function valueOf(
  player: PlayerInput,
  source: BindingSource,
  reads: (input: string) => boolean,
): Value {
  const slot = player._deviceAssignment.slot;
  // A saved composite can hold the numbers of gamepad buttons.
  const key = (code: string): string => (inputsOf(code).some(reads) ? code : NO_KEY);
  if (typeof source === "object" && source._type === "composite2d") {
    const { up, down, left, right } = source;
    const keys = { up: key(up), down: key(down), left: key(left), right: key(right) };
    return resolveSource({ _type: source._type, ...keys }, player._devices, slot);
  }
  if (typeof source === "object" && source._type === "composite1d") {
    const keys = { negative: key(source.negative), positive: key(source.positive) };
    return resolveSource({ _type: source._type, ...keys }, player._devices, slot);
  }
  const value = resolveSource(source, player._devices, slot);
  // A mouse move is one input with two values.
  const [x = "", y = x] = inputsOf(source);
  if (typeof value !== "object") return reads(x) && value;
  return { x: reads(x) ? value.x : 0, y: reads(y) ? value.y : 0 };
}

/**
 * The value of the source of `entry`, with what a higher context takes at rest. `undefined` when the
 * whole source is taken: nothing is left to read, and `Smooth` starts again from 0.
 */
export function readSource(player: PlayerInput, entry: BindingEntry): Value | undefined {
  const { source } = entry;
  const lost = player._taken?.get(entry)?.inputs;
  if (lost === undefined)
    return resolveSource(source, player._devices, player._deviceAssignment.slot);
  if (inputsOf(source).some((input) => !lost.includes(input)))
    return valueOf(player, source, (input) => !lost.includes(input));
  player._processorPipelines.delete(entry);
  return undefined;
}

/**
 * After the reading of a button binding. `true` in the first frame after a context took its
 * input: an action that ends there starts nothing.
 */
export function endsTaken(player: PlayerInput, entry: BindingEntry, pressed: boolean): boolean {
  const lost = player._taken?.get(entry);
  if (lost === undefined || !lost.fresh) return false;
  lost.fresh = false;
  return !pressed;
}

/**
 * Computes again what is taken. A button that comes back while it is down is locked: it is no press
 * until it is released once.
 *
 * @param keep - What is down is a press: a scene did it, with `lockHeldOnSceneChange: false`.
 */
export function updateTaken(player: PlayerInput, keep: boolean): void {
  const before = player._taken;
  const after = compute(player);
  const slot = player._deviceAssignment.slot;
  for (const [entry, { inputs }] of keep ? [] : (before ?? [])) {
    if (entry.action.type !== "button") continue;
    const back = inputs.filter((input) => !after?.get(entry)?.inputs.includes(input));
    // Another input of the source holds the action: it goes on.
    if (isDown(readSource(player, entry))) continue;
    // Down in the last frame, or since. One by one: two opposite keys give 0.
    const down = (input: string): boolean =>
      isDown(valueOf(player, entry.source, (other) => other === input)) ||
      pendingPress(input, player._devices) !== undefined;
    if (!back.some(down)) continue;
    // Keys and buttons, then a source with a value.
    lockChosen(player._chosen, entry, player._devices, slot);
    (player._locked ??= new Set()).add(entry);
  }
  player._taken = after;
}

const isDown = (value: Value | undefined): boolean =>
  typeof value === "object" ? value.x !== 0 || value.y !== 0 : Boolean(value);

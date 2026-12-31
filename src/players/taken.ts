/**
 * An active context takes each input that it binds from the active contexts of a lower priority
 * (#98): their bindings read it at rest. Computed when a context opens, closes or is suspended, and
 * when a binding changes. With one priority there is nothing here, and a frame does no work for it.
 */
import type { ActionRef, ActionType } from "../types.js";
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { conditionInputs, inputsOf, isComposite, isConditional } from "../contexts/inputs.js";
import { chordHeld, resolveSource } from "./binding-resolver.js";
import { holdBack } from "./held-parts.js";
import { KeptInputs } from "./kept-inputs.js";
import type { PlayerInput } from "./player-input.js";
import { readContexts } from "./read-contexts.js";
import { lockChosen, pendingPress } from "./rebind-lock.js";

type Value = ReturnType<typeof resolveSource>;
/** No key has this code. */
const NO_KEY = "\0";
const ALL_FREE: readonly string[] = [];

/** The bindings with a condition that can take an input. `ALWAYS`: one with no condition does. */
type Takers = readonly BindingEntry[];
const ALWAYS: Takers = [];

interface Lost {
  /** The inputs that are taken in each frame. */
  readonly always: readonly string[];
  /** Those that are taken now: `always`, and what a binding takes while its condition is met. */
  readonly taken: KeptInputs;
  /** The keys of its `AllOf`. */
  readonly chord: readonly string[];
  /** The inputs of the source that are down. `undefined` when no condition can give one back. */
  readonly down: KeptInputs | undefined;
  /** What is taken, as `readSource` saw it in this frame. */
  now: readonly string[];
  /** Reads the source without `now`. Made again when `now` changes. */
  read?: () => Value | undefined;
  /** What was taken in the last frame. */
  last: readonly string[];
  /** The inputs of the source that were down in the last frame. Written when there is `down`. */
  held: readonly string[];
}
export interface Taken {
  /** What each binding loses. A binding that loses nothing is not here. */
  readonly from: Map<BindingEntry, Lost>;
  /** The actions to read before each action. `undefined` when no `ChordedWith` can take a key. */
  readonly needs: ReadonlyMap<string, ReadonlySet<string>> | undefined;
}

/** The actions that the `ChordedWith` of a button binding name. */
const named = ({ action, interactions }: BindingEntry): string[] =>
  action.type === "button"
    ? interactions.flatMap((each) => (each._type === "chordedwith" ? [each.actionId] : []))
    : [];

function compute(player: PlayerInput): Taken | undefined {
  const context = player._context;
  const names = readContexts(player);
  const priority = (name: string | undefined) => context.getPriorityOf(name ?? "");
  const entriesOf = (name: string) => context.getEntriesOf(name, player._bindingOverrides);
  const bound = new Set(names.flatMap(entriesOf).map((entry) => entry.action.id));
  const from = new Map<BindingEntry, Lost>();
  const needs = new Map<string, Set<string>>();
  // The same for the condition of one binding only.
  const conditions = new Map<BindingEntry, Set<string>>();
  const met = (taker: BindingEntry): boolean => conditionsMet(player, taker);
  let ordered = false;
  const seen = new Set<BindingEntry>();
  const takers = new Map<string, Takers>();
  let level: BindingEntry[] = [];
  // From the highest. The bindings of one level take nothing from each other.
  names.forEach((name, i) => {
    for (const entry of entriesOf(name)) {
      // One binding object in two contexts is the one of the higher context.
      if (seen.has(entry)) continue;
      seen.add(entry);
      level.push(entry);
      const always: string[] = [];
      const when = new Map<string, Takers>();
      const own = new Set(named(entry));
      const chord = conditionInputs(entry);
      const first = new Set([...(needs.get(entry.action.id) ?? []), ...own]);
      for (const input of [...inputsOf(entry.source), ...chord]) {
        const above = takers.get(input);
        if (above === ALWAYS) always.push(input);
        else if (above !== undefined) when.set(input, above);
        for (const taker of above ?? [])
          for (const id of conditions.get(taker) ?? []) {
            first.add(id);
            if (chord.includes(input)) own.add(id);
            ordered = true;
          }
      }
      conditions.set(entry, own);
      if (first.size > 0) needs.set(entry.action.id, first);
      if (always.length + when.size === 0) continue;
      const { last = [], held = [] } = player._taken?.from.get(entry) ?? {};
      const taken = new KeptInputs(
        always,
        [...when].map(([input, above]) => [input, () => above.some(met)]),
      );
      const down = when.size > 0 ? sourceDown(player, entry.source) : undefined;
      from.set(entry, { always, taken, chord, down, now: always, last, held });
    }
    if (priority(names[i + 1]) === priority(name)) return;
    for (const entry of level) {
      // The action that it names is in no context that is read: its condition is never met.
      if (!named(entry).every((id) => bound.has(id))) continue;
      for (const input of inputsOf(entry.source)) {
        const above = takers.get(input);
        if (!isConditional(entry)) takers.set(input, ALWAYS);
        else if (above !== ALWAYS) takers.set(input, [...(above ?? []), entry]);
      }
    }
    level = [];
  });
  return from.size === 0 ? undefined : { from, needs: ordered ? needs : undefined };
}

/** Each action once, after the actions that it needs. */
export function inOrder(
  actions: ReadonlyMap<string, ActionRef<ActionType>>,
  needs: ReadonlyMap<string, ReadonlySet<string>>,
): Set<ActionRef<ActionType>> {
  const order = new Set<ActionRef<ActionType>>();
  const left = new Map(actions);
  const add = (id: string): void => {
    const ref = left.get(id);
    if (ref === undefined || !left.delete(id)) return;
    needs.get(id)?.forEach(add);
    order.add(ref);
  };
  for (const id of actions.keys()) add(id);
  return order;
}

/** `true` when the `AllOf` and the `ChordedWith` of `entry` are met now, as its context reads them. */
function conditionsMet(player: PlayerInput, entry: BindingEntry): boolean {
  const lost = player._taken?.from.get(entry);
  if (lost !== undefined && share(lost.chord, lost.taken.now())) return false;
  const slot = player._deviceAssignment.slot;
  // No closure: asked in each frame.
  for (const interaction of entry.interactions) {
    if (!chordHeld(interaction, player._devices, slot)) return false;
    if (interaction._type !== "chordedwith") continue;
    const state = player._currentStates.get(interaction.actionId);
    if (!(interaction.condition === "isPressed" ? state?.isPressed : state?.isJustTriggered))
      return false;
  }
  return true;
}

/** `true` when one of `inputs` is in `taken`. No closure either. */
function share(inputs: readonly string[], taken: readonly string[]): boolean {
  for (const input of inputs) if (taken.includes(input)) return true;
  return false;
}

/** The inputs that a higher context takes from `entry` now. */
const takenNow = (player: PlayerInput, entry: BindingEntry): readonly string[] =>
  player._taken?.from.get(entry)?.taken.now() ?? ALL_FREE;

/** The inputs of `entry` that wait for their release: see `held-parts.ts`. */
const waitingIn = (player: PlayerInput, entry: BindingEntry): readonly string[] =>
  [...(player._parts?.get(entry)?.keys() ?? [])].flatMap((part) => inputsOf(part));

/** Reads `source` with only the inputs that `reads` accepts. The others are at rest. */
function readerOf(
  player: PlayerInput,
  source: BindingSource,
  reads: (input: string) => boolean,
): () => Value {
  const reader = (from: BindingSource) => (): Value =>
    resolveSource(from, player._devices, player._deviceAssignment.slot);
  // A saved composite can hold the numbers of gamepad buttons.
  const key = (code: string): string => (inputsOf(code).some(reads) ? code : NO_KEY);
  if (typeof source === "object" && source._type === "composite2d") {
    const { up, down, left, right } = source;
    const keys = { up: key(up), down: key(down), left: key(left), right: key(right) };
    return reader({ _type: source._type, ...keys });
  }
  if (typeof source === "object" && source._type === "composite1d") {
    const keys = { negative: key(source.negative), positive: key(source.positive) };
    return reader({ _type: source._type, ...keys });
  }
  const whole = reader(source);
  // A mouse move is one input with two values.
  const [x = "", y = x] = inputsOf(source);
  const [readsX, readsY] = [reads(x), reads(y)];
  return () => {
    const value = whole();
    if (typeof value !== "object") return readsX && value;
    return { x: readsX ? value.x : 0, y: readsY ? value.y : 0 };
  };
}

/**
 * The value of the source of `entry`, with what a higher context takes at rest, and the keys that
 * wait for their release (`held-parts.ts`). `undefined` when nothing is left to read, the whole
 * source or a key of its `AllOf`: `Smooth` starts again from 0.
 */
export function readSource(player: PlayerInput, entry: BindingEntry): Value | undefined {
  const value = readFree(player, entry);
  if (value === undefined || !player._parts?.has(entry)) return value;
  const rest = [...takenNow(player, entry), ...waitingIn(player, entry)];
  return readerOf(player, entry.source, (input) => !rest.includes(input))();
}

function readFree(player: PlayerInput, entry: BindingEntry): Value | undefined {
  const lost = player._taken?.from.get(entry);
  if (lost === undefined)
    return resolveSource(entry.source, player._devices, player._deviceAssignment.slot);
  const now = lost.taken.now();
  if (lost.read === undefined || now !== lost.now) lost.read = restOf(player, entry, now);
  lost.now = now;
  return lost.read();
}

/** Reads what is left of `entry` without the inputs in `taken`. */
function restOf(
  player: PlayerInput,
  entry: BindingEntry,
  taken: readonly string[],
): () => Value | undefined {
  const { source } = entry;
  const free = (input: string): boolean => !taken.includes(input);
  if (inputsOf(source).some(free) && !share(conditionInputs(entry), taken))
    return readerOf(player, source, free);
  return () => {
    player._processorPipelines.get(entry)?.rest();
    return undefined;
  };
}

/**
 * The value of the source of `entry` for a lock. A composite is read without the keys that a higher
 * context takes: two opposite ones give 0. Another source is read whole: the lock waits for the
 * key, though another context has it.
 */
export function valueLeft(player: PlayerInput, entry: BindingEntry): Value {
  const { source } = entry;
  const taken = takenNow(player, entry);
  const free = (input: string): boolean => !taken.includes(input);
  if (taken.length > 0 && isComposite(source)) return readerOf(player, source, free)();
  return resolveSource(source, player._devices, player._deviceAssignment.slot);
}

/** `true` when the source of `entry` is down without the inputs in `taken` and those that wait. */
function isHeld(player: PlayerInput, entry: BindingEntry, taken: readonly string[]): boolean {
  if (share(conditionInputs(entry), taken)) return false;
  const rest = [...taken, ...waitingIn(player, entry)];
  return isDown(readerOf(player, entry.source, (input) => !rest.includes(input))());
}

/** The inputs of `source` that are down in the last frame. One by one: two opposite keys give 0. */
const sourceDown = (player: PlayerInput, source: BindingSource): KeptInputs =>
  new KeptInputs(
    [],
    inputsOf(source).map((input) => {
      const read = readerOf(player, source, (other) => other === input);
      return [input, () => isDown(read())];
    }),
  );

/** The inputs of `source` that are down in the last frame, or since. */
function inputsDown(player: PlayerInput, source: BindingSource): string[] {
  const inputs = inputsOf(source);
  const down = sourceDown(player, source).now();
  // The name of a button on the screen is not its source.
  const pressed = (input: string): boolean =>
    pendingPress(inputs.length === 1 ? source : input, player._devices) !== undefined;
  return inputs.filter((input) => down.includes(input) || pressed(input));
}

/**
 * The inputs in `before` were taken from a button binding, and those in `now` are. One that comes
 * back while it is down is locked: it is no press until it is released once.
 *
 * @param held - The inputs of the source that are down, and were before they came back.
 */
function giveBack(
  player: PlayerInput,
  entry: BindingEntry,
  before: readonly string[],
  now: readonly string[],
  held: readonly string[],
): void {
  const back = before.filter((input) => !now.includes(input));
  const more = now.some((input) => !before.includes(input));
  // Read down by the last frame, or down now: two contexts can change before the next frame.
  const wasDown = player._interactionPipelines.get(entry)?._down === true;
  // `endHeldLocks` can see two opposite keys as up, and end the lock of a key that is down.
  const waits = player._locked?.has(entry) || player._chosen.get(entry) === "over";
  const goesOn = !waits && (wasDown || isHeld(player, entry, before));
  // Another input of the source holds the action: it goes on. A key that comes back can be opposite
  // to it: it waits alone (#156).
  if (goesOn && (back.length === 0 || isHeld(player, entry, [...before, ...now])))
    return holdBack(
      player,
      entry,
      held.filter((input) => back.includes(input)),
    );
  const { _devices: devices, _deviceAssignment: assigned } = player;
  const down = (key: string | number): boolean =>
    resolveSource(key, devices, assigned.slot) === true || pendingPress(key, devices) !== undefined;
  const free = held.filter((input) => !now.includes(input));
  // A key of its `AllOf` comes back: the action would start with what is held.
  const starts =
    conditionInputs(entry).some((input) => back.includes(input)) &&
    entry.interactions.every(
      (each) => each._type !== "allof" || !Array.isArray(each.keys) || each.keys.every(down),
    );
  const comes = free.some((input) => starts || back.includes(input));
  // Two opposite keys gave 0, and one of them is taken: the other one is down, and is no press.
  const left = more && free.length > 0 && isHeld(player, entry, now);
  if (!comes && !left) return;
  // Keys and buttons, then a source with a value. With `left` only, no lock for the key that is
  // taken: another context has it.
  if (comes) lockChosen(player._chosen, entry, devices, assigned.slot);
  (player._locked ??= new Set()).add(entry);
}

/**
 * Before the reading of a button binding. `true` in the frame where a context takes one of its
 * inputs: an action that ends there starts nothing.
 */
export function takesMore(player: PlayerInput, entry: BindingEntry): boolean {
  const lost = player._taken?.from.get(entry);
  if (lost === undefined) return false;
  const { last, held } = lost;
  const now = lost.taken.now();
  if (lost.down) lost.held = lost.down.now();
  // The same list: nothing was taken or given back in this frame.
  return now !== last && changeTaken(player, entry, lost, now, held);
}

/** The inputs that are taken changed. `true` when a context takes one more. */
function changeTaken(
  player: PlayerInput,
  entry: BindingEntry,
  lost: Lost,
  now: readonly string[],
  held: readonly string[],
): boolean {
  const { last } = lost;
  lost.last = now;
  // What went down in this frame is a new press.
  const both = lost.held.filter((input) => held.includes(input));
  if (lost.down) giveBack(player, entry, last, now, both);
  return now.some((input) => !last.includes(input));
}

/**
 * Computes again what is taken, and gives back the rest.
 *
 * @param keep - What is down is a press: a scene did it, with `lockHeldOnSceneChange: false`.
 */
export function updateTaken(player: PlayerInput, keep: boolean): void {
  const before = [...(player._taken?.from ?? [])].map(
    ([entry, { always }]) => [entry, takenNow(player, entry), always] as const,
  );
  player._taken = compute(player);
  player._plan = undefined;
  const known = new Set(before.map(([entry]) => entry));
  for (const entry of player._taken?.from.keys() ?? [])
    // No frame wrote its `held` either.
    if (!known.has(entry)) before.push([entry, ALL_FREE, inputsOf(entry.source)]);
  for (const [entry, taken, always] of before) {
    const now = takenNow(player, entry);
    const down = inputsDown(player, entry.source);
    if (!keep && entry.action.type === "button") giveBack(player, entry, taken, now, down);
    const lost = player._taken?.from.get(entry);
    if (lost === undefined) continue;
    lost.last = lost.last.filter((input) => now.includes(input));
    // No frame writes `held` for what is always taken: a condition can give it back in the next one.
    lost.held = inputsOf(entry.source).filter((input) =>
      (always.includes(input) ? down : lost.held).includes(input),
    );
  }
}

const isDown = (value: Value | undefined): boolean =>
  typeof value === "object" ? value.x !== 0 || value.y !== 0 : Boolean(value);

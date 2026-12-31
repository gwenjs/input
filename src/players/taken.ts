/**
 * An active context takes each input that it binds from the active contexts of a lower priority
 * (#98): their bindings read it at rest. Computed when a context opens, closes or is suspended, and
 * when a binding changes. With one priority there is nothing here, and a frame does no work for it.
 */
import type { ActionRef, ActionType } from "../types.js";
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { conditionInputs, inputsOf, isConditional } from "../contexts/inputs.js";
import { chordHeld, resolveSource } from "./binding-resolver.js";
import { readContexts } from "./held-lock.js";
import type { PlayerInput } from "./player-input.js";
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
  /** Those that are taken while the condition of one of these bindings is met. */
  readonly when: ReadonlyMap<string, Takers>;
  /** What is taken, as `readSource` saw it in this frame. */
  now: readonly string[];
  /** What was taken in the last frame. */
  last: readonly string[];
  /** The inputs of the source that were down in the last frame. Written when `when` has some. */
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
      from.set(entry, { always, when, now: always, last, held });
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
  const taken = takenNow(player, entry);
  if (conditionInputs(entry).some((input) => taken.includes(input))) return false;
  return entry.interactions.every((interaction) => {
    if (interaction._type !== "chordedwith")
      return chordHeld(interaction, player._devices, player._deviceAssignment.slot);
    const state = player._currentStates.get(interaction.actionId);
    const met = interaction.condition === "isPressed" ? state?.isPressed : state?.isJustTriggered;
    return met === true;
  });
}

/** The inputs that a higher context takes from `entry` now. */
function takenNow(player: PlayerInput, entry: BindingEntry): readonly string[] {
  const lost = player._taken?.from.get(entry);
  if (lost === undefined || lost.when.size === 0) return lost?.always ?? ALL_FREE;
  const now = [...lost.when].filter(([, takers]) => takers.some((t) => conditionsMet(player, t)));
  return [...lost.always, ...now.map(([input]) => input)];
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
 * The value of the source of `entry`, with what a higher context takes at rest. `undefined` when
 * nothing is left to read, the whole source or a key of its `AllOf`: `Smooth` starts again from 0.
 */
export function readSource(player: PlayerInput, entry: BindingEntry): Value | undefined {
  const lost = player._taken?.from.get(entry);
  if (lost === undefined)
    return resolveSource(entry.source, player._devices, player._deviceAssignment.slot);
  return readRest(player, entry, (lost.now = takenNow(player, entry)));
}

/** Apart: the closure below costs memory at each call of its function, used or not. */
function readRest(
  player: PlayerInput,
  entry: BindingEntry,
  taken: readonly string[],
): Value | undefined {
  const { source } = entry;
  const free = (input: string): boolean => !taken.includes(input);
  if (inputsOf(source).some(free) && conditionInputs(entry).every(free))
    return valueOf(player, source, free);
  player._processorPipelines.delete(entry);
  return undefined;
}

/** `true` when the source of `entry` is down without the inputs in `taken`. */
function isHeld(player: PlayerInput, entry: BindingEntry, taken: readonly string[]): boolean {
  if (conditionInputs(entry).some((input) => taken.includes(input))) return false;
  const value = valueOf(player, entry.source, (input) => !taken.includes(input));
  return isDown(value);
}

/** The inputs of the source of `entry` that are down in the last frame, or since with `pending`. */
function inputsDown(player: PlayerInput, entry: BindingEntry, pending: boolean): string[] {
  const { source } = entry;
  const inputs = inputsOf(source);
  // The name of a button on the screen is not its source.
  const pressed = (input: string): boolean =>
    pendingPress(inputs.length === 1 ? source : input, player._devices) !== undefined;
  // One by one: two opposite keys give 0.
  return inputs.filter(
    (input) =>
      isDown(valueOf(player, source, (other) => other === input)) || (pending && pressed(input)),
  );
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
  // Another input of the source holds the action: it goes on.
  if (back.length === 0 || isHeld(player, entry, [...before, ...now])) return;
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
  if (!free.some((input) => starts || back.includes(input))) return;
  // Keys and buttons, then a source with a value.
  lockChosen(player._chosen, entry, devices, assigned.slot);
  (player._locked ??= new Set()).add(entry);
}

/**
 * After the reading of a button binding. `true` in the frame where a context takes one of its
 * inputs: an action that ends there starts nothing.
 */
export function endsTaken(player: PlayerInput, entry: BindingEntry, pressed: boolean): boolean {
  const lost = player._taken?.from.get(entry);
  if (lost === undefined) return false;
  // The same list: no condition gave another one in this frame.
  return lost.now !== lost.last && endsWith(player, entry, lost) && !pressed;
}

/** The list of what is taken is another one. `true` when a context takes one input more. */
function endsWith(player: PlayerInput, entry: BindingEntry, lost: Lost): boolean {
  const { now, last, held } = lost;
  lost.last = now;
  if (lost.when.size > 0) {
    lost.held = inputsDown(player, entry, false);
    // What went down in this frame is a new press.
    const both = lost.held.filter((input) => held.includes(input));
    giveBack(player, entry, last, now, both);
  }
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
  for (const [entry, taken, always] of before) {
    const now = takenNow(player, entry);
    const down = inputsDown(player, entry, true);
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

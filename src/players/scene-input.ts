/**
 * What `@gwenjs/input` does with scenes. Reached only when the build has scenes
 * (`__GWEN_SCENES__`): a game with no scene carries none of this module.
 *
 * - held-input lock on a scene change (actions, and with `"all"` raw keys and mouse buttons);
 * - a context activated from a scene belongs to that scene: released when the last scope that
 *   activated it ends, suspended while every owner is covered by a modal (`__GWEN_SCENE_STACK__`)
 *   or asleep (`__GWEN_SCENE_KEEPALIVE__`).
 */
import { getCurrentScope } from "@gwenjs/kit";
import type { GwenScopeState, IGwenScope } from "@gwenjs/schema";
import type { BindingEntry } from "../contexts/binding.js";
import type { ButtonStateMachine } from "../devices/button-state-machine.js";
import type { ActionRef, ActionType } from "../types.js";
import { resolveSource } from "./binding-resolver.js";
import type { PlayerInput } from "./player-input.js";

// Build flags set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENE_STACK = typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true;
const SCENE_KEEPALIVE =
  typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true;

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
        ? (devices.gamepad?.isButtonPressed(slot, k) ?? false)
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

/**
 * A key or button pressed and released since the last frame, with no frame to see it, is not a
 * press in the next scene. A key still down is kept: it is read by the next frame.
 */
export function dropUnseenTaps<TKey extends string | number>(
  machine: ButtonStateMachine<TKey>,
): void {
  for (const key of machine.pendingDown)
    if (!machine.down.has(key)) machine.pendingDown.delete(key);
}

/**
 * The raw side of the lock (`lockHeldOnSceneChange: "all"`): every key or button that is down, or
 * pressed since the last frame, reads idle (no release edge) until it is released once.
 */
export function lockHeldRaw<TKey extends string | number>(machine: ButtonStateMachine<TKey>): void {
  const locked = (machine._rawLocked ??= new Set());
  for (const [key, state] of machine.states) {
    if (state !== "justPressed" && state !== "held") continue;
    machine.states.set(key, "idle");
  }
  // A tap of this frame is not a press in the next scene.
  machine.both.clear();
  // Down now, seen by a frame or not. A key pressed and released since the last frame is up.
  for (const key of machine.down) locked.add(key);
  machine.pendingDown.clear();
  machine.pendingUp.clear();
}

/** Who keeps one context active. */
export interface ContextOwners {
  /** Active before any owner, or activated outside any scene: no scene releases or suspends it. */
  global: boolean;
  /** Each scene-owned scope that activated it, with the function that stops its state listener. */
  readonly scopes: Map<IGwenScope, () => void>;
}

const noop = (): void => {};

/** A scope in this state reads no input. `dormant` (a paused scope, a pooled actor) is not. */
function halted(state: GwenScopeState): boolean {
  return (SCENE_STACK && state === "covered") || (SCENE_KEEPALIVE && state === "asleep");
}

/** Recomputes whether `name` is suspended: owned by scopes only, and every owner halted. */
function refresh(player: PlayerInput, name: string): void {
  const own = player._owners?.get(name);
  let suspended = own !== undefined && !own.global && own.scopes.size > 0;
  if (own !== undefined) for (const scope of own.scopes.keys()) suspended &&= halted(scope.state);
  const set = player._suspended;
  if (suspended) (player._suspended = set ?? new Set()).add(name);
  else if (set !== undefined && set.delete(name) && set.size === 0) player._suspended = undefined;
}

/**
 * `activateContext` in a game with scenes: activates `name`, and records the calling scope as an
 * owner when it belongs to a scene (a scene scope, or a scope a scene owns: `onEnter`, an actor, a
 * system). Called anywhere else, the activation is global: nothing releases or suspends it.
 */
export function activateOwned(player: PlayerInput, name: string): void {
  const wasActive = player._context.activeContextNames.includes(name);
  player._context.activate(name);
  const owners = (player._owners ??= new Map());
  let own = owners.get(name);
  if (own === undefined) {
    // Active with no owner on record (a default context): nobody releases it.
    own = { global: wasActive, scopes: new Map() };
    owners.set(name, own);
  }
  const scope = getCurrentScope();
  if (scope === null || (scope.meta.type !== "scene" && scope.owner === null)) own.global = true;
  else if (!own.scopes.has(scope)) {
    const listen = (): void => refresh(player, name);
    own.scopes.set(scope, SCENE_STACK || SCENE_KEEPALIVE ? scope.onStateChange(listen) : noop);
    scope.onCleanup(() => release(player, name, scope));
  }
  if (SCENE_STACK || SCENE_KEEPALIVE) refresh(player, name);
}

/** The scope that activated `name` ended. The last owner out deactivates the context. */
function release(player: PlayerInput, name: string, scope: IGwenScope): void {
  const own = player._owners?.get(name);
  const stop = own?.scopes.get(scope);
  if (own === undefined || stop === undefined) return;
  stop();
  own.scopes.delete(scope);
  if (own.global || own.scopes.size > 0) {
    if (SCENE_STACK || SCENE_KEEPALIVE) refresh(player, name);
    return;
  }
  player.deactivateContext(name);
}

/** `deactivateContext` in a game with scenes: nobody owns `name` any more. */
export function forgetOwners(player: PlayerInput, name: string): void {
  const own = player._owners?.get(name);
  if (own === undefined) return;
  for (const stop of own.scopes.values()) stop();
  player._owners?.delete(name);
  if (SCENE_STACK || SCENE_KEEPALIVE) refresh(player, name);
}

/** The bindings of `ref` with overrides applied, without those of the suspended contexts. */
export function liveBindings(
  player: PlayerInput,
  ref: ActionRef<ActionType>,
  suspended: ReadonlySet<string>,
): BindingEntry[] {
  const dead = new Set<BindingEntry>();
  for (const ctx of player._context.getAllRegistered()) {
    if (suspended.has(ctx.name)) for (const entry of ctx.bindings) dead.add(entry);
  }
  // An override is keyed by the index among the bindings of every active context.
  const overrides = player._bindingOverrides.get(ref.id);
  const live: BindingEntry[] = [];
  player._context.getBindingsForAction(ref).forEach((entry, idx) => {
    if (!dead.has(entry)) live.push(overrides?.get(idx) ?? entry);
  });
  return live;
}

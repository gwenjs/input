import type { InputContext } from "../contexts/input-context.js";
import type { BindingEntry, BindingSource } from "../contexts/binding.js";
import { isComposite } from "../contexts/inputs.js";
import { mouseButtonSource } from "../contexts/mouse-sources.js";
import { sourceName } from "../contexts/source-name.js";
import { brokenSource, sourceRefusal } from "../contexts/two-axis.js";
import { AxisSum, isAmount } from "./axis-sum.js";
import type { ActionRef, ActionType, ActionState } from "../types.js";
import { ProcessorPipeline } from "../processors/pipeline.js";
import {
  InteractionPipeline,
  type InteractionResult,
  restResult,
} from "../interactions/pipeline.js";
import {
  chordHeld,
  isPulse,
  pressedAndReleased,
  type DeviceSet,
  type DeviceAssignment,
  type DeviceType,
} from "./binding-resolver.js";
import type { BindingImportIssue, BindingsSnapshot } from "./bindings-snapshot.js";
import { bindingsOf, changesSince, settleBindings, type Changed } from "./changed-bindings.js";
import { changedBetween } from "./composite-press.js";
import { type FramePlan, planOf } from "./frame-plan.js";
import { FrameStates } from "./frame-states.js";
import type { GamepadOwners } from "./gamepad-owner.js";
import { endHeldLocks, isPress, lockHeld, openAtRest } from "./held-lock.js";
import { endHeldParts, type HeldParts } from "./held-parts.js";
import { readContexts } from "./read-contexts.js";
import { endLocks, type RebindLocks } from "./rebind-lock.js";
import { activateOwned, forgetOwners, opensWithScene, type ContextOwners } from "./scene-input.js";
import {
  chordEnded,
  endedByContext,
  readSource,
  takeInFrame,
  type Taken,
  updateTaken,
} from "./taken.js";

// Build flags set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENES = typeof __GWEN_SCENES__ !== "undefined" ? __GWEN_SCENES__ : true;

// ─── Logger ───────────────────────────────────────────────────────────────────

/**
 * Minimal logger interface used by `PlayerInput` and `InputService`.
 * Provided by the GWEN engine via `engine.logger.child()`.
 * @internal
 */
export interface InputLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  debug(msg: string, meta?: Record<string, unknown>): void;
}

// ─── Internal state shapes ────────────────────────────────────────────────────

// Used one axis action after the other, and empty between two: a frame makes no new object.
const PROCESSED = new AxisSum();
const RAW = new AxisSum();

/** The result of each binding of one button action: the next action writes them again. */
const RESULTS: InteractionResult[] = [];

const point = () => ({ x: 0, y: 0 });

// ─── Accessibility types ──────────────────────────────────────────────────────

/**
 * A single remappable action, as returned by `PlayerInput.getRemappableActions()`.
 * Suitable for populating an accessibility or settings rebinding UI.
 */
export interface RemappableAction {
  /** Human-readable action name (from `ActionRef.name`). */
  name: string;
  /** Action type: `'button'`, `'axis1d'`, or `'axis2d'`. */
  type: ActionType;
  /** All bindings of this action, in the order of the declared contexts, active or not. */
  bindings: Array<{
    /** The number to give to `rebind()` and `resetBinding()`. */
    index: number;
    /** The name of the context that declares the binding. */
    context: string;
    /** The raw input source (current effective source, override or default). */
    source: BindingSource;
    /** The name to show, e.g. `"Left Shift"`. A key can change its name after the start: read it again. */
    displayName: string;
    /** `true` if the user has overridden this binding from its default. */
    isOverridden: boolean;
  }>;
}

// ─── PlayerInput ─────────────────────────────────────────────────────────────

/**
 * Per-player input state manager.
 *
 * Manages a context stack, device assignment, per-frame action evaluation,
 * runtime rebinding, and binding snapshot import/export.
 *
 * @example
 * ```typescript
 * const p1 = usePlayer(0)
 * const jumpState = p1.action(Jump)  // ButtonActionState
 * ```
 */
export class PlayerInput {
  /** Zero-based player slot index. */
  readonly index: number;

  /** @internal */
  readonly _context: InputContext;
  /** @internal */
  _assigned: DeviceAssignment;
  /**
   * The same, with the slot -1 when this player reads no gamepad. Every reading takes this slot.
   * Written by `gamepad-owner.ts`.
   * @internal
   */
  _deviceAssignment: DeviceAssignment;
  /** @internal Absent when the build cut the gamepad, and with no plugin. */
  declare _gamepads: GamepadOwners | undefined;
  /** @internal */
  readonly _devices: DeviceSet;

  /** @internal Per-BindingEntry processor pipelines (GC-friendly: entries removed on rebind). */
  readonly _processorPipelines = new WeakMap<BindingEntry, ProcessorPipeline>();
  /** Per-BindingEntry interaction pipelines. */
  /** @internal */
  readonly _interactionPipelines = new WeakMap<BindingEntry, InteractionPipeline>();

  /** Binding overrides: action.id → (number of the binding, in `getDeclaredBindings()` → its entry). */
  /** @internal */
  readonly _bindingOverrides = new Map<string, Map<number, BindingEntry>>();

  /**
   * Bindings made by `rebind()`, or of a context that opened, whose source was down, until it is
   * released once.
   * @internal
   */
  readonly _chosen: RebindLocks = new Map();

  /** @internal Latest button action results keyed by ActionRef.id. */
  readonly _currentStates = new FrameStates(restResult);

  /** Latest axis1d values keyed by ActionRef.id. */
  private readonly _axis1dStates = new FrameStates(() => ({ value: 0, rawValue: 0 }));

  /** Latest axis2d values keyed by ActionRef.id. */
  private readonly _axis2dStates = new FrameStates(() => ({ value: point(), rawValue: point() }));

  /** What a `ChordedWith` asks. Made once: a closure in the frame is garbage. */
  private readonly _stateOf = (id: string): InteractionResult | null =>
    this._currentStates.get(id) ?? null;

  /**
   * When `InputPlayback` is active this map overrides live device states.
   * `action()` reads from here first; null means live input is used.
   * @internal
   */
  _playbackStates: Map<string, ActionState<ActionType>> | null = null;

  /** Optional callback fired after any binding change. */
  private readonly _onBindingsChanged: ((snapshot: BindingsSnapshot) => void) | undefined;

  /**
   * Named accessibility profiles (BindingsSnapshot presets) available to this player.
   * Set by the plugin on construction.
   * @internal
   */
  _accessibilityProfiles: Record<string, BindingsSnapshot> = {};

  /**
   * Called by the plugin to emit the `input:contextActivated` engine hook.
   * @internal
   */
  _onHookContextActivated: ((name: string, priority: number) => void) | undefined;

  /**
   * Called by the plugin to emit the `input:contextDeactivated` engine hook.
   * @internal
   */
  _onHookContextDeactivated: ((name: string) => void) | undefined;

  /**
   * Called by the plugin to emit the `input:bindingChanged` engine hook.
   * @internal
   */
  _onHookBindingChanged: ((action: string, bindingIndex: number) => void) | undefined;

  /** Resolve function for an in-progress `captureNextInput` call. */
  private _captureResolve: ((source: BindingSource | null) => void) | null = null;
  /** The player chose the right button, and holds it since. */
  private _choseRight = false;
  /** @internal The player chooses an input now, or still holds the right button just chosen. */
  get _capturing(): boolean {
    return this._captureResolve !== null || this._choseRight;
  }
  /** Remaining milliseconds until `captureNextInput` times out. */
  private _captureTimeoutMs: number | null = null;

  /**
   * Logger instance provided by the plugin. No-op when not set.
   * @internal
   */
  _log: InputLogger | null = null;

  /**
   * Button bindings that read "not pressed" until their source is released once. Written by
   * `held-lock.ts` when a context opens, and by `scene-input.ts` on a scene change. Declared only:
   * no field is emitted before the first lock.
   * @internal
   */
  declare _locked: Set<BindingEntry> | undefined;

  /**
   * The keys of a composite that read at rest until they are released once: see `held-parts.ts`.
   * Declared only, like `_locked`.
   * @internal
   */
  declare _parts: Map<BindingEntry, HeldParts> | undefined;

  /** @internal The keys that the last frame counted, once a context changes: see `taken.ts`. */
  declare _counted: Map<BindingEntry, readonly string[]> | undefined;

  /**
   * Who keeps each context active (scene scopes, or global). Written by `scene-input.ts`.
   * Declared only, like `_locked`.
   * @internal
   */
  declare _owners: Map<string, ContextOwners> | undefined;

  /**
   * Contexts whose every owner is covered or asleep: their bindings are left out of the frame.
   * `undefined` when there is none. Declared only, like `_locked`.
   * @internal
   */
  declare _suspended: Set<string> | undefined;

  /**
   * With `lockHeldOnSceneChange: false`, the scenes that entered. Declared only, like `_locked`.
   * @internal
   */
  declare _entered: ReadonlySet<string> | undefined;

  /**
   * What the contexts take from those below. `undefined` with one priority. Written by `taken.ts`.
   * Declared only, like `_locked`.
   * @internal
   */
  declare _taken: Taken | undefined;

  /** @internal What each frame reads, until a context or a binding changes. Written by `frame-plan.ts`. */
  declare _plan: FramePlan | undefined;

  constructor(
    index: number,
    context: InputContext,
    devices: DeviceSet,
    assignment: DeviceAssignment,
    onBindingsChanged?: (snapshot: BindingsSnapshot) => void,
  ) {
    this.index = index;
    this._context = context;
    this._devices = devices;
    this._deviceAssignment = this._assigned = assignment;
    this._onBindingsChanged = onBindingsChanged;
  }

  // ── Context management ──────────────────────────────────────────────────────

  /**
   * Activates a registered input context by name for this player.
   *
   * Called inside a scope that belongs to a scene (scene factory, `onEnter`, an actor or a system
   * of the scene), the scope owns the activation: the context is deactivated when the last scope
   * that activated it ends, and its actions read idle while every owner is covered by a modal or
   * asleep. Called outside any scene, it stays active until `deactivateContext`.
   *
   * A key or a button that is down when the context opens is not a press of its button actions: they
   * read rest until it is released once. An axis action reads its value at once, and `Smooth` starts
   * from 0.
   *
   * @param name - The context name as defined in `defineInputContext({ name })`.
   * @throws {Error} If the context was never registered.
   *
   * @example
   * ```typescript
   * player.activateContext('gameplay')
   * player.activateContext('ui-pause-menu')
   * ```
   */
  activateContext(name: string): void {
    try {
      const open = readContexts(this).includes(name);
      if (SCENES) activateOwned(this, name);
      else this._context.activate(name);
      const keep = SCENES ? opensWithScene(this) : false;
      if (!open && readContexts(this).includes(name)) openAtRest(this, name, keep);
      updateTaken(this, keep);
      this._onHookContextActivated?.(name, this._context.getPriorityOf(name) ?? 0);
    } catch (err) {
      this._log?.warn(`[@gwenjs/input] player ${this.index}: cannot activate context "${name}"`, {
        error: String(err),
      });
      throw err;
    }
  }

  /**
   * Deactivates an input context by name. No-op if not currently active. Its actions end: they
   * start at rest when the context opens again. What a `Toggle` turned on stays on.
   *
   * @param name - The context name to deactivate.
   *
   * @example
   * ```typescript
   * player.deactivateContext('ui-pause-menu')
   * ```
   */
  deactivateContext(name: string): void {
    this._close(name, false);
  }

  /** @internal `keep`: what is down is a press of the contexts below (`updateTaken`). */
  _close(name: string, keep: boolean): void {
    // First: a context that is suspended must not be read again while it closes.
    this._context.deactivate(name);
    if (SCENES) forgetOwners(this, name);
    updateTaken(this, keep);
    this._onHookContextDeactivated?.(name);
  }

  /**
   * Names of all currently active contexts in priority order (highest first).
   */
  get activeContexts(): readonly string[] {
    return this._context.activeContextNames;
  }

  // ── Device assignment ───────────────────────────────────────────────────────

  /**
   * Assigns a device to the player. A gamepad moves one player: the last one that is assigned to its
   * slot with the type `"gamepad"`, else player 0 when it has this slot. The keyboard and the mouse
   * are read by every player, whatever its type.
   *
   * A button of the gamepad that is held when it changes hands is not a press of the new player
   * before it is released once. The actions of the old player end with no edge, and a `Toggle` is off.
   *
   * @param type - Device type to assign.
   * @param slot - Gamepad slot (0–3).
   *
   * @example
   * ```typescript
   * // Two people with a gamepad each
   * usePlayer(0).assignDevice('gamepad', 0)
   * usePlayer(1).assignDevice('gamepad', 1)
   * ```
   */
  assignDevice(type: DeviceType, slot = 0): void {
    this._assigned = { type, slot };
    if (this._gamepads) this._gamepads.assigned(this);
    else this._deviceAssignment = this._assigned;
  }

  /**
   * What `assignDevice()` gave to the player. Two players can have the same slot here: one of them
   * reads the gamepad.
   */
  get assignedDevice(): DeviceAssignment {
    return this._assigned;
  }

  // ── Frame update ────────────────────────────────────────────────────────────

  /**
   * Evaluates all action bindings for this frame.
   * Called by the plugin in `engine:tick`, after all device `update()` calls.
   *
   * @param dt - Delta time in seconds since the last frame.
   * @internal
   */
  _updateFrame(dt: number): void {
    // First: a frame that ends a capture reads no binding, and can hold the release. What a
    // `ChordedWith` takes is read in the results of the last frame.
    endLocks(this);
    endHeldLocks(this);
    endHeldParts(this);

    this._choseRight &&= this._devices.mouse.buttons.down.has(2);
    // Tick captureNextInput timeout and scan for first just-pressed input
    if (this._captureResolve !== null) {
      // Scan keyboard. A key with no name (virtual keyboard) cannot be bound: every such key has it.
      const key = this._devices.keyboard.getJustPressedKeys().find((code) => code !== "");
      if (key !== undefined) {
        const resolve = this._captureResolve;
        this._captureResolve = null;
        this._captureTimeoutMs = null;
        resolve(key);
        return;
      }

      // Scan mouse buttons
      const justPressedBtns = this._devices.mouse.getJustPressedButtons();
      if (justPressedBtns.length > 0) {
        const resolve = this._captureResolve;
        this._captureResolve = null;
        this._captureTimeoutMs = null;
        this._choseRight ||= justPressedBtns[0] === 2;
        resolve(mouseButtonSource(justPressedBtns[0]));
        return;
      }

      // Scan the buttons of the gamepad of this player. A cut gamepad has none.
      const slot = this._deviceAssignment.slot;
      const gamepad = this._devices.gamepad;
      const btnCount = gamepad?.getButtonCount(slot) ?? 0;
      for (let b = 0; b < btnCount; b++) {
        if (gamepad?.isButtonJustPressed(slot, b)) {
          const resolve = this._captureResolve;
          this._captureResolve = null;
          this._captureTimeoutMs = null;
          resolve(b);
          return;
        }
      }

      // Tick timeout
      if (this._captureTimeoutMs !== null) {
        this._captureTimeoutMs -= dt * 1000;
        if (this._captureTimeoutMs <= 0) {
          const resolve = this._captureResolve;
          this._captureResolve = null;
          this._captureTimeoutMs = null;
          resolve(null);
          return;
        }
      }
    }

    // Clear previous frame results
    this._currentStates.clear();
    this._axis1dStates.clear();
    this._axis2dStates.clear();

    const slot = this._deviceAssignment.slot;

    // Every action, so that one of a closed context reads rest. The bindings of a closed context are
    // not read: `openAtRest` puts them back to rest.
    for (const { ref, bindings } of planOf(this)) {
      if (ref.type === "button") this._evaluateButtonBindings(ref, bindings, dt, slot);
      else if (ref.type === "axis1d") this._evaluateAxis1DBindings(ref, bindings);
      else this._evaluateAxis2DBindings(ref, bindings);
    }
    this._counted = undefined;
  }

  /**
   * Returns the current per-frame state for an action.
   * Must call `_updateFrame()` before reading action states each frame.
   *
   * @example
   * ```typescript
   * const { isJustTriggered } = player.action(Jump)
   * ```
   */
  action<T extends ActionType>(ref: ActionRef<T>): ActionState<T>;
  action(ref: ActionRef<ActionType>): ActionState<ActionType> {
    // Playback takes precedence over live device state.
    if (this._playbackStates !== null) {
      const ps = this._playbackStates.get(ref.id);
      // The recording knows an action by its name: another one of this name can have another type.
      if (ps?.type === ref.type) return ps;
    }

    if (ref.type === "button") {
      const r = this._currentStates.get(ref.id);
      return {
        type: "button",
        isPressed: r?.isPressed ?? false,
        isJustTriggered: r?.isJustTriggered ?? false,
        isJustReleased: r?.isJustReleased ?? false,
        holdTime: r?.holdTime ?? 0,
      };
    }

    if (ref.type === "axis1d") {
      const s = this._axis1dStates.get(ref.id);
      return {
        type: "axis1d",
        value: s?.value ?? 0,
        rawValue: s?.rawValue ?? 0,
      };
    }

    // axis2d
    const s = this._axis2dStates.get(ref.id);
    // Copies: the next frame writes these objects again.
    const value = { ...(s?.value ?? point()) };
    const rawValue = { ...(s?.rawValue ?? point()) };
    return {
      type: "axis2d",
      value,
      rawValue,
      magnitude: Math.sqrt(value.x ** 2 + value.y ** 2),
    };
  }

  // ── Rebinding ───────────────────────────────────────────────────────────────

  /**
   * Overrides a single binding for an action.
   *
   * The `bindingIndex` is the place of the binding among all those of the action, from 0, in the
   * order of the declared contexts, active or not. `getRemappableActions()` gives it.
   *
   * When the key, the button or the stick of `newSource` is held now, a button action does not read
   * it before it is released once: the press that chose the control is not a press of the action.
   * An axis action waits for a key too, and reads a stick at once.
   *
   * @param action - The action to rebind.
   * @param bindingIndex - Which binding to replace.
   * @param newSource - The new raw input source.
   * @returns `false` when nothing changed, with the reason in a warning: no such binding, or a
   *   source that cannot drive the action (`GamepadStick.Left` on an `axis1d` action).
   */
  rebind(action: ActionRef<ActionType>, bindingIndex: number, newSource: BindingSource): boolean {
    const bindings = this._context.getDeclaredBindings(action);
    const original = bindings[bindingIndex]?.entry;
    if (!original) {
      this._log?.warn(
        `[@gwenjs/input] player ${this.index}: rebind — bindingIndex ${bindingIndex} out of range for action "${action.name}" (${bindings.length} binding(s))`,
      );
      return false;
    }

    const newEntry: BindingEntry = { ...original, source: newSource };
    if (this._refused(`rebind — binding ${bindingIndex} of action "${action.name}"`, newEntry))
      return false;
    this._setOverride(action.id, bindingIndex, newEntry);
    lockHeld(this, newEntry);
    this._notifyBindingsChanged([[action.name, bindingIndex]]);
    return true;
  }

  /** `true` when the source cannot drive the action: the binding stays as it was, with a warning. */
  private _refused(binding: string, entry: BindingEntry): boolean {
    const why = sourceRefusal(entry);
    if (why === undefined) return false;
    this._log?.warn(`[@gwenjs/input] player ${this.index}: ${binding} not changed: ${why}`);
    return true;
  }

  /**
   * Removes a single binding override, restoring the default source.
   *
   * @param action - The action whose override to remove.
   * @param bindingIndex - The number given to `rebind()`.
   */
  resetBinding(action: ActionRef<ActionType>, bindingIndex: number): void {
    const overrides = this._bindingOverrides.get(action.id);
    if (!overrides) return;
    const before = bindingsOf(this);
    overrides.delete(bindingIndex);
    if (overrides.size === 0) this._bindingOverrides.delete(action.id);
    settleBindings(this, before);
    this._notifyBindingsChanged([[action.name, bindingIndex]]);
  }

  /**
   * Removes all binding overrides for this player, restoring all defaults.
   *
   * A key that is held then is not a press of the button action that gets it, until it is released
   * once. The same for `resetBinding()`, `importBindings()` and `activateAccessibilityProfile()`.
   *
   * @example
   * ```typescript
   * // Reset all custom bindings back to defaults
   * player.resetBindings()
   * ```
   */
  resetBindings(): void {
    const before = bindingsOf(this);
    this._bindingOverrides.clear();
    settleBindings(this, before);
    this._notifyBindingsChanged(changesSince(this, before));
  }

  // ── Input capture ───────────────────────────────────────────────────────────

  /**
   * Waits for the next input and returns its `BindingSource`.
   *
   * Scans keyboard, mouse buttons, and the gamepad that this player reads each frame.
   * Resolves with the first just-pressed source detected.
   * Resolves `null` if the timeout elapses without input.
   * A key with no name (virtual keyboard) is not a source: for "press any key", read
   * `keyboard.getJustPressedKeys()` of the input service, which sees it too. A key typed in a
   * text field is for the field, unless the field has `data-gwen-input="on"`.
   *
   * Useful for "press a button to rebind" UX flows.
   *
   * @param options.timeout - Milliseconds to wait. Default: 5000.
   *
   * @example
   * ```typescript
   * const source = await player.captureNextInput({ timeout: 3000 })
   * if (source !== null) player.rebind(Jump, 0, source)
   * ```
   */
  captureNextInput(options?: { timeout?: number }): Promise<BindingSource | null> {
    return new Promise((resolve) => {
      // If already capturing, cancel the previous request
      if (this._captureResolve) {
        this._log?.debug(
          `[@gwenjs/input] player ${this.index}: captureNextInput called while already capturing — cancelling previous`,
        );
        this._captureResolve(null);
      }
      this._captureResolve = resolve;
      this._captureTimeoutMs = options?.timeout ?? 5000;
    });
  }

  // ── Snapshot ────────────────────────────────────────────────────────────────

  /**
   * Returns a serializable snapshot of all current binding overrides.
   * Persist and pass back to `importBindings()` to restore later.
   */
  exportBindings(): BindingsSnapshot {
    const overrides: BindingsSnapshot["overrides"] = [];
    for (const indexMap of this._bindingOverrides.values()) {
      for (const [number, { action, source }] of indexMap) {
        const declared = this._context.getDeclaredBindings(action)[number];
        if (declared === undefined) continue;
        const { context, place } = declared;
        overrides.push({
          actionId: action.name,
          context,
          bindingIndex: place,
          newBinding: source,
        });
      }
    }
    return { version: 2, player: this.index, overrides };
  }

  /**
   * Applies a previously exported `BindingsSnapshot`, replacing all current overrides.
   * What the game does not have any more (an action, a context, a place) and a source that cannot
   * drive its action are left out, with a warning: the binding keeps its default, and the rest applies.
   *
   * @param snapshot - The snapshot to restore.
   * @returns What was left out, in the order of the file: `[]` when all applied. One item with no
   * action says that the file is refused as a whole, and no key changes.
   * @remarks An override says its action, its context and its place, and changes that binding only.
   */
  importBindings(snapshot: BindingsSnapshot): readonly BindingImportIssue[] {
    // Validate snapshot shape to guard against malformed or adversarial data
    // (e.g. from localStorage or network).
    const version: unknown = snapshot?.version;
    if (version !== 2 || !Array.isArray(snapshot.overrides)) {
      const unsupported = typeof version === "number" && version !== 2;
      let why = "invalid snapshot structure";
      if (unsupported) why = `version ${version} is not one that this game reads`;
      if (version === 1)
        why = "version 1 does not say the context of a binding, save the bindings again";
      this._log?.warn(`[@gwenjs/input] player ${this.index}: importBindings — ${why}, ignoring`);
      return [{ reason: unsupported ? "unsupported-version" : "not-a-snapshot" }];
    }

    const issues: BindingImportIssue[] = [];
    const before = bindingsOf(this);
    this._bindingOverrides.clear();

    // Build a name→ActionRef lookup from all registered contexts
    const actionsByName = new Map<string, ActionRef<ActionType>>();
    for (const ctx of this._context.getAllRegistered()) {
      for (const entry of ctx.bindings) {
        if (!actionsByName.has(entry.action.name)) {
          actionsByName.set(entry.action.name, entry.action);
        }
      }
    }

    for (const [place, override] of snapshot.overrides.entries()) {
      const given: Partial<typeof override> = override ?? {};
      const actionId = typeof given.actionId === "string" ? given.actionId : undefined;
      const context = typeof given.context === "string" ? given.context : undefined;
      const bindingIndex = typeof given.bindingIndex === "number" ? given.bindingIndex : undefined;
      if (actionId === undefined || context === undefined || bindingIndex === undefined) {
        const named = actionId === undefined ? "" : ` of action "${actionId}"`;
        this._log?.warn(
          `[@gwenjs/input] player ${this.index}: importBindings — malformed override entry ${place}${named}, skipping`,
        );
        issues.push({ reason: "incomplete-entry", actionId, context, bindingIndex });
        continue;
      }

      const entry = { actionId, context, bindingIndex };
      const actionRef = actionsByName.get(actionId);
      if (!actionRef) {
        this._log?.warn(
          `[@gwenjs/input] player ${this.index}: importBindings — entry ${place}: unknown action "${actionId}" in context "${context}", skipping`,
        );
        issues.push({ reason: "unknown-action", ...entry });
        continue;
      }

      const bindings = this._context.getDeclaredBindings(actionRef);
      const number = bindings.findIndex((b) => b.context === context && b.place === bindingIndex);
      const original = bindings[number]?.entry;
      if (!original) {
        this._log?.warn(
          `[@gwenjs/input] player ${this.index}: importBindings — no context "${context}" with a binding ${bindingIndex} of "${actionId}", skipping`,
        );
        issues.push({ reason: "unknown-binding", ...entry });
        continue;
      }

      const newEntry: BindingEntry = { ...original, source: override.newBinding };
      const where = `binding ${bindingIndex} of action "${actionId}" in context "${context}"`;
      if (this._refused(`importBindings — ${where}`, newEntry)) {
        const reason = brokenSource(newEntry.source) ? "unreadable-source" : "wrong-axes";
        issues.push({ reason, ...entry });
        continue;
      }
      this._setOverride(actionRef.id, number, newEntry);
    }

    settleBindings(this, before);
    this._notifyBindingsChanged(changesSince(this, before));
    return issues;
  }

  // ── Accessibility ───────────────────────────────────────────────────────────

  /**
   * Returns all actions registered across the player's contexts, active or not, with their
   * current binding sources and display names.
   *
   * Call it each time the menu opens: the browser tells the letters of the keys after the start.
   *
   * @returns An array of remappable actions in registration order.
   */
  getRemappableActions(): RemappableAction[] {
    const seen = new Set<string>();
    const result: RemappableAction[] = [];

    for (const ctx of this._context.getAllRegistered()) {
      for (const entry of ctx.bindings) {
        if (seen.has(entry.action.id)) continue;
        seen.add(entry.action.id);

        const allBindings = this._context.getDeclaredBindings(entry.action);
        const overrides = this._bindingOverrides.get(entry.action.id);

        result.push({
          name: entry.action.name,
          type: entry.action.type,
          bindings: allBindings.map(({ context, entry: declared }, index) => {
            const { source } = overrides?.get(index) ?? declared;
            return {
              index,
              context,
              source,
              displayName: sourceName(source, this._devices.keyboard.letters),
              isOverridden: overrides?.has(index) ?? false,
            };
          }),
        });
      }
    }

    return result;
  }

  /**
   * Applies a named accessibility profile to this player by calling `importBindings()`
   * with the profile's `BindingsSnapshot`.
   *
   * Profiles are registered via `InputPlugin({ accessibilityProfiles: { ... } })`.
   *
   * @param name - The profile name as registered in the plugin configuration.
   * @throws {Error} If the named profile is not registered.
   */
  activateAccessibilityProfile(name: string): void {
    const profile = this._accessibilityProfiles[name];
    if (!profile) {
      const msg =
        `[@gwenjs/input] Accessibility profile "${name}" is not registered. ` +
        `Add it to InputPlugin({ accessibilityProfiles: { "${name}": ... } }).`;
      this._log?.error(msg);
      throw new Error(msg);
    }
    this.importBindings(profile);
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private _setOverride(actionId: string, bindingIndex: number, entry: BindingEntry): void {
    let map = this._bindingOverrides.get(actionId);
    if (!map) {
      map = new Map();
      this._bindingOverrides.set(actionId, map);
    }
    map.set(bindingIndex, entry);
  }

  private _getOrCreatePP(entry: BindingEntry): ProcessorPipeline {
    let pp = this._processorPipelines.get(entry);
    if (!pp) {
      pp = new ProcessorPipeline();
      this._processorPipelines.set(entry, pp);
    }
    return pp;
  }

  private _getOrCreateIP(entry: BindingEntry): InteractionPipeline {
    let ip = this._interactionPipelines.get(entry);
    if (!ip) {
      ip = new InteractionPipeline(entry.interactions);
      this._interactionPipelines.set(entry, ip);
    }
    return ip;
  }

  private _evaluateButtonBindings(
    ref: ActionRef<ActionType>,
    bindings: readonly BindingEntry[],
    dt: number,
    slot: number,
  ): void {
    let bestResult: InteractionResult | null = null;
    let bestIsPulse = false;
    let tapResult: InteractionResult | null = null;
    let heldResult: InteractionResult | null = null;

    for (let place = 0; place < bindings.length; place += 1) {
      const entry = bindings[place];
      const pp = this._getOrCreatePP(entry);
      const ip = this._getOrCreateIP(entry);

      takeInFrame(this, entry);
      // Most frames have no `_counted`. `Smooth` leaves nothing of a key that the player holds.
      const byContext = this._counted && endedByContext(this, entry);
      if (byContext) pp.rest();
      const rawValue = readSource(this, entry);
      const processed = rawValue === undefined ? false : pp.process(rawValue, entry.processors);

      let rawPressed = isPress(processed);

      // The key went down and up between two frames: the binding reads both edges in this frame.
      let both =
        rawValue !== undefined &&
        (isComposite(entry.source)
          ? changedBetween(this, entry, rawValue, rawPressed)
          : pressedAndReleased(entry.source, this._devices));

      // AllOf: all specified keys must be held simultaneously
      for (const interaction of entry.interactions) {
        if (!chordHeld(interaction, this._devices, slot)) {
          rawPressed = false;
          both = false;
          break;
        }
      }

      // Chosen by a press that is still down.
      const chosen = this._chosen.has(entry);
      if (chosen) rawPressed = both = false;

      // Locked at a scene change, or when its context opened: "not pressed" until released once.
      const locked = this._locked?.has(entry);
      // `Smooth` starts from 0 when the lock ends: nothing is left of what was held.
      if (locked) pp.rest();
      // `endHeldLocks` ended it, if the source was let go: under a menu that takes the key too.
      if (locked) rawPressed = false;

      // Only what the last frame read as down can end. A short press of this frame is a press.
      const canEnd = !both && ip._canEnd;

      let result: InteractionResult;
      if (both) {
        // The edge that came first, then the one the key ended on. Both edges are kept.
        const first = ip.evaluate(!rawPressed, 0, this._stateOf);
        const last = ip.evaluate(rawPressed, dt, this._stateOf);
        result = {
          isPressed: last.isPressed,
          isJustTriggered: first.isJustTriggered || last.isJustTriggered,
          isJustReleased: first.isJustReleased || last.isJustReleased,
          holdTime: last.holdTime,
        };
      } else {
        // One object for each binding: two contexts can have one binding object.
        result = ip.evaluate(rawPressed, dt, this._stateOf, (RESULTS[place] ??= restResult()));
      }
      if (canEnd && !ip._canEnd && (byContext || chordEnded(this, entry))) {
        // A `Tap` or a `Release` that ends because a context took its key starts nothing, and it is
        // not the first press of a `DoubleTap`.
        ip.rest();
        result = { ...ip.evaluate(false, 0), isJustReleased: result.isJustReleased };
      }

      if (both) tapResult ??= result;
      else if (result.isPressed) heldResult ??= result;

      // Take the first active result; keep evaluating all to maintain pipeline state
      if (
        bestResult === null ||
        (!bestResult.isPressed &&
          !bestResult.isJustTriggered &&
          !bestResult.isJustReleased &&
          (result.isPressed || result.isJustTriggered || result.isJustReleased))
      ) {
        bestResult = result;
        bestIsPulse = isPulse(entry.source);
      }
    }

    // A tap of one binding while another is held: the action stays pressed, and the tap triggers.
    if (tapResult !== null && heldResult !== null) {
      bestResult = {
        ...heldResult,
        isJustTriggered: heldResult.isJustTriggered || tapResult.isJustTriggered,
      };
    }

    // A tap or a swipe that ended does not hide a binding that is still held. Two keys keep their
    // own rule: the first one to release reads released.
    if (bestIsPulse && heldResult !== null && bestResult !== null && !bestResult.isPressed)
      bestResult = heldResult;

    if (bestResult !== null) Object.assign(this._currentStates.write(ref.id), bestResult);
  }

  private _evaluateAxis1DBindings(
    ref: ActionRef<ActionType>,
    bindings: readonly BindingEntry[],
  ): void {
    RAW.start();
    PROCESSED.start();
    for (const entry of bindings) {
      if (this._chosen.has(entry)) continue;
      const pp = this._getOrCreatePP(entry);
      const rawValue = readSource(this, entry);
      if (rawValue === undefined) continue;
      const processed = pp.process(rawValue, entry.processors);
      const amount = isAmount(entry.source);

      RAW.addNumber(rawValue, amount);
      PROCESSED.addNumber(processed, amount);
    }

    const state = this._axis1dStates.write(ref.id);
    state.value = PROCESSED.number();
    state.rawValue = RAW.number();
  }

  private _evaluateAxis2DBindings(
    ref: ActionRef<ActionType>,
    bindings: readonly BindingEntry[],
  ): void {
    RAW.start();
    PROCESSED.start();
    for (const entry of bindings) {
      if (this._chosen.has(entry)) continue;
      const pp = this._getOrCreatePP(entry);
      const rawValue = readSource(this, entry);
      if (rawValue === undefined) continue;
      const processed = pp.process(rawValue, entry.processors);
      const amount = isAmount(entry.source);

      RAW.addPoint(rawValue, amount);
      PROCESSED.addPoint(processed, amount);
    }

    const state = this._axis2dStates.write(ref.id);
    PROCESSED.pointTo(state.value);
    RAW.pointTo(state.rawValue);
  }

  private _notifyBindingsChanged(changes: readonly Changed[]): void {
    updateTaken(this, false);
    this._onBindingsChanged?.(this.exportBindings());
    for (const [action, bindingIndex] of changes)
      this._onHookBindingChanged?.(action, bindingIndex);
  }

  // ── Recording / playback internals ──────────────────────────────────────────

  /**
   * Returns all binding entries across all registered contexts for this player.
   * @internal
   */
  _getAllContextBindings(): Array<{ contextName: string; binding: BindingEntry }> {
    const result: Array<{ contextName: string; binding: BindingEntry }> = [];
    for (const ctx of this._context.getAllRegistered()) {
      for (const entry of ctx.bindings) {
        result.push({ contextName: ctx.name, binding: entry });
      }
    }
    return result;
  }

  /**
   * Returns all action refs currently registered across all of this player's
   * input contexts, keyed by `ActionRef.id`.
   *
   * Used by `InputRecorder` and `InputPlayback` to enumerate actions without
   * accessing private context internals directly.
   *
   * @internal
   */
  _getRegisteredActionRefs(): Map<string, ActionRef<ActionType>> {
    const map = new Map<string, ActionRef<ActionType>>();
    for (const ctx of this._context.getAllRegistered()) {
      for (const entry of ctx.bindings) {
        map.set(entry.action.id, entry.action);
      }
    }
    return map;
  }

  /**
   * Returns the current pressed state for a button action. `false` if unknown.
   * @internal
   */
  _getButtonValue(id: string): boolean {
    return this._currentStates.get(id)?.isPressed ?? false;
  }

  /**
   * Returns `true` when the live input has just triggered a button action, also during a playback.
   * `false` if unknown.
   * @internal
   */
  _getButtonJustTriggered(id: string): boolean {
    return this._currentStates.get(id)?.isJustTriggered ?? false;
  }

  /**
   * Returns the current processed value for an axis1d action. `0` if unknown.
   * @internal
   */
  _getAxis1dValue(id: string): number {
    return this._axis1dStates.get(id)?.value ?? 0;
  }

  /**
   * Returns the current processed value for an axis2d action. `{x:0,y:0}` if unknown.
   * @internal
   */
  _getAxis2dValue(id: string): { x: number; y: number } {
    return { ...(this._axis2dStates.get(id)?.value ?? point()) };
  }
}

import type {
  ActionRef,
  ActionType,
  ActionState,
  ButtonActionState,
  Axis1DActionState,
  Axis2DActionState,
} from "../types.js";
import type { PlayerInput } from "../players/player-input.js";
import { isAxis2D, isFiniteNumber } from "./values.js";
import type {
  InputRecording,
  InputRecordingChangeValue,
  InputRecordingFrame,
  InputRecordingState,
} from "./types.js";

/**
 * Drives playback of a captured `InputRecording`, overriding live device
 * input for all `PlayerInput` instances.
 *
 * Obtain an instance via `useInput().playback` or `useInputPlayback()`.
 *
 * @remarks `holdTime` is not recorded or replayed. Systems depending on `holdTime`
 * (e.g. Hold interactions checking exact hold duration) will see `holdTime: 0` during playback.
 *
 * @example
 * ```typescript
 * const playback = useInputPlayback()
 * playback.load(rec)
 * playback.play()
 * ```
 */
export class InputPlayback {
  private readonly _players: readonly PlayerInput[];

  private _recording: InputRecording | null = null;
  private _state: InputRecordingState = "idle";

  /** Fractional frame position, advanced by `_tick`. */
  private _framePosition = 0;

  /** `true` until a step shows frame 0: the next one does it, and does not advance. */
  private _atStart = true;

  /** `true` once a step has shown the last frame: only then can the playback end or loop. */
  private _lastShown = false;

  /** `true` from a `play()` until its 'stopped' is told. A `load()` alone makes the state "paused". */
  private _started = false;

  /**
   * Accumulated per-player, per-actionIndex values as of the current playback head.
   * Updated incrementally as frames are crossed.
   */
  private _accumulated: Map<number, InputRecordingChangeValue>[] = [];

  /**
   * Per-player, per-actionIndex values that the last engine step showed: `isJustTriggered` and
   * `isJustReleased` are what changed since. A step, not a recorded frame: at low speed or in pause,
   * several steps show the same frame.
   */
  private _prevAccumulated: Map<number, InputRecordingChangeValue>[] = [];

  /** Names of the actions of this recording already reported by `_tellIgnored`. */
  private readonly _told = new Set<string>();

  private _completeCbs: Set<() => void> = new Set();
  private _frameCbs: Set<(frame: number) => void> = new Set();

  /** Whether playback automatically restarts after reaching the last frame. */
  loop = false;

  /** Playback speed multiplier. `1` = real-time, `0.5` = half speed, `2` = double speed. */
  speed = 1;

  /**
   * Called by the plugin to emit the `input:recordingState` engine hook.
   * @internal
   */
  _onStateChanged: ((state: "playing" | "paused" | "stopped") => void) | undefined;

  /** @param players - All `PlayerInput` instances managed by the plugin. */
  constructor(players: readonly PlayerInput[]) {
    this._players = players;
  }

  // ── Read-only state ─────────────────────────────────────────────────────────

  /** The current playback state. */
  get state(): InputRecordingState {
    return this._state;
  }

  /** `true` while playback is active (not paused and not stopped). */
  get isPlaying(): boolean {
    return this._state === "playing";
  }

  /** Current playback frame index (integer part of the fractional position). */
  get currentFrame(): number {
    return Math.floor(this._framePosition);
  }

  /** Total frame count of the loaded recording, or `0` if no recording is loaded. */
  get frameCount(): number {
    return this._recording?.frameCount ?? 0;
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  /**
   * Loads a recording and resets the playback head to frame 0. The live input stays until `play()`.
   * During a playback, the buttons read as up until `play()`, and `stop()` gives the live input back.
   *
   * @param rec - The `InputRecording` to load.
   */
  load(rec: InputRecording): void {
    this._rewind();
    if (rec !== this._recording) this._told.clear();
    this._recording = rec;
    this._state = "paused";
    // Last: a listener can play the new recording.
    this._tellStopped();
  }

  /**
   * Starts or resumes playback. The players stop reading the live input at once, and the next step
   * shows the first frame. After `pause()` or `seek()`, playback goes on from there. After `stop()` or
   * the end, it starts again from the first frame.
   *
   * @throws {Error} If no recording has been loaded via `load()`.
   */
  play(): void {
    if (!this._recording) {
      throw new Error(
        "[@gwenjs/input] InputPlayback.play(): no recording loaded — call load() first",
      );
    }
    if (this._atStart) this._framePosition = 0;
    this._state = "playing";
    this._pushPlaybackStates();
    this._started = true;
    this._onStateChanged?.("playing");
  }

  /** Pauses playback without resetting the playback head. */
  pause(): void {
    if (this._state === "playing") {
      this._state = "paused";
      this._onStateChanged?.("paused");
    }
  }

  /**
   * Seeks to the given frame index by replaying all delta frames up to
   * (and including) that frame from the start of the recording.
   *
   * @param frameIndex - Target frame index (clamped to `[0, frameCount - 1]`).
   * @throws {Error} If no recording is loaded.
   */
  seek(frameIndex: number): void {
    if (!this._recording) {
      throw new Error("[@gwenjs/input] InputPlayback.seek(): no recording loaded");
    }
    if (this._recording.frameCount === 0) return;

    const clamped = Math.max(0, Math.min(frameIndex, this._recording.frameCount - 1));
    this._framePosition = clamped;
    this._atStart = false;
    this._lastShown = false;

    this._resetAccumulated();

    // Replay all delta frames up to clamped to reconstruct state.
    for (const frame of this._recording.frames) {
      if (frame.index > clamped) break;
      for (const change of frame.changes) {
        this._accumulated[change.player]?.set(change.actionIndex, change.value);
      }
    }

    // No edge effects after seek.
    this._settleEdges();

    this._pushPlaybackStates();
  }

  /**
   * Stops playback and restores all players to live device input by clearing
   * their `_playbackStates`.
   */
  stop(): void {
    this._state = "idle";
    this._rewind();
    this._clearPlaybackStates();
    this._tellStopped();
  }

  // ── Callbacks ───────────────────────────────────────────────────────────────

  /**
   * Registers a callback invoked once when playback ends, at the step after the one that showed the
   * last frame (only when `loop` is `false`). The live input is back.
   *
   * Must be called inside an active engine context (inside `defineSystem()`,
   * `engine.run()`, or a plugin lifecycle hook).
   *
   * @param cb - Callback to invoke on completion.
   * @returns An unsubscribe function — call it to remove the listener.
   */
  onComplete(cb: () => void): () => void {
    this._completeCbs.add(cb);
    return () => {
      this._completeCbs.delete(cb);
    };
  }

  /**
   * Registers a callback invoked each time playback shows a new frame, the first and the last ones
   * too. The argument is the index of the frame.
   *
   * Must be called inside an active engine context (inside `defineSystem()`,
   * `engine.run()`, or a plugin lifecycle hook).
   *
   * @param cb - Callback receiving the current frame index.
   * @returns An unsubscribe function — call it to remove the listener.
   */
  onFrame(cb: (frame: number) => void): () => void {
    this._frameCbs.add(cb);
    return () => {
      this._frameCbs.delete(cb);
    };
  }

  // ── Internal tick ───────────────────────────────────────────────────────────

  /**
   * Advances the playback position by `dt` seconds and applies any crossed
   * frame changes to each player's `_playbackStates`. In pause, only ends the edges.
   *
   * Called by the plugin's `engine:tick` pipeline before player `_updateFrame` calls.
   *
   * @internal
   * @param dt - Frame delta time in seconds.
   */
  _tick(dt: number): void {
    if (this._state === "idle" || !this._recording) return;

    // A press or a release lasts one step, whatever the step before showed.
    this._settleEdges();
    if (this._state === "paused") {
      // After `load()` alone, the players still read the live input.
      if (this._players.some((player) => player._playbackStates !== null)) {
        this._pushPlaybackStates();
      }
      return;
    }

    const { frameCount, targetFps } = this._recording;
    if (frameCount === 0) return this._end();

    const last = frameCount - 1;
    let from = this.currentFrame;
    let atFirst = this._atStart;
    if (!atFirst) {
      this._framePosition += dt * targetFps * this.speed;
      if (this.currentFrame > last) {
        if (!this._lastShown) {
          // At high speed too, a step shows the last frame before the end.
          this._framePosition = last;
        } else if (this.loop) {
          atFirst = true;
        } else {
          return this._end();
        }
      }
    }
    if (atFirst) {
      this._atStart = false;
      this._framePosition = 0;
      this._resetAccumulated();
      from = -1;
    }

    const head = this.currentFrame;
    this._applyFramesInRange(from + 1, head);
    if (atFirst) this._settleFirstFrame();
    this._pushPlaybackStates();
    const isNew = head > from || (head === last && !this._lastShown);
    this._lastShown = head === last;
    if (isNew) this._notifyFrame(head);
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /** Gives the live input back. The next `play()` starts again from the first frame. */
  private _end(): void {
    this._state = "idle";
    this._framePosition = Math.max(0, this.frameCount - 1);
    this._atStart = true;
    this._resetAccumulated();
    this._clearPlaybackStates();
    // First: a callback of `onComplete()` can play again.
    this._tellStopped();
    this._notifyComplete();
  }

  private _rewind(): void {
    this._framePosition = 0;
    this._atStart = true;
    this._resetAccumulated();
  }

  private _tellStopped(): void {
    if (!this._started) return;
    this._started = false;
    this._onStateChanged?.("stopped");
  }

  private _resetAccumulated(): void {
    this._accumulated = this._players.map(() => new Map<number, InputRecordingChangeValue>());
    this._prevAccumulated = this._players.map(() => new Map<number, InputRecordingChangeValue>());
  }

  /** What is shown now is no longer new: no press and no release until a value changes. */
  private _settleEdges(): void {
    this._accumulated.forEach((values, player) => {
      for (const [action, value] of values) this._prevAccumulated[player].set(action, value);
    });
  }

  /** On frame 0, a button is held with no press reported, unless the recorder saw the press there. */
  private _settleFirstFrame(): void {
    this._settleEdges();
    for (const { index, changes } of this._recording?.frames ?? []) {
      if (index > 0) return;
      for (const { player, actionIndex, isJustTriggered } of changes) {
        if (isJustTriggered === true) this._prevAccumulated[player]?.delete(actionIndex);
      }
    }
  }

  private _applyFramesInRange(fromInclusive: number, toInclusive: number): void {
    if (!this._recording) return;
    for (const frame of this._recording.frames) {
      if (frame.index < fromInclusive) continue;
      if (frame.index > toInclusive) break;
      this._applyFrame(frame);
    }
  }

  private _applyFrame(frame: InputRecordingFrame): void {
    for (const change of frame.changes) {
      this._accumulated[change.player]?.set(change.actionIndex, change.value);
    }
  }

  private _pushPlaybackStates(): void {
    if (!this._recording) return;

    const nameToRef = this._buildNameToRefMap();

    for (let pi = 0; pi < this._players.length; pi++) {
      const player = this._players[pi];
      const stateMap = new Map<string, ActionState<ActionType>>();

      for (let ai = 0; ai < this._recording.actionNames.length; ai++) {
        const name = this._recording.actionNames[ai];
        const ref = nameToRef.get(name);
        if (!ref) {
          this._tellIgnored(player, name, "is unknown");
          continue;
        }

        const values = this._accumulated[pi];
        const curr = values?.get(ai);
        const prev = this._prevAccumulated[pi]?.get(ai);
        const from = _typeOf(curr);
        if (from !== ref.type && values?.has(ai) && !this._told.has(name)) {
          const recorded = from === undefined ? "an invalid value" : `"${from}" values`;
          this._tellIgnored(player, name, `is "${ref.type}", the recording has ${recorded} for it`);
        }

        stateMap.set(ref.id, _synthesizeState(ref, curr, prev));
      }

      player._playbackStates = stateMap;
    }
  }

  /** Says why the recorded values of an action are ignored, once for each action of a recording. */
  private _tellIgnored(player: PlayerInput, name: string, why: string): void {
    if (this._told.has(name)) return;
    this._told.add(name);
    player._log?.warn(`[@gwenjs/input] playback — action "${name}" ${why}: ignored`);
  }

  private _clearPlaybackStates(): void {
    for (const player of this._players) {
      player._playbackStates = null;
    }
  }

  private _buildNameToRefMap(): Map<string, ActionRef<ActionType>> {
    const map = new Map<string, ActionRef<ActionType>>();
    for (const player of this._players) {
      for (const [, ref] of player._getRegisteredActionRefs()) {
        map.set(ref.name, ref);
      }
    }
    return map;
  }

  private _notifyFrame(frame: number): void {
    for (const cb of this._frameCbs) cb(frame);
  }

  private _notifyComplete(): void {
    for (const cb of this._completeCbs) cb();
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** The type of action that a recorded value is for, or `undefined` when it is for none. */
function _typeOf(value: unknown): ActionType | undefined {
  if (typeof value === "boolean") return "button";
  if (isFiniteNumber(value)) return "axis1d";
  return isAxis2D(value) ? "axis2d" : undefined;
}

/** A value that is not of the type of the action reads as nothing recorded: the action is at rest. */
function _synthesizeState(
  { type }: ActionRef<ActionType>,
  curr: unknown,
  prev: unknown,
): ActionState<ActionType> {
  if (type === "button") {
    const isPressed = curr === true;
    const wasPressed = prev === true;
    return {
      type: "button",
      isPressed,
      isJustTriggered: isPressed && !wasPressed,
      isJustReleased: !isPressed && wasPressed,
      holdTime: 0,
    } satisfies ButtonActionState;
  }

  if (type === "axis1d") {
    const value = isFiniteNumber(curr) ? curr : 0;
    return {
      type: "axis1d",
      value,
      rawValue: value,
    } satisfies Axis1DActionState;
  }

  // axis2d
  const value = isAxis2D(curr) ? curr : { x: 0, y: 0 };
  return {
    type: "axis2d",
    value,
    rawValue: value,
    magnitude: Math.sqrt(value.x * value.x + value.y * value.y),
  } satisfies Axis2DActionState;
}

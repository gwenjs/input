/**
 * Recording / playback types for `@gwenjs/input`.
 *
 * @module
 */

import {
  readRecordings,
  isAxis2D,
  isFiniteNumber,
  isInteger,
  isList,
  isRecord,
  isString,
  valueMistake,
} from "./values.js";

// Set by `gwen()`. No define (the config load, tests, a plain bundler) means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

// ─── Change value ────────────────────────────────────────────────────────────

/** The serialisable value of a single recorded action state. */
export type InputRecordingChangeValue = boolean | number | { x: number; y: number };

// ─── InputRecordingChange ────────────────────────────────────────────────────

/**
 * A single per-player, per-action value change in a recording frame.
 * `actionIndex` is a zero-based index into `InputRecording.actionNames`.
 */
export interface InputRecordingChange {
  /** Zero-based player slot index. */
  readonly player: number;
  /** Index into `InputRecording.actionNames`. */
  readonly actionIndex: number;
  /** Recorded action value — `boolean` for buttons, `number` for axis1d, `{x,y}` for axis2d. */
  readonly value: InputRecordingChangeValue;
  /** On frame 0 only: the game read `isJustTriggered` there. Without it, the button was already down. */
  readonly isJustTriggered?: true;
}

// ─── InputRecordingFrame ─────────────────────────────────────────────────────

/**
 * A single delta-encoded frame in a recording.
 * Only frames that contain at least one changed action value are stored.
 */
export interface InputRecordingFrame {
  /** Absolute frame index within the full recording. */
  readonly index: number;
  /** All action-value changes for this frame. */
  readonly changes: ReadonlyArray<InputRecordingChange>;
}

// ─── InputRecording ──────────────────────────────────────────────────────────

/**
 * A complete, serialisable delta-encoded input recording.
 *
 * @example
 * ```typescript
 * const json = InputRecording.toJSON(recorder.export())
 * const rec  = InputRecording.fromJSON(JSON.parse(json))
 * playback.load(rec)
 * playback.play()
 * ```
 */
export interface InputRecording {
  /** Format version — always `1`. */
  readonly version: 1;
  /** Total number of frames captured (including frames with no changes). */
  readonly frameCount: number;
  /** The frames-per-second rate at which the recording was captured. */
  readonly targetFps: number;
  /** Number of player slots captured. */
  readonly playerCount: number;
  /**
   * Ordered list of all action names captured.
   * `InputRecordingChange.actionIndex` is an index into this array.
   */
  readonly actionNames: string[];
  /**
   * Delta-encoded frames — only frames with at least one changed value are stored.
   * Sorted ascending by `index`.
   */
  readonly frames: ReadonlyArray<InputRecordingFrame>;
}

export namespace InputRecording {
  /**
   * Validates and parses a raw (unknown) value into an `InputRecording`.
   *
   * @param raw - Value to validate — typically the result of `JSON.parse(...)`.
   * @returns A validated `InputRecording`.
   * @throws {Error} If `raw` does not match the expected structure.
   */
  export function fromJSON(raw: unknown): InputRecording {
    const fail = (why: string): never => {
      throw new Error(`[@gwenjs/input] InputRecording.fromJSON: ${why}`);
    };
    if (!isRecord(raw)) return fail("expected an object");

    const { version, frameCount, targetFps, playerCount, actionNames, frames } = raw;

    if (version !== 1) return fail(`unsupported version "${String(version)}" (expected 1)`);
    if (!isInteger(frameCount) || frameCount < 0)
      return fail("frameCount must be a non-negative integer");
    if (!isFiniteNumber(targetFps) || targetFps <= 0) return fail("invalid targetFps");
    if (!isInteger(playerCount) || playerCount < 1)
      return fail("playerCount must be a positive integer");
    if (!isList(actionNames) || !actionNames.every(isString))
      return fail("actionNames must be a string[]");
    if (!isList(frames)) return fail("frames must be an array");

    const readChange = (change: unknown, fi: number, ci: number): InputRecordingChange => {
      if (!isRecord(change)) return fail(`frame[${fi}].changes[${ci}] must be an object`);
      const { player, actionIndex, value, isJustTriggered } = change;
      if (typeof player !== "number") return fail(`changes[${ci}].player must be a number`);
      if (player < 0 || player >= playerCount) return fail(`change.player ${player} out of bounds`);
      if (typeof actionIndex !== "number" || actionIndex < 0 || actionIndex >= actionNames.length)
        return fail(`changes[${ci}].actionIndex out of range`);
      if (typeof value !== "boolean" && !isFiniteNumber(value) && !isAxis2D(value))
        return fail(`frame[${fi}].changes[${ci}].value${valueMistake(value)}`);
      return { player, actionIndex, value, ...(isJustTriggered === true && { isJustTriggered }) };
    };

    const recording: InputRecording = {
      version,
      frameCount,
      targetFps,
      playerCount,
      actionNames,
      // `Array.from` gives a hole of a list too, and `map` skips it.
      frames: Array.from(frames, (frame, fi) => {
        if (!isRecord(frame)) return fail(`frame[${fi}] must be an object`);
        const { index, changes } = frame;
        if (!isFiniteNumber(index)) return fail(`frame[${fi}].index must be a number, and finite`);
        if (!isList(changes)) return fail(`frame[${fi}].changes must be an array`);
        return { index, changes: Array.from(changes, (change, ci) => readChange(change, fi, ci)) };
      }),
    };
    if (DEV) readRecordings.add(recording);
    return recording;
  }

  /**
   * Serialises an `InputRecording` to a JSON string.
   *
   * @param rec - The recording to serialise.
   * @returns A JSON string suitable for storage or transmission.
   */
  export function toJSON(rec: InputRecording): string {
    return JSON.stringify(rec);
  }
}

// ─── InputRecordingState ─────────────────────────────────────────────────────

/**
 * The state of the input recording / playback system.
 *
 * - `'idle'`      — no recording or playback in progress
 * - `'recording'` — actively capturing input frames
 * - `'playing'`   — playing back a loaded recording
 * - `'paused'`    — playback is loaded but paused
 */
export type InputRecordingState = "idle" | "recording" | "playing" | "paused";

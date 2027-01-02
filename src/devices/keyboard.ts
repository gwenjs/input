/**
 * KeyboardDevice — tracks key states per frame using a 4-state machine.
 *
 * Key states:
 *   Idle → JustPressed → Held → JustReleased → Idle
 *
 * Rules:
 *  - JustPressed: only on the FIRST frame a key is down
 *  - Held: all subsequent frames while the key is held
 *  - JustReleased: only on the FIRST frame after a key is released
 *  - Idle: key is not pressed
 *
 * Registers a `blur` listener on `window` to reset all states when the
 * page loses focus, preventing stuck keys.
 */

import type { InputDevice } from "./index.js";
import { ButtonStateMachine } from "./button-state-machine.js";
import { KeyLetters } from "./key-letters.js";
import { isTyped } from "./page-element.js";

export type KeyState = "idle" | "justPressed" | "held" | "justReleased";

/**
 * A page can send a `keydown` that is no `KeyboardEvent`: it is not a press. An empty `code` is one: a
 * virtual keyboard presses a key that it does not name.
 */
function hasCode(e: Event): e is KeyboardEvent {
  return "code" in e && typeof e.code === "string";
}

export class KeyboardDevice implements InputDevice {
  /** @internal */
  readonly machine = new ButtonStateMachine<string>();
  /** @internal */
  readonly letters = new KeyLetters();

  private onKeyDown = (e: Event): void => {
    if (!hasCode(e) || isTyped(e)) return;
    // An OS repeat of a key that is not down (held through a lost focus) is not a press.
    if (e.repeat && !this.machine.down.has(e.code)) return;
    this.machine.press(e.code);
  };

  private onKeyUp = (e: Event): void => {
    if (hasCode(e)) this.machine.release(e.code);
  };

  private onBlur = (): void => {
    this.reset();
  };

  /** Attach `keydown`, `keyup` listeners to `target` and `blur` on `window`. */
  attach(target: EventTarget): void {
    void this.letters.ask();
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    if (typeof window !== "undefined") {
      window.addEventListener("blur", this.onBlur);
      // A key of the game can be released in a field that stops the event, or beside `target`.
      window.addEventListener("keyup", this.onKeyUp, true);
    }
  }

  /** Remove all event listeners. */
  detach(target: EventTarget): void {
    target.removeEventListener("keydown", this.onKeyDown);
    target.removeEventListener("keyup", this.onKeyUp);
    if (typeof window !== "undefined") {
      window.removeEventListener("blur", this.onBlur);
      window.removeEventListener("keyup", this.onKeyUp, true);
    }
  }

  /** Advance key states to the next frame. Must be called in `engine:tick`. */
  update(): void {
    this.machine.update();
  }

  /** Reset all key states to idle. Call when the window loses focus. */
  reset(): void {
    this.machine.reset();
  }

  /**
   * Get the current 4-state value for a key.
   * @param key Key code (e.g. `'Space'`, `'KeyW'`, `'ArrowUp'`)
   */
  getState(key: string): KeyState {
    return this.machine.getState(key);
  }

  /**
   * Returns `true` only on the first frame the key transitions to pressed. A key pressed and
   * released between two frames is just pressed for that frame, and `getState` says
   * `justReleased`.
   * @param key Key code
   */
  isJustPressed(key: string): boolean {
    return this.machine.wasPressed(key);
  }

  /**
   * Returns `true` on every frame the key is down (`justPressed` or `held`).
   * @param key Key code
   */
  isPressed(key: string): boolean {
    const s = this.machine.getState(key);
    return s === "justPressed" || s === "held";
  }

  /**
   * Returns `true` when the key has been held for more than one frame.
   * @param key Key code
   */
  isHeld(key: string): boolean {
    return this.machine.getState(key) === "held";
  }

  /**
   * Returns `true` only on the first frame after the key is released.
   * @param key Key code
   */
  isJustReleased(key: string): boolean {
    return this.machine.wasReleased(key);
  }

  /**
   * Returns all key codes that transitioned to pressed this frame.
   * Used by `captureNextInput` to detect the first key press.
   */
  getJustPressedKeys(): string[] {
    return this.machine.getJustPressed();
  }
}

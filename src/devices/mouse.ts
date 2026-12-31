/**
 * MouseDevice — tracks mouse position, button states, movement delta, and wheel.
 *
 * Button states use the same 4-state machine as `KeyboardDevice`.
 * Position is tracked relative to an optional canvas element; falls back to
 * screen-space coordinates.
 *
 * Delta is accumulated from `MouseEvent.movementX / movementY` between frames
 * and reset to zero each `update()` call.
 *
 * Registers a `blur` listener on `window` to reset state when focus is lost.
 */

import type { InputDevice } from "./index.js";
import { ButtonStateMachine } from "./button-state-machine.js";
import { mouseButtonIndex, type MouseButtonSource } from "../contexts/mouse-sources.js";

export type MouseButtonState = "idle" | "justPressed" | "held" | "justReleased";

export interface MousePosition {
  /** Canvas-relative X if a canvas was provided, otherwise screen X. */
  x: number;
  /** Canvas-relative Y if a canvas was provided, otherwise screen Y. */
  y: number;
  /** Always screen-space X. */
  screenX: number;
  /** Always screen-space Y. */
  screenY: number;
}

// A page can send an event of these names with no value: it is ignored. Each check asks only for what
// its listener reads.
function hasPosition(e: Event): e is MouseEvent {
  return "clientX" in e;
}
function hasButton(e: Event): e is MouseEvent {
  return "button" in e;
}
function hasWheel(e: Event): e is WheelEvent {
  return "deltaY" in e;
}

export class MouseDevice implements InputDevice {
  /** @internal */
  readonly buttons = new ButtonStateMachine<number>();

  private _position: MousePosition = { x: 0, y: 0, screenX: 0, screenY: 0 };
  private _deltaX = 0;
  private _deltaY = 0;
  private _deltaXFrame = 0;
  private _deltaYFrame = 0;
  private _wheel = 0;
  private _wheelAccumulator = 0;

  private canvas: HTMLCanvasElement | null = null;

  private onMouseMove = (e: Event): void => {
    if (!hasPosition(e)) return;
    this._position.screenX = e.clientX;
    this._position.screenY = e.clientY;

    if (this.canvas) {
      const rect = this.canvas.getBoundingClientRect();
      this._position.x = e.clientX - rect.left;
      this._position.y = e.clientY - rect.top;
    } else {
      this._position.x = e.clientX;
      this._position.y = e.clientY;
    }

    this._deltaXFrame += e.movementX;
    this._deltaYFrame += e.movementY;
  };

  private onMouseDown = (e: Event): void => {
    if (hasButton(e)) this.buttons.press(e.button);
  };

  private onMouseUp = (e: Event): void => {
    if (hasButton(e)) this.buttons.release(e.button);
  };

  private onWheel = (e: Event): void => {
    if (hasWheel(e)) this._wheelAccumulator += Math.sign(e.deltaY);
  };

  private onBlur = (): void => {
    this.reset();
  };

  /**
   * Attach mouse event listeners.
   * @param target Event target for mouse events (e.g. `window` or the canvas element)
   * @param canvas Optional canvas for canvas-relative coordinate calculation
   */
  attach(target: EventTarget, canvas?: HTMLCanvasElement): void {
    this.canvas = canvas ?? null;
    target.addEventListener("mousemove", this.onMouseMove);
    target.addEventListener("mousedown", this.onMouseDown);
    target.addEventListener("mouseup", this.onMouseUp);
    target.addEventListener("wheel", this.onWheel, { passive: true });
    if (typeof window !== "undefined") {
      window.addEventListener("blur", this.onBlur);
    }
  }

  /** Remove all event listeners. */
  detach(target: EventTarget): void {
    target.removeEventListener("mousemove", this.onMouseMove);
    target.removeEventListener("mousedown", this.onMouseDown);
    target.removeEventListener("mouseup", this.onMouseUp);
    target.removeEventListener("wheel", this.onWheel);
    if (typeof window !== "undefined") {
      window.removeEventListener("blur", this.onBlur);
    }
  }

  /** Advance button states and snapshot delta/wheel for this frame. Must be called in `engine:tick`. */
  update(): void {
    this.buttons.update();

    this._deltaX = this._deltaXFrame;
    this._deltaY = this._deltaYFrame;
    this._deltaXFrame = 0;
    this._deltaYFrame = 0;

    this._wheel = this._wheelAccumulator;
    this._wheelAccumulator = 0;
  }

  /** Reset all button states, delta, and wheel to zero. */
  reset(): void {
    this.buttons.reset();
    this._deltaX = 0;
    this._deltaY = 0;
    this._deltaXFrame = 0;
    this._deltaYFrame = 0;
    this._wheel = 0;
    this._wheelAccumulator = 0;
  }

  /**
   * Current mouse position.
   * `x`/`y` are canvas-relative if a canvas was provided, otherwise screen-space.
   */
  get position(): Readonly<MousePosition> {
    return this._position;
  }

  /** Mouse movement accumulated this frame from `movementX`/`movementY`. Reset each `update()`. */
  get delta(): Readonly<{ x: number; y: number }> {
    return { x: this._deltaX, y: this._deltaY };
  }

  /** Accumulated mouse wheel ticks this frame (positive = scroll down). Reset each `update()`. */
  get wheel(): number {
    return this._wheel;
  }

  /**
   * Get the 4-state value for a mouse button.
   * @param btn `MouseButton.*`, or its number (0 = left, 1 = middle, 2 = right)
   */
  getButtonState(btn: number | MouseButtonSource): MouseButtonState {
    return this.buttons.getState(mouseButtonIndex(btn));
  }

  /**
   * Returns `true` only on the first frame the button is pressed. A button pressed and released
   * between two frames is just pressed for that frame, and `getButtonState` says `justReleased`.
   * @param btn `MouseButton.*`, or its number
   */
  isButtonJustPressed(btn: number | MouseButtonSource): boolean {
    return this.buttons.wasPressed(mouseButtonIndex(btn));
  }

  /**
   * Returns `true` on every frame the button is down (`justPressed` or `held`).
   * @param btn `MouseButton.*`, or its number
   */
  isButtonPressed(btn: number | MouseButtonSource): boolean {
    const s = this.buttons.getState(mouseButtonIndex(btn));
    return s === "justPressed" || s === "held";
  }

  /**
   * Returns `true` only on the first frame after the button is released.
   * @param btn `MouseButton.*`, or its number
   */
  isButtonJustReleased(btn: number | MouseButtonSource): boolean {
    return this.buttons.wasReleased(mouseButtonIndex(btn));
  }

  /**
   * Returns all button indices that transitioned to pressed this frame.
   * Used by `captureNextInput` to detect the first mouse button press.
   */
  getJustPressedButtons(): number[] {
    return this.buttons.getJustPressed();
  }
}

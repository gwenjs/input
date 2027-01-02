/**
 * MouseDevice — tracks mouse position, button states, movement delta, and wheel.
 *
 * Button states use the same 4-state machine as `KeyboardDevice`.
 * Position is the point of the game under the mouse: see `page-point.ts`.
 *
 * Delta is accumulated from `MouseEvent.movementX / movementY` between frames, in pixels of the
 * game, and reset to zero each `update()` call.
 *
 * Registers a `blur` listener on `window` to reset state when focus is lost.
 */

import type { InputDevice } from "./index.js";
import { ButtonStateMachine } from "./button-state-machine.js";
import { isForPage } from "./page-element.js";
import { pagePointReader, type PointInGame, type ScreenReader } from "./page-point.js";
import { mouseButtonIndex, type MouseButtonSource } from "../contexts/mouse-sources.js";

export type MouseButtonState = "idle" | "justPressed" | "held" | "justReleased";

export interface MousePosition {
  /** X in the game, in its CSS pixels. With a `canvas` of your own, X from its left side. */
  x: number;
  /** Y in the game, in its CSS pixels. With a `canvas` of your own, Y from its top side. */
  y: number;
  /** X in the window, in pixels of the page. */
  screenX: number;
  /** Y in the window, in pixels of the page. */
  screenY: number;
}

/** A point of the game. */
interface Place {
  x: number;
  y: number;
}
const NOWHERE: Readonly<Place> = Object.freeze({ x: 0, y: 0 });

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

  /** Where each button was last pressed, and released, in the game. Made at its first press. */
  private readonly _pressed = new Map<number, Place>();
  private readonly _released = new Map<number, Place>();

  private toGame = pagePointReader(undefined, undefined);
  private readonly _point: PointInGame = { x: 0, y: 0, scaleX: 1, scaleY: 1 };

  private onMouseMove = (e: Event): void => {
    if (!hasPosition(e)) return;
    this._position.screenX = e.clientX;
    this._position.screenY = e.clientY;

    this.toGame(e.clientX, e.clientY, this._point);
    this._position.x = this._point.x;
    this._position.y = this._point.y;
    this._deltaXFrame += e.movementX * this._point.scaleX;
    this._deltaYFrame += e.movementY * this._point.scaleY;
  };

  private onMouseDown = (e: Event): void => {
    if (!hasButton(e) || isForPage(e)) return;
    this._keepPlace(this._pressed, e);
    this.buttons.press(e.button);
  };

  private onMouseUp = (e: Event): void => {
    if (!hasButton(e)) return;
    // Heard twice, and for the page too: only the end of a press of the game has a place.
    if (this.buttons.down.has(e.button)) this._keepPlace(this._released, e);
    this.buttons.release(e.button);
  };

  private _keepPlace(places: Map<number, Place>, e: MouseEvent): void {
    if (!hasPosition(e)) return;
    this.toGame(e.clientX, e.clientY, this._point);
    const { x, y } = this._point;
    const place = places.get(e.button);
    if (place === undefined) places.set(e.button, { x, y });
    else {
      place.x = x;
      place.y = y;
    }
  }

  private onWheel = (e: Event): void => {
    if (hasWheel(e) && !isForPage(e)) this._wheelAccumulator += Math.sign(e.deltaY);
  };

  private onBlur = (): void => {
    this.reset();
  };

  /**
   * Attach mouse event listeners.
   * @param target Event target for mouse events (e.g. `window` or the canvas element)
   * @param canvas Canvas that gives the position when it is not one of the game
   * @param readScreen Gives the screen service, which knows where the game is in the page
   */
  attach(target: EventTarget, canvas?: HTMLCanvasElement, readScreen?: ScreenReader): void {
    this.toGame = pagePointReader(canvas, readScreen);
    target.addEventListener("mousemove", this.onMouseMove);
    target.addEventListener("mousedown", this.onMouseDown);
    target.addEventListener("mouseup", this.onMouseUp);
    target.addEventListener("wheel", this.onWheel, { passive: true });
    if (typeof window !== "undefined") {
      window.addEventListener("blur", this.onBlur);
      // A press of the game can end anywhere: beside `target`, or on a menu that stops the event.
      window.addEventListener("mouseup", this.onMouseUp, true);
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
      window.removeEventListener("mouseup", this.onMouseUp, true);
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
   * Current mouse position. `x` and `y` are in pixels of the game, `screenX` and `screenY` in
   * pixels of the page.
   */
  get position(): Readonly<MousePosition> {
    return this._position;
  }

  /**
   * Where the button was last pressed, in pixels of the game: `0, 0` before its first press. It stays
   * until the next press, so a drag reads where it began.
   * @param btn `MouseButton.*`, or its number (0 = left, 1 = middle, 2 = right)
   */
  getPressPosition(btn: number | MouseButtonSource): Readonly<{ x: number; y: number }> {
    return this._pressed.get(mouseButtonIndex(btn)) ?? NOWHERE;
  }

  /**
   * Where the button was last released, in pixels of the game: `0, 0` before its first release.
   * @param btn `MouseButton.*`, or its number
   */
  getReleasePosition(btn: number | MouseButtonSource): Readonly<{ x: number; y: number }> {
    return this._released.get(mouseButtonIndex(btn)) ?? NOWHERE;
  }

  /**
   * Mouse movement accumulated this frame from `movementX`/`movementY`, in pixels of the game.
   * Reset each `update()`.
   */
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

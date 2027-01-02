import type { InputDevice } from "./index.js";
import type { GestureSource } from "../contexts/binding.js";
import { ButtonStateMachine } from "./button-state-machine.js";
import { OVERLAY_ID } from "./overlay-id.js";
import { isForPage } from "./page-element.js";
import { pagePointReader, type PointInGame, type ScreenReader } from "./page-point.js";
import { forgetUnseen, updateSparse } from "./sparse-machine.js";

/**
 * A single touch point with position, delta, and phase information.
 * The positions are points of the game, in its CSS pixels.
 */
export interface TouchPoint {
  /** Unique identifier for this touch. */
  readonly id: number;
  /** Current position in the game. */
  readonly position: { x: number; y: number };
  /** Position in the game when the touch began. */
  readonly startPosition: { x: number; y: number };
  /** The last move of the finger, in pixels of the game. */
  readonly deltaPosition: { x: number; y: number };
  /** Current phase of this touch. */
  readonly phase: "began" | "moved" | "stationary" | "ended" | "cancelled";
  /** Timestamp when this touch was last updated (milliseconds). */
  readonly timestamp: number;
}

/**
 * Internal mutable touch point with additional tracking fields.
 * @internal
 */
interface InternalTouchPoint extends TouchPoint {
  position: { x: number; y: number };
  deltaPosition: { x: number; y: number };
  phase: "began" | "moved" | "stationary" | "ended" | "cancelled";
  timestamp: number;
  /** Where the finger is in the page, and where it began: a gesture is measured on the screen. */
  page: { x: number; y: number };
  startPage: { x: number; y: number };
  startTimestamp: number;
  startFingerCount: number;
  /** Rank of the finger among the fingers that came down: the lowest is the pointer. */
  order: number;
  /** Moved since the last frame, and in the frame that was last read. */
  pendDx: number;
  pendDy: number;
  frameDx: number;
  frameDy: number;
  /** The element where the finger began. */
  origin: EventTarget | undefined;
  /** The finger began on a virtual control: it makes no gesture, and it is not the pointer. */
  control: boolean;
  /** The finger was down at a scene change: its end is no tap and no swipe. */
  carried: boolean;
}

interface Gesture {
  type: string;
  value: number;
  meta: Record<string, unknown>;
}

/** A page can send an event of this name with no touch: it is ignored. */
function isTouchEvent(e: Event): e is TouchEvent {
  return "changedTouches" in e;
}

/**
 * Touch input device that tracks multi-touch points and provides gesture detection.
 * Supports tap, swipe, pinch, and rotate gestures.
 */
export class TouchDevice implements InputDevice {
  private readonly _points = new Map<number, InternalTouchPoint>();
  private _toGame = pagePointReader(undefined, undefined);
  private readonly _point: PointInGame = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
  /** @internal One finger id per key: `wasPressed` and `wasReleased` say what this frame saw. */
  readonly machine = new ButtonStateMachine<number>();
  // The fingers that ended since the last frame: this frame still reads them.
  private readonly _ended = new Map<number, InternalTouchPoint>();
  /** The elements where the fingers down began: each has listeners for the rest of them. */
  private readonly _origins = new Set<EventTarget>();
  private _lastMove: Event | undefined;
  private _order = 0;
  // What the events gave since the last frame waits here; `update()` makes it the frame.
  private _pendingGestures: Gesture[] = [];
  private _pinchPending = 0;
  private _rotatePending = 0;
  private _firedGestures: Gesture[] = [];

  // Multi-touch gesture state
  private _pinchPrevDist = -1;
  private _pinchDelta = 0;
  private _rotatePrevAngle: number | null = null;
  private _rotateDelta = 0;

  // Bound event listeners
  private readonly _onTouchStart: (e: Event) => void;
  private readonly _onTouchMove: (e: Event) => void;
  private readonly _onTouchEnd: (e: Event) => void;
  private readonly _onTouchCancel: (e: Event) => void;
  private readonly _onBlur = (): void => this.reset();

  /** @param _enabled - `false`: `attach()` does nothing. @internal */
  constructor(readonly _enabled = true) {
    this._onTouchStart = this._handleTouchStart.bind(this);
    this._onTouchMove = this._handleTouchMove.bind(this);
    this._onTouchEnd = this._handleTouchEnd.bind(this);
    this._onTouchCancel = this._handleTouchCancel.bind(this);
  }

  /**
   * Get all active touch points as a read-only map.
   */
  get points(): ReadonlyMap<number, TouchPoint> {
    return this._points;
  }

  /**
   * Get the number of currently tracked touch points.
   */
  get pointCount(): number {
    return this._points.size;
  }

  /**
   * Get a specific touch point by ID.
   * @param id - The touch identifier
   * @returns The touch point, or undefined if not found
   */
  getPoint(id: number): TouchPoint | undefined {
    return this._points.get(id);
  }

  /**
   * Check if any touches are currently active (excluding ended/cancelled).
   * @returns True if at least one touch is active
   */
  isTouching(): boolean {
    for (const point of this._points.values()) {
      if (point.phase !== "ended" && point.phase !== "cancelled") {
        return true;
      }
    }
    return false;
  }

  /**
   * Attach touch event listeners to the target.
   * @param target - The event target (typically window or a canvas)
   * @param canvas - Canvas that gives the position when it is not one of the game
   * @param readScreen - Gives the screen service, which knows where the game is in the page
   */
  attach(target: EventTarget, canvas?: HTMLCanvasElement, readScreen?: ScreenReader): void {
    if (!this._enabled || typeof window === "undefined") return;

    this._toGame = pagePointReader(canvas, readScreen);
    target.addEventListener("touchstart", this._onTouchStart, { passive: false });
    target.addEventListener("touchmove", this._onTouchMove, { passive: false });
    target.addEventListener("touchend", this._onTouchEnd, { passive: false });
    target.addEventListener("touchcancel", this._onTouchCancel, {
      passive: false,
    });
    // Focus lost: no touchend will come.
    window.addEventListener("blur", this._onBlur);
  }

  /**
   * Remove all touch event listeners from the target.
   * @param target - The event target to detach from
   */
  detach(target: EventTarget): void {
    target.removeEventListener("touchstart", this._onTouchStart);
    target.removeEventListener("touchmove", this._onTouchMove);
    target.removeEventListener("touchend", this._onTouchEnd);
    target.removeEventListener("touchcancel", this._onTouchCancel);
    if (typeof window !== "undefined") window.removeEventListener("blur", this._onBlur);
    this._leaveOrigins(true);
    this._toGame = pagePointReader(undefined, undefined);
  }

  /**
   * Advance to the next frame. What the events gave since the last frame becomes the state of this
   * frame; the fingers that ended are kept for this frame, then forgotten.
   */
  update(): void {
    updateSparse(this.machine);
    // Nothing live, nothing waiting: nothing to move, and nothing allocated.
    if (
      this._points.size === 0 &&
      this._ended.size === 0 &&
      this._pendingGestures.length === 0 &&
      this._firedGestures.length === 0 &&
      this._pinchDelta === 0 &&
      this._rotateDelta === 0 &&
      this._pinchPending === 0 &&
      this._rotatePending === 0
    ) {
      return;
    }
    this._ended.clear();

    const spent = this._firedGestures;
    spent.length = 0;
    this._firedGestures = this._pendingGestures;
    this._pendingGestures = spent;
    this._pinchDelta = this._pinchPending;
    this._rotateDelta = this._rotatePending;
    this._pinchPending = 0;
    this._rotatePending = 0;

    for (const [id, point] of this._points) {
      point.frameDx = point.pendDx;
      point.frameDy = point.pendDy;
      point.pendDx = 0;
      point.pendDy = 0;
      if (point.phase === "ended" || point.phase === "cancelled") {
        this._ended.set(id, point);
        this._points.delete(id);
      } else if (point.phase === "moved" || point.phase === "began") {
        point.phase = "stationary";
        point.deltaPosition = { x: 0, y: 0 };
      }
    }
  }

  /**
   * Reset all touch state to idle: the fingers, what waits and what this frame holds. Also on blur.
   */
  reset(): void {
    this._points.clear();
    this._leaveOrigins();
    this._ended.clear();
    this._firedGestures.length = 0;
    this._pendingGestures.length = 0;
    this._pinchDelta = 0;
    this._rotateDelta = 0;
    this._pinchPending = 0;
    this._rotatePending = 0;
    this.machine.reset();
    this._pinchPrevDist = -1;
    this._rotatePrevAngle = null;
  }

  /**
   * @internal A scene change: a finger that came and went with no frame to see it, and every
   * gesture no frame has seen, are dropped. A finger still down is kept, and its end is no tap and
   * no swipe in the next scene.
   */
  dropUnseen(): void {
    for (const [id, point] of this._points) {
      if (point.phase !== "ended" && point.phase !== "cancelled") point.carried = true;
      else if (forgetUnseen(this.machine, point.id)) this._points.delete(id);
    }
    this._pendingGestures.length = 0;
    this._pinchPending = 0;
    this._rotatePending = 0;
  }

  /**
   * @internal The pointer of this frame, for `usePointer`: the oldest finger down, or the oldest
   * one that ended in this frame, with what this frame saw of it. A finger that came down in its
   * place, or under its id, is a release and a press in the same frame.
   */
  pointer():
    | {
        point: TouchPoint;
        delta: { x: number; y: number };
        pressed: boolean;
        justPressed: boolean;
        justReleased: boolean;
      }
    | undefined {
    let live: InternalTouchPoint | undefined;
    for (const p of this._points.values()) {
      if (isGone(p) || p.control) continue;
      if (live === undefined || p.order < live.order) live = p;
    }
    let gone: InternalTouchPoint | undefined;
    for (const p of this._ended.values()) {
      if (!p.control && (gone === undefined || p.order < gone.order)) gone = p;
    }
    const machine = this.machine;
    if (live !== undefined) {
      const justPressed = machine.wasPressed(live.id);
      const replaced =
        justPressed &&
        gone !== undefined &&
        gone.order < live.order &&
        machine.wasReleased(gone.id);
      return {
        point: live,
        delta: { x: live.frameDx, y: live.frameDy },
        pressed: true,
        justPressed,
        justReleased: replaced || machine.wasReleased(live.id),
      };
    }
    if (gone === undefined) return undefined;
    return {
      point: gone,
      delta: { x: gone.frameDx, y: gone.frameDy },
      pressed: false,
      justPressed: machine.wasPressed(gone.id),
      justReleased: machine.wasReleased(gone.id),
    };
  }

  /**
   * Check if a gesture is active in this frame. Called outside a frame, it also sees what the
   * events gave since the last one.
   * @param source - The gesture source descriptor
   * @returns True if the gesture is active this frame
   */
  isGestureActive(source: GestureSource): boolean {
    const type = source._type;
    if (type === "gesture:tap" || type === "gesture:swipe") {
      const fingers = typeof source.fingers === "number" ? source.fingers : 1;
      const direction = type === "gesture:swipe" ? source.direction : undefined;
      return (
        hasGesture(this._firedGestures, type, fingers, direction) ||
        hasGesture(this._pendingGestures, type, fingers, direction)
      );
    }
    if (type === "gesture:pinch") return this._pinchDelta + this._pinchPending !== 0;
    if (type === "gesture:rotate") return this._rotateDelta + this._rotatePending !== 0;
    return false;
  }

  /**
   * Get the current value of a gesture: the whole move of this frame for a pinch or a rotation.
   * @param source - The gesture source descriptor
   * @returns The gesture value (1.0 for tap/swipe, delta for pinch/rotate)
   */
  getGestureValue(source: GestureSource): number | { x: number; y: number } {
    const type = source._type;
    if (type === "gesture:tap") return 1.0;
    if (type === "gesture:swipe") return 1.0;
    if (type === "gesture:pinch") return this._pinchDelta + this._pinchPending;
    if (type === "gesture:rotate") return this._rotateDelta + this._rotatePending;
    return 0;
  }

  private _getPos(touch: Touch): { x: number; y: number } {
    this._toGame(touch.clientX, touch.clientY, this._point);
    return { x: this._point.x, y: this._point.y };
  }

  private _handleTouchStart(e: Event): void {
    if (!isTouchEvent(e)) return;
    if (isForPage(e)) {
      // The id of a finger of the game whose end was lost: the game must not read this one.
      this._cancel(e);
      return;
    }
    e.preventDefault();
    // When the game removes the element where a finger began, only this element gets what follows.
    const origin = e.composedPath()[0];
    if (origin && origin !== e.currentTarget) {
      this._origins.add(origin);
      origin.addEventListener("touchmove", this._onTouchMove, { passive: false });
      origin.addEventListener("touchend", this._onTouchEnd, { passive: false });
      origin.addEventListener("touchcancel", this._onTouchCancel);
    }
    const control = e.target instanceof Element && e.target.closest(`#${OVERLAY_ID}`) !== null;
    // A finger that holds a control, or that is for the page, is not one of the fingers of a tap.
    let fingerCount = e.touches.length;
    for (let i = 0; i < e.touches.length; i++) {
      const id = e.touches[i].identifier;
      if (this._live(e.touches[i])?.control === false) continue;
      let isNew = false;
      for (let j = 0; j < e.changedTouches.length; j++) {
        if (e.changedTouches[j].identifier === id) isNew = true;
      }
      if (!isNew) fingerCount -= 1;
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      const pos = this._getPos(touch);

      const point: InternalTouchPoint = {
        id: touch.identifier,
        position: { ...pos },
        startPosition: { ...pos },
        deltaPosition: { x: 0, y: 0 },
        phase: "began",
        timestamp: e.timeStamp,
        page: { x: touch.clientX, y: touch.clientY },
        startPage: { x: touch.clientX, y: touch.clientY },
        startTimestamp: e.timeStamp,
        startFingerCount: fingerCount,
        order: (this._order += 1),
        pendDx: 0,
        pendDy: 0,
        frameDx: 0,
        frameDy: 0,
        origin,
        control,
        carried: false,
      };

      // A finger under an id still in use: the old one ended (a lost touchend, a release not yet
      // seen), so this is a release and a press.
      this.machine.release(touch.identifier);
      const old = this._points.get(touch.identifier);
      this._points.delete(touch.identifier);
      if (control && old?.control === false) {
        // The pointer still reads the end of the old one, under a key that no finger has.
        old.phase = "ended";
        this._points.set(~touch.identifier, old);
      }
      this._points.set(touch.identifier, point);
      // The machine is for the pointer, and a control is not one.
      if (!control) this.machine.press(touch.identifier);
    }

    this._measure(true);
  }

  private _handleTouchMove(e: Event): void {
    // Heard on the element where the finger began, then again on the target.
    if (!isTouchEvent(e) || e === this._lastMove) return;
    this._lastMove = e;

    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      const point = this._live(touch);
      if (!point) continue;
      e.preventDefault();

      const pos = this._getPos(touch);
      point.position = { ...pos };
      // The move of the finger only: the game can move, or change its size, under it.
      point.deltaPosition = {
        x: (touch.clientX - point.page.x) * this._point.scaleX,
        y: (touch.clientY - point.page.y) * this._point.scaleY,
      };
      point.page.x = touch.clientX;
      point.page.y = touch.clientY;
      point.pendDx += point.deltaPosition.x;
      point.pendDy += point.deltaPosition.y;
      point.phase = "moved";
      point.timestamp = e.timeStamp;
    }

    this._measure(false);
  }

  private _handleTouchEnd(e: Event): void {
    if (!isTouchEvent(e)) return;

    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      const point = this._live(touch);
      if (!point) continue;
      e.preventDefault();

      point.phase = "ended";
      point.timestamp = e.timeStamp;
      this.machine.release(touch.identifier);
      if (point.control || point.carried) continue;

      // Tap detection
      const duration = e.timeStamp - point.startTimestamp;
      const dx = point.page.x - point.startPage.x;
      const dy = point.page.y - point.startPage.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (duration < 200 && distance < 10) {
        this._pendingGestures.push({
          type: "gesture:tap",
          value: 1.0,
          meta: { fingers: point.startFingerCount },
        });
      }

      // Swipe detection
      const minDistance = 50;
      const velocity = distance / duration; // px/ms
      const minVelocity = 0.3; // px/ms
      if (distance >= minDistance && velocity >= minVelocity) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        let direction: string;
        if (absX > absY) {
          direction = dx > 0 ? "right" : "left";
        } else {
          direction = dy > 0 ? "down" : "up";
        }
        this._pendingGestures.push({
          type: "gesture:swipe",
          value: 1.0,
          meta: { direction, distance, fingers: point.startFingerCount },
        });
      }
    }
    this._leaveOrigins();
    this._measure(true);
  }

  private _handleTouchCancel(e: Event): void {
    if (isTouchEvent(e)) this._cancel(e);
  }

  /** The finger of the game with the id of `touch`, when it is down. */
  private _live(touch: Touch): InternalTouchPoint | undefined {
    const point = this._points.get(touch.identifier);
    return point === undefined || isGone(point) ? undefined : point;
  }

  /** Stops listening to the elements where no finger down began, or to `all`. */
  private _leaveOrigins(all = false): void {
    const used = new Set<EventTarget | undefined>();
    for (const point of this._points.values()) if (!isGone(point)) used.add(point.origin);
    for (const origin of this._origins) {
      if (!all && used.has(origin)) continue;
      origin.removeEventListener("touchmove", this._onTouchMove);
      origin.removeEventListener("touchend", this._onTouchEnd);
      origin.removeEventListener("touchcancel", this._onTouchCancel);
      this._origins.delete(origin);
    }
  }

  private _cancel(e: TouchEvent): void {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      const point = this._live(touch);
      if (!point) continue;

      point.phase = "cancelled";
      point.timestamp = e.timeStamp;
      this.machine.release(touch.identifier);
    }
    this._leaveOrigins();
    this._measure(true);
  }

  /**
   * The pair of fingers a pinch and a rotation measure: the two oldest fingers down that are not on
   * a control. `rebase` only takes the new distance and angle (a finger came or went: nothing is
   * added); otherwise the change since the last measure is added to what waits.
   */
  private _measure(rebase: boolean): void {
    let a: InternalTouchPoint | undefined;
    let b: InternalTouchPoint | undefined;
    for (const p of this._points.values()) {
      if (p.phase === "ended" || p.phase === "cancelled" || p.control) continue;
      if (a === undefined || p.order < a.order) {
        b = a;
        a = p;
      } else if (b === undefined || p.order < b.order) b = p;
    }
    if (a === undefined || b === undefined) {
      this._pinchPrevDist = -1;
      this._rotatePrevAngle = null;
      return;
    }
    const dx = b.page.x - a.page.x;
    const dy = b.page.y - a.page.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx);
    if (!rebase) {
      if (this._pinchPrevDist >= 0) this._pinchPending += dist - this._pinchPrevDist;
      if (this._rotatePrevAngle !== null) {
        let delta = angle - this._rotatePrevAngle;
        if (delta > Math.PI) delta -= 2 * Math.PI;
        if (delta < -Math.PI) delta += 2 * Math.PI;
        this._rotatePending += delta;
      }
    }
    this._pinchPrevDist = dist;
    this._rotatePrevAngle = angle;
  }
}

const isGone = ({ phase }: TouchPoint): boolean => phase === "ended" || phase === "cancelled";

function hasGesture(
  list: readonly Gesture[],
  type: string,
  fingers: number,
  direction: unknown,
): boolean {
  for (let i = 0; i < list.length; i += 1) {
    const g = list[i];
    if (g === undefined || g.type !== type || g.meta.fingers !== fingers) continue;
    if (direction === undefined || g.meta.direction === direction) return true;
  }
  return false;
}

/**
 * `MotionGesture.Shake()` and `MotionGesture.Tilt()`: what they read from the gyroscope. Part of
 * the build only when the game uses `MotionGesture` (`__GWEN_INPUT_MOTION__`).
 */
import type { MotionGestureSource } from "../contexts/binding.js";
import type { GyroState } from "./gyro.js";

// Set by `gwen()`. No define (tests, a plain bundler) means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

/** A shake goes back and forth: it ends after this time under the threshold. */
const CALM_MS = 300;
/** A tilt ends at this part of its angle, so that a hand that trembles does not repeat it. */
const TILT_RELEASE = 0.8;
const RAD = Math.PI / 180;

/** Under this part of gravity in the plane of `pitch`, a tremble turns the angle: no `pitch` there. */
const ON_ITS_SIDE = 0.2;

interface Vector {
  x: number;
  y: number;
  z: number;
}
interface Tilt {
  readonly pitch: boolean;
  readonly degrees: number;
  pressed: boolean;
}

// The vectors and the lists are written in place: a frame allocates nothing.
export class MotionGestures {
  /** The time of the frame. A shake is dated by its event: one that no frame saw gets old too. */
  private _now = performance.now();
  /** The last accelerations in m/s², without those a later one goes over: the strongest is first. */
  private readonly _peaks: Array<{ at: number; value: number }> = [];
  private _noAcceleration = false;
  private _warned = false;
  // The sky of a phone that lies flat.
  private readonly _sky: Vector = { x: 0, y: 0, z: 1 };
  private readonly _zero: Vector = { x: 0, y: 0, z: 1 };
  private readonly _raw: Vector = { x: 0, y: 0, z: 1 };
  /** Every tilt that was read once: followed at each frame, read or not. */
  private readonly _tilts: Tilt[] = [];

  /** A `devicemotion` event. */
  onMotion({ acceleration: a, timeStamp: at }: DeviceMotionEvent): void {
    // A browser with no sensor sends an object of nulls.
    this._noAcceleration = (a?.x ?? a?.y ?? a?.z ?? null) === null;
    const value = Math.hypot(a?.x ?? 0, a?.y ?? 0, a?.z ?? 0);
    const peaks = this._peaks;
    while (peaks.length > 0 && at - (peaks[0]?.at ?? 0) >= CALM_MS) peaks.shift();
    while (peaks.length > 0 && (peaks.at(-1)?.value ?? 0) <= value) peaks.pop();
    peaks.push({ at, value });
  }

  /** Makes this position the zero of the tilts, or a flat phone when it is `null`. */
  calibrate(orientation: Readonly<GyroState> | null): void {
    if (orientation === null) {
      Object.assign(this._zero, { x: 0, y: 0, z: 1 });
      return;
    }
    readSky(orientation, this._zero);
    // The smoothing is behind the raw angles: the phone would lean from its new zero.
    Object.assign(this._sky, this._zero);
  }

  /** Once per frame, before the bindings are read. */
  update(orientation: Readonly<GyroState>, smoothing: number): void {
    this._now = performance.now();
    const { _sky: sky, _raw: raw } = this;
    readSky(orientation, raw);
    sky.x += (raw.x - sky.x) * smoothing;
    sky.y += (raw.y - sky.y) * smoothing;
    sky.z += (raw.z - sky.z) * smoothing;
    for (const tilt of this._tilts) tilt.pressed = this._isPast(tilt);
  }

  /** `true` while the gesture lasts. */
  isActive(source: MotionGestureSource): boolean {
    if (source._type === "motion:shake") return this._shakes(numberOf(source.threshold));
    const pitch = source.axis === "pitch";
    const degrees = numberOf(source.degrees);
    for (const tilt of this._tilts)
      if (tilt.pitch === pitch && tilt.degrees === degrees) return tilt.pressed;
    const tilt: Tilt = { pitch, degrees, pressed: false };
    tilt.pressed = this._isPast(tilt);
    this._tilts.push(tilt);
    return tilt.pressed;
  }

  private _shakes(threshold: number): boolean {
    if (DEV && this._noAcceleration && !this._warned) {
      this._warned = true;
      console.warn(
        "[@gwenjs/input] MotionGesture.Shake() stays idle: this device gives no acceleration without gravity. Bind a second source to the action.",
      );
    }
    for (const { at, value } of this._peaks)
      if (value > threshold && this._now - at < CALM_MS) return true;
    return false;
  }

  private _isPast({ pitch, degrees, pressed }: Tilt): boolean {
    if (pitch && Math.hypot(this._sky.y, this._sky.z) < ON_ITS_SIDE) return pressed;
    const lean = angleOf(pitch, this._sky) - angleOf(pitch, this._zero);
    // The short way round, for a phone held with its screen down.
    const angle = ((lean + 540) % 360) - 180;
    const limit = Math.abs(degrees) * (pressed ? TILT_RELEASE : 1);
    return (degrees < 0 ? -angle : angle) > limit;
  }
}

/** A saved binding can hold anything: what is no number becomes an angle nothing goes past. */
const numberOf = (value: unknown): number =>
  typeof value === "number" && !Number.isNaN(value) ? value : Infinity;

/**
 * Writes where the sky is: x to the right of the screen, y to its top, z out of it. `beta` and
 * `gamma` follow the device and jump when it is near vertical, this direction does not.
 */
function readSky({ roll, pitch }: Readonly<GyroState>, sky: Vector): void {
  const flat = Math.cos(pitch * RAD);
  const x = -flat * Math.sin(roll * RAD);
  const y = Math.sin(pitch * RAD);
  // The device was turned counter-clockwise by this angle. No screen in Node.
  const turn = (globalThis.screen?.orientation?.angle ?? 0) * RAD;
  sky.x = x * Math.cos(turn) - y * Math.sin(turn);
  sky.y = x * Math.sin(turn) + y * Math.cos(turn);
  sky.z = flat * Math.cos(roll * RAD);
}

/** How far the screen leans, in degrees: its top up (`pitch`), or its right side down. */
function angleOf(pitch: boolean, { x, y, z }: Vector): number {
  return (pitch ? Math.atan2(y, z) : Math.atan2(-x, Math.hypot(y, z))) / RAD;
}

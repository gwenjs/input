import type {
  BindingSource,
  GestureSource,
  InteractionDescriptor,
  MotionGestureSource,
} from "../contexts/binding.js";
import { isComposite } from "../contexts/inputs.js";
import { InputDeviceDisabledError } from "../errors.js";
import { isMouseButton, mouseButtonIndex } from "../contexts/mouse-sources.js";
import type { KeyboardDevice } from "../devices/keyboard.js";
import type { MouseDevice } from "../devices/mouse.js";
import type { GamepadDevice } from "../devices/gamepad.js";
import type { TouchDevice } from "../devices/touch.js";
import type { GyroDevice } from "../devices/gyro.js";
import type { VirtualControlsOverlay } from "../virtual/virtual-controls-overlay.js";

/** The device type category for a player's assigned input method. */
export type DeviceType = "keyboard+mouse" | "gamepad" | "touch";

/**
 * The assigned input device for a player slot.
 * `slot` is only meaningful for gamepad assignments.
 */
export interface DeviceAssignment {
  readonly type: DeviceType;
  /** Gamepad slot index (0–3). Of player 0, whatever its type, when no player of type `"gamepad"` has it. */
  readonly slot: number;
}

/** All device instances available to a single player. */
export interface DeviceSet {
  keyboard: KeyboardDevice;
  mouse: MouseDevice;
  /** Absent when the build cut the device (`__GWEN_INPUT_GAMEPAD__` false). Its bindings read idle. */
  gamepad?: GamepadDevice | undefined;
  /** Absent when `__GWEN_INPUT_TOUCH__` is false. Its bindings read idle. */
  touch?: TouchDevice | undefined;
  /** Absent when `__GWEN_INPUT_GYRO__` is false. Its bindings read idle. */
  gyro?: GyroDevice | undefined;
  /** Optional virtual on-screen controls overlay. Present only if configured in `InputPluginConfig.touch`. */
  virtualControls?: VirtualControlsOverlay | undefined;
}

// Build flag set by `gwen:features`. No define (tests, a plain bundler) means on.
declare const __GWEN_INPUT_MOTION__: boolean | undefined;
const MOTION = typeof __GWEN_INPUT_MOTION__ !== "undefined" ? __GWEN_INPUT_MOTION__ : true;
// Set by `gwen()`. No define means on.
const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;

/** What a 2D source of a cut device reads. Never written. */
const ZERO_2D: Readonly<{ x: number; y: number }> = Object.freeze({ x: 0, y: 0 });

export function isPulse(source: BindingSource): source is GestureSource {
  return (
    typeof source === "object" &&
    (source._type === "gesture:tap" || source._type === "gesture:swipe")
  );
}

/**
 * `true` when a key or a mouse button went down and up between two frames (see
 * `ButtonStateMachine.both`).
 * Its value this frame is where the key ended; the two edges are read from here.
 */
export function pressedAndReleased(source: BindingSource, devices: DeviceSet): boolean {
  // A tap or a swipe is a press and a release of one frame: two in a row start the action twice.
  if (isPulse(source)) return devices.touch?.isGestureActive(source) ?? false;
  if (typeof source === "object" && "id" in source && source._type === "virtual:button") {
    return (
      typeof source.id === "string" &&
      (devices.virtualControls?.machine.both.has(source.id) ?? false)
    );
  }
  if (isMouseButton(source)) return devices.mouse.buttons.both.has(mouseButtonIndex(source));
  return typeof source === "string" && devices.keyboard.machine.both.has(source);
}

const isMotion = (source: BindingSource): source is MotionGestureSource =>
  // A saved binding can hold anything.
  typeof source === "object" &&
  typeof source?._type === "string" &&
  source._type.startsWith("motion:");

/** Dev builds: the motion gestures already told as cut, one message for each binding. */
const told = new WeakSet<MotionGestureSource>();
function tellCut(source: MotionGestureSource, feature: "gyro" | "motion"): void {
  if (told.has(source)) return;
  told.add(source);
  console.warn(new InputDeviceDisabledError(feature, "MotionGesture").message);
}

/** One key or button of a composite: 1 when it is down. */
const part = (source: BindingSource, devices: DeviceSet, slot: number): number =>
  !isComposite(source) && resolveSource(source, devices, slot) === true ? 1 : 0;

/** `true` when every key and button of an `AllOf` is down, and for any other interaction. */
export function chordHeld(
  interaction: InteractionDescriptor,
  devices: DeviceSet,
  slot: number,
): boolean {
  if (interaction._type !== "allof" || !Array.isArray(interaction.keys)) return true;
  const chord: readonly unknown[] = interaction.keys;
  // No closure: each binding calls this in each frame.
  for (let i = 0; i < chord.length; i += 1) {
    // From JavaScript, a list can have a hole: it asks for nothing.
    if (!(i in chord)) continue;
    const key = chord[i];
    if (typeof key !== "number" && typeof key !== "string") return false;
    if (resolveSource(key, devices, slot) !== true) return false;
  }
  return true;
}

/**
 * Resolves a `BindingSource` to a raw value from the given device set.
 *
 * Return types by source kind:
 * - **Button / key**: `boolean`
 * - **Axis 1D**: `number`
 * - **Axis 2D**: `{ x: number; y: number }`
 *
 * @param source - The binding source from a `BindingEntry`.
 * @param devices - The device instances for this player.
 * @param gamepadSlot - Gamepad slot index (0–3) assigned to this player.
 */
export function resolveSource(
  source: BindingSource,
  devices: DeviceSet,
  gamepadSlot: number,
): boolean | number | Readonly<{ x: number; y: number }> {
  // ── String sources ─────────────────────────────────────────────────────────
  if (typeof source === "string") {
    switch (source) {
      // Gamepad sticks (2D)
      case "gamepad:stick:left":
        return devices.gamepad?.getLeftStick(gamepadSlot) ?? ZERO_2D;
      case "gamepad:stick:right":
        return devices.gamepad?.getRightStick(gamepadSlot) ?? ZERO_2D;

      // Gamepad single axes (1D)
      case "gamepad:stick:left:x":
        return devices.gamepad?.getAxis(gamepadSlot, 0) ?? 0;
      case "gamepad:stick:left:y":
        return devices.gamepad?.getAxis(gamepadSlot, 1) ?? 0;
      case "gamepad:stick:right:x":
        return devices.gamepad?.getAxis(gamepadSlot, 2) ?? 0;
      case "gamepad:stick:right:y":
        return devices.gamepad?.getAxis(gamepadSlot, 3) ?? 0;

      // Gyro orientation (1D)
      case "gyro:roll":
        return devices.gyro?.orientation.roll ?? 0;
      case "gyro:pitch":
        return devices.gyro?.orientation.pitch ?? 0;
      case "gyro:yaw":
        return devices.gyro?.orientation.yaw ?? 0;

      // Gyro rotation rate (2D — beta = forward/back tilt rate, gamma = left/right)
      case "gyro:rotation-rate":
        return devices.gyro
          ? { x: devices.gyro.rotationRate.beta, y: devices.gyro.rotationRate.gamma }
          : ZERO_2D;

      // A mouse button, or a keyboard key code
      default:
        if (isMouseButton(source)) return devices.mouse.isButtonPressed(source);
        return devices.keyboard.isPressed(source);
    }
  }

  // ── Number source — gamepad button index ───────────────────────────────────
  if (typeof source === "number") {
    return devices.gamepad?.isButtonPressed(gamepadSlot, source) ?? false;
  }

  // ── Object sources ─────────────────────────────────────────────────────────
  if ((MOTION || DEV) && isMotion(source)) {
    const { gyro } = devices;
    if (MOTION && gyro?._gestures) return gyro._gestures.isActive(source);
    if (DEV) tellCut(source, gyro ? "motion" : "gyro");
    return false;
  }
  if (source && typeof source === "object" && "_type" in source) {
    switch (source._type) {
      case "composite2d":
        return {
          x: part(source.right, devices, gamepadSlot) - part(source.left, devices, gamepadSlot),
          y: part(source.down, devices, gamepadSlot) - part(source.up, devices, gamepadSlot),
        };

      case "composite1d":
        return (
          part(source.positive, devices, gamepadSlot) - part(source.negative, devices, gamepadSlot)
        );

      case "mouse:delta":
        return devices.mouse.delta;

      case "mouse:press-position":
        return devices.mouse.getPressPosition(source.button);

      case "mouse:release-position":
        return devices.mouse.getReleasePosition(source.button);

      case "mouse:wheel":
        return devices.mouse.wheel;

      // Gyro sources expressed as objects (GyroSource)
      case "gyro:roll":
        return devices.gyro?.orientation.roll ?? 0;
      case "gyro:pitch":
        return devices.gyro?.orientation.pitch ?? 0;
      case "gyro:yaw":
        return devices.gyro?.orientation.yaw ?? 0;
      case "gyro:rotation-rate":
        return devices.gyro
          ? { x: devices.gyro.rotationRate.beta, y: devices.gyro.rotationRate.gamma }
          : ZERO_2D;

      // Touch gesture sources
      case "gesture:tap":
      case "gesture:swipe":
      case "gesture:pinch":
      case "gesture:rotate":
        return devices.touch?.isGestureActive(source)
          ? devices.touch.getGestureValue(source)
          : false;

      // Virtual control sources
      case "virtual:joystick": {
        const { id, axis } = source;
        const stick = devices.virtualControls?.getJoystickValue(id) ?? ZERO_2D;
        return axis === undefined ? stick : stick[axis];
      }

      case "virtual:button":
        return devices.virtualControls?.isButtonDown(source.id) ?? false;
    }
  }

  return false;
}

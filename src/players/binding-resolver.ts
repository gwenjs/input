import type {
  BindingSource,
  CompositeSource,
  Composite1DSource,
  GestureSource,
  VirtualSource,
} from "../contexts/binding.js";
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
  type: DeviceType;
  /** Gamepad slot index (0–3). Ignored for keyboard+mouse and touch. */
  slot: number;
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

/** What a 2D source of a cut device reads. Never written. */
const ZERO_2D: Readonly<{ x: number; y: number }> = Object.freeze({ x: 0, y: 0 });

export function isPulse(source: BindingSource): source is GestureSource {
  return (
    typeof source === "object" &&
    (source._type === "gesture:tap" || source._type === "gesture:swipe")
  );
}

/**
 * `true` when a key source went down and up between two frames (see `ButtonStateMachine.both`).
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
  return typeof source === "string" && devices.keyboard.machine.both.has(source);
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

      // Everything else: treat as a keyboard key code
      default:
        return devices.keyboard.isPressed(source);
    }
  }

  // ── Number source — gamepad button index ───────────────────────────────────
  if (typeof source === "number") {
    return devices.gamepad?.isButtonPressed(gamepadSlot, source) ?? false;
  }

  // ── Object sources ─────────────────────────────────────────────────────────
  if (source && typeof source === "object" && "_type" in source) {
    switch ((source as { _type: string })._type) {
      case "composite2d": {
        const s = source as CompositeSource;
        return {
          x:
            (devices.keyboard.isPressed(s.right) ? 1 : 0) -
            (devices.keyboard.isPressed(s.left) ? 1 : 0),
          y:
            (devices.keyboard.isPressed(s.down) ? 1 : 0) -
            (devices.keyboard.isPressed(s.up) ? 1 : 0),
        };
      }

      case "composite1d": {
        const s = source as Composite1DSource;
        return (
          (devices.keyboard.isPressed(s.positive) ? 1 : 0) -
          (devices.keyboard.isPressed(s.negative) ? 1 : 0)
        );
      }

      case "mouse:delta":
        return devices.mouse.delta;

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
      case "gesture:rotate": {
        const gs = source as GestureSource;
        return devices.touch?.isGestureActive(gs) ? devices.touch.getGestureValue(gs) : false;
      }

      // Virtual control sources
      case "virtual:joystick": {
        const { id, axis } = source as VirtualSource;
        const stick = devices.virtualControls?.getJoystickValue(id) ?? ZERO_2D;
        return axis === undefined ? stick : stick[axis];
      }

      case "virtual:button":
        return devices.virtualControls?.isButtonDown((source as VirtualSource).id) ?? false;
    }
  }

  return false;
}

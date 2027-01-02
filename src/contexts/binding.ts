import type { ActionRef, ActionType } from "../types.js";
import type { SourceFor } from "./two-axis.js";

// ─── Processor / Interaction markers ─────────────────────────────────────────

/**
 * A processor of a binding. Make one with its factory: `DeadZone`, `Scale`, `Smooth`, etc.
 * The `_type` says which values it holds.
 */
export type ProcessorDescriptor =
  | { readonly _type: "deadzone"; readonly threshold: number }
  | { readonly _type: "scale" | "smooth"; readonly factor: number }
  | { readonly _type: "clamp"; readonly min: number; readonly max: number }
  | { readonly _type: "invert" | "invertx" | "inverty" | "normalize" | "swizzlexy" };

/**
 * An interaction of a binding. Make one with its factory: `Hold`, `Tap`, `AllOf`, etc.
 * The `_type` says which values it holds. Times are in seconds.
 */
export type InteractionDescriptor =
  | { readonly _type: "press" | "release" | "toggle" }
  | { readonly _type: "tap"; readonly maxDuration: number }
  | { readonly _type: "hold"; readonly holdTime: number }
  | { readonly _type: "doubletap"; readonly maxGap: number }
  | { readonly _type: "repeat"; readonly interval: number; readonly delay: number }
  | { readonly _type: "allof"; readonly keys: readonly (string | number)[] }
  | {
      readonly _type: "chordedwith";
      readonly actionId: string;
      readonly condition: "isPressed" | "isJustTriggered";
    };

// ─── Binding source ───────────────────────────────────────────────────────────

/**
 * Any valid raw binding source — a keyboard key code, gamepad button index,
 * gamepad stick identifier, touch gesture, virtual control, gyro axis, or
 * composite source.
 *
 * Primitive sources (strings and numbers) are bare constants from `Keys`, `MouseButton`,
 * `GamepadButtons`, `GamepadStick`, `GyroAxis`, etc. A number is a gamepad button. Composite and
 * gesture sources are objects created by factory functions.
 */
export type BindingSource =
  | string
  | number
  | CompositeSource
  | Composite1DSource
  | GestureSource
  | VirtualSource
  | GyroSource
  | MouseDeltaSource
  | MousePositionSource
  | MouseWheelSource;

/** A composite 2D source (4 keys → axis2d). Created by `Composite2D()`. */
export interface CompositeSource {
  readonly _type: "composite2d";
  readonly up: string;
  readonly down: string;
  readonly left: string;
  readonly right: string;
}

/** A composite 1D source (2 keys → axis1d). Created by `Composite()`. */
export interface Composite1DSource {
  readonly _type: "composite1d";
  readonly negative: string;
  readonly positive: string;
}

/** Mouse movement delta → axis2d source. Created by `MouseDelta()`. */
export interface MouseDeltaSource {
  readonly _type: "mouse:delta";
}

/** Place of a click → axis2d source. Created by `MousePressPosition()`, `MouseReleasePosition()`. */
export interface MousePositionSource {
  readonly _type: "mouse:press-position" | "mouse:release-position";
  /** The number of the button in the DOM. */
  readonly button: number;
}

/** Mouse wheel → axis1d source. Created by `MouseWheel()`. */
export interface MouseWheelSource {
  readonly _type: "mouse:wheel";
}

/** Gesture source. Created by `TouchGesture.*` and `MotionGesture.*`. */
export type GestureSource =
  | { readonly _type: "gesture:tap"; readonly fingers?: number; readonly maxDuration?: number }
  | {
      readonly _type: "gesture:swipe";
      readonly direction: "up" | "down" | "left" | "right";
      readonly fingers?: number;
      readonly minDistance?: number;
    }
  | { readonly _type: "gesture:pinch" | "gesture:rotate" }
  | { readonly _type: "motion:shake"; readonly threshold: number }
  | {
      readonly _type: "motion:tilt";
      readonly axis: "roll" | "pitch";
      readonly degrees: number;
    };

/** The gestures of the whole device. Not exported by the package: a kit could not name it. */
export type MotionGestureSource = Extract<GestureSource, { _type: `motion:${string}` }>;

/** Virtual control source (on-screen joystick or button). */
export interface VirtualSource {
  readonly _type: "virtual:joystick" | "virtual:button";
  readonly id: string;
  /** One axis of a joystick. Absent: both. */
  readonly axis?: "x" | "y" | undefined;
}

/** Gyroscope axis source. The object form of a source of `GyroAxis`, as in a saved binding. */
export interface GyroSource {
  readonly _type: "gyro:roll" | "gyro:pitch" | "gyro:yaw" | "gyro:rotation-rate";
}

/** A device a build can cut. The keyboard and the mouse are in every build. */
export type SourceDevice = "gamepad" | "touch" | "gyro" | "motion" | "virtual";

const DEVICE_PREFIXES = [
  ["gamepad:", "gamepad"],
  ["gesture:", "touch"],
  ["gyro:", "gyro"],
  ["motion:", "motion"],
  ["virtual:", "virtual"],
] as const;

/**
 * The device a source reads, `undefined` for the keyboard and the mouse. The build keeps it when
 * `gwen.config.ts` binds the source: a new kind of source gets its line here and in its test.
 */
export function deviceOf(source: BindingSource): SourceDevice | undefined {
  if (typeof source === "number") return "gamepad";
  const kind = typeof source === "string" ? source : (source?._type ?? "");
  return DEVICE_PREFIXES.find(([prefix]) => kind.startsWith(prefix))?.[1];
}

// ─── Binding entry ────────────────────────────────────────────────────────────

/**
 * A fully-specified binding entry: a source with optional processors and interactions.
 * Created by `bind()`.
 */
export interface BindingEntry {
  /** The action this binding is for. */
  readonly action: ActionRef<ActionType>;
  /** The raw input source (key, button, stick, gesture, etc.). */
  readonly source: BindingSource;
  /** Processors applied in order to the raw value before it reaches ActionState. */
  readonly processors: ProcessorDescriptor[];
  /** Interactions that control when isJustTriggered / isJustReleased fire. */
  readonly interactions: InteractionDescriptor[];
}

/** Options for a binding entry (processors and interactions). */
export interface BindingOptions {
  processors?: ProcessorDescriptor[];
  interactions?: InteractionDescriptor[];
}

// ─── bind() ──────────────────────────────────────────────────────────────────

/**
 * Creates a binding entry linking an action to a raw input source.
 *
 * Bindings are collected into an `InputContextDef` via `defineInputContext()`
 * or `defineInputSchema()` and evaluated each frame by the input plugin.
 *
 * @param action - The action reference to bind to (created by `defineAction()` or `defineInputSchema()`).
 * @param source - The raw input source: a key code, gamepad button, stick, composite, gesture, etc.
 *   An `axis1d` action takes a one-axis source: `GamepadStick.LeftX`, not `GamepadStick.Left`.
 * @param options - Optional processors and interactions to apply.
 * @returns A `BindingEntry` to pass to `defineInputContext()`.
 *
 * @example
 * ```typescript
 * const GameplayContext = defineInputContext('gameplay', {
 *   priority: 0,
 *   bindings: [
 *     bind(Jump, Keys.Space),
 *     bind(Jump, GamepadButtons.South),
 *     bind(Move, Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })),
 *     bind(Move, GamepadStick.Left, { processors: [DeadZone(0.15), Smooth(0.08)] }),
 *     bind(Sprint, Keys.ShiftLeft, { interactions: [Hold({ holdTime: 0.1 })] }),
 *   ],
 * })
 * ```
 */
export function bind<T extends ActionType, Source extends BindingSource = BindingSource>(
  action: ActionRef<T>,
  source: Source & SourceFor<T, Source>,
  options: BindingOptions = {},
): BindingEntry {
  return {
    action,
    source,
    processors: options.processors ?? [],
    interactions: options.interactions ?? [],
  };
}

import type { BindingOptions, BindingSource } from "./contexts/binding.js";

/** The three fundamental action value shapes. */
export type ActionType = "button" | "axis1d" | "axis2d";

/**
 * A typed reference to a registered action.
 * Created by `defineAction()` or `defineInputSchema()`.
 * @template T - The action value type ('button' | 'axis1d' | 'axis2d')
 */
export interface ActionRef<T extends ActionType> {
  /**
   * The action name. JSON keeps it: a context declared in `gwen.config.ts` reaches the game, and
   * the game's own `defineAction()` of the same name reads it.
   */
  readonly id: string;
  /** Human-readable name used in serialization and debug output. */
  readonly name: string;
  /** The action's value type — preserved as a literal by defineAction/defineInputSchema. */
  readonly type: T;
}

/**
 * The per-frame state of a button action.
 * Read via `useAction(ref)` or `player.action(ref)`.
 */
export interface ButtonActionState {
  readonly type: "button";
  /** True while the binding is held (isJustTriggered OR actively held). */
  readonly isPressed: boolean;
  /** True on the first frame the binding activates (respects Interaction semantics). */
  readonly isJustTriggered: boolean;
  /** True on the first frame the binding deactivates. */
  readonly isJustReleased: boolean;
  /** Seconds the binding has been held continuously. Resets to 0 on release. */
  readonly holdTime: number;
}

/**
 * The per-frame state of a 1D axis action (e.g. a trigger, scroll wheel, single stick axis).
 */
export interface Axis1DActionState {
  readonly type: "axis1d";
  /**
   * The value after the processors: from -1 to 1 for a key, a button or a stick. Of several, the
   * strongest of each direction counts. The mouse, the wheel, a pinch, a rotation and the gyroscope
   * have their own units, and `Scale()` can go further.
   */
  readonly value: number;
  /** Raw value before any processors. */
  readonly rawValue: number;
}

/**
 * The per-frame state of a 2D axis action (e.g. a stick, mouse delta, virtual joystick).
 */
export interface Axis2DActionState {
  readonly type: "axis2d";
  /** The value after the processors. Each axis has the range of `Axis1DActionState.value`. */
  readonly value: Readonly<{ x: number; y: number }>;
  /** Raw {x, y} before any processors. */
  readonly rawValue: Readonly<{ x: number; y: number }>;
  /** Magnitude of `value` (Euclidean length). At most 1 for one source with `Normalize()`. */
  readonly magnitude: number;
}

/**
 * Maps an ActionType literal to its corresponding ActionState interface.
 * Used to infer the return type of `useAction()` and `player.action()`.
 *
 * @example
 * ```typescript
 * // useAction(Jump) returns ButtonActionState — not unknown
 * const state: ActionState<'button'> = useAction(Jump)
 * ```
 */
export type ActionState<T extends ActionType> = T extends "button"
  ? ButtonActionState
  : T extends "axis1d"
    ? Axis1DActionState
    : Axis2DActionState;

// ─── defineInputSchema types ───────────────────────────────────────────────

/**
 * A single action entry within a schema map.
 * `type` must be an inline string literal for TypeScript to infer `ActionRef<T>` correctly.
 */
export interface ActionSchemaEntry {
  /** Action value type — MUST be an inline literal ('button', 'axis1d', 'axis2d'). */
  type: ActionType;
  /**
   * Default bindings for this action: a source, or a source with its processors and interactions
   * (`{ source: GamepadStick.Left, processors: [DeadZone(0.15)] }`).
   */
  bindings: (BindingSource | (BindingOptions & { source: BindingSource }))[];
}

/**
 * A record of action schema entries, keyed by action name.
 * Used as the generic parameter for `defineInputSchema`.
 */
export type ActionSchemaMap = Record<string, ActionSchemaEntry>;

/**
 * Maps each key of a schema to its corresponding `ActionRef<T>` with the correct type literal.
 * Requires `const S extends ActionSchemaMap` (TypeScript 5.0+ const generic) to preserve literals.
 *
 * @example
 * ```typescript
 * type S = { Jump: { type: 'button'; bindings: [] }; Move: { type: 'axis2d'; bindings: [] } }
 * type Refs = RefsFromSchema<S>
 * // { Jump: ActionRef<'button'>; Move: ActionRef<'axis2d'> }
 * ```
 */
export type RefsFromSchema<S extends ActionSchemaMap> = {
  [K in keyof S]: ActionRef<S[K]["type"]>;
};

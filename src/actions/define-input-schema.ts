import type { ActionType, ActionRef, ActionSchemaMap, RefsFromSchema } from "../types.js";
import { bind, type BindingEntry, type BindingOptions } from "../contexts/binding.js";
import type { SourceFor } from "../contexts/two-axis.js";
import { defineInputContext, type InputContextDef } from "../contexts/define-input-context.js";
import { defineAction } from "./define-action.js";

/** Checks each binding of a schema: its option names, and as `bind()` does, an `axis1d` source. */
type Checked<S extends ActionSchemaMap> = {
  [K in keyof S]: {
    bindings: { [I in keyof S[K]["bindings"]]: CheckedBinding<S[K]["type"], S[K]["bindings"][I]> };
  };
};
type CheckedBinding<T extends ActionType, Binding> = Binding extends { _type: string }
  ? CheckedSource<T, Binding>
  : Binding extends { source: infer Source }
    ? { source: CheckedSource<T, Source> } & {
        [Option in Exclude<keyof Binding, "source" | keyof BindingOptions>]: never;
      }
    : CheckedSource<T, Binding>;
/** The sentence of `SourceFor` in an object: a string beside another one would read `never`. */
type CheckedSource<T extends ActionType, Source> = [Source] extends [SourceFor<T, Source>]
  ? unknown
  : { error: SourceFor<T, Source> };

/** The return type of `defineInputSchema`. */
export interface InputSchemaResult<S extends ActionSchemaMap, Name extends string = string> {
  /**
   * Typed action references — one per key in the schema, with the correct
   * `ActionRef<T>` literal type preserved.
   */
  actions: RefsFromSchema<S>;
  /**
   * The input context definition, ready to pass under its name to `input({ contexts })` of
   * `gwen.config.ts` or to `InputPlugin({ contexts })`.
   */
  context: InputContextDef<Name>;
}

/**
 * Defines actions and their default bindings in a single declaration.
 *
 * Returns typed `ActionRef<T>` references (one per action key) and an
 * `InputContextDef` containing all the default bindings. This is the
 * **recommended pattern** for most games — it co-locates action definitions
 * with their default bindings, reducing boilerplate and keeping the action
 * type literal (enabling full TypeScript inference on `useAction()`).
 *
 * ### TypeScript inference
 *
 * The `const S` generic (TypeScript 5.0+ const generic) prevents string literal
 * widening inside the schema, so `actions.Jump` is inferred as `ActionRef<'button'>`,
 * not `ActionRef<ActionType>`. This flows through to `useAction(actions.Jump)` returning
 * `ButtonActionState` without any casts.
 *
 * **Important:** The `type` field in each action entry MUST be an inline string literal.
 * Assigning it via a variable typed as `ActionType` loses the literal and degrades inference.
 *
 * @param name - Context name (used for activate/deactivate at runtime).
 * @param config - Schema configuration with priority and action entries.
 * @returns `{ actions, context }` — typed refs + the context definition.
 *
 * @example
 * ```typescript
 * import { defineInputSchema, Keys, GamepadButtons, GamepadStick,
 *          Composite2D, DeadZone, Smooth } from '@gwenjs/input'
 *
 * export const { actions, context: GameplayContext } = defineInputSchema('gameplay', {
 *   priority: 0,
 *   actions: {
 *     Jump: { type: 'button', bindings: [Keys.Space, GamepadButtons.South] },
 *     Move: {
 *       type: 'axis2d',
 *       bindings: [
 *         Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
 *         { source: GamepadStick.Left, processors: [DeadZone(0.15), Smooth(0.08)] },
 *       ],
 *     },
 *   },
 * })
 *
 * // actions.Jump : ActionRef<'button'>  ✅
 * // actions.Move : ActionRef<'axis2d'>  ✅
 *
 * // In a system:
 * const jump = useAction(actions.Jump)  // ButtonActionState
 * const move = useAction(actions.Move)  // Axis2DActionState
 * ```
 */
export function defineInputSchema<
  const S extends ActionSchemaMap,
  const Name extends string = string,
>(
  name: Name,
  config: {
    priority: number;
    actions: S & Checked<S>;
  },
): InputSchemaResult<S, Name> {
  const actions = {} as RefsFromSchema<S>;
  const bindings: BindingEntry[] = [];

  for (const [key, entry] of Object.entries(config.actions)) {
    const ref = defineAction(key, { type: entry.type as ActionType });
    (actions as Record<string, ActionRef<ActionType>>)[key] = ref;

    for (const binding of entry.bindings) {
      // A source object has a `_type`; `{ source, processors?, interactions? }` has none.
      if (typeof binding === "object" && !("_type" in binding)) {
        bindings.push(bind(ref, binding.source, binding));
      } else {
        bindings.push(bind(ref, binding));
      }
    }
  }

  return { actions, context: defineInputContext(name, { priority: config.priority, bindings }) };
}

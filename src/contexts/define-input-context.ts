import type { BindingEntry } from "./binding.js";

/**
 * An immutable definition of an input context.
 *
 * Created by `defineInputContext()` or returned by `defineInputSchema()`.
 * Declare instances by name in `input({ contexts })` of `gwen.config.ts`, or pass them to
 * `InputPlugin({ contexts })`. A context is JSON data: the config inlines it in the game.
 *
 * When several contexts are active, each one takes the inputs that it binds from those of a lower
 * `priority`. With the same priority, both answer.
 */
export interface InputContextDef<Name extends string = string> {
  /** Unique context name — used to activate/deactivate at runtime. */
  readonly name: Name;
  /**
   * While the context is active, the contexts of a lower priority read at rest each input that it
   * binds: a menu (10) that binds Enter takes Enter from the game (0), and leaves it the other keys.
   */
  readonly priority: number;
  /**
   * All binding entries in this context.
   * Created via `bind(action, source, { processors?, interactions? })`.
   */
  readonly bindings: BindingEntry[];
}

/**
 * Input contexts by name: the key is the name of the context, `{ menu: MenuContext }` for
 * `defineInputContext("menu", ...)`. Several packages can each add their own.
 */
export type InputContexts<Name extends string = string> = {
  readonly [Key in Name]: InputContextDef<Key>;
};

/**
 * Configuration for `defineInputContext()`.
 */
export interface InputContextConfig {
  /**
   * While the context is active, it takes each input that it binds from those of a lower priority.
   * Typically: gameplay = 0, in-vehicle = 1, menu = 10, cutscene = 20.
   */
  priority: number;
  /**
   * All binding entries for this context.
   * Use `bind(action, source, options?)` to create entries.
   */
  bindings: BindingEntry[];
}

/**
 * Defines an input context — a named, prioritized set of action bindings.
 *
 * Contexts can be activated and deactivated at runtime per player, enabling
 * seamless input switching between game states (gameplay, menus, vehicles,
 * cutscenes, etc.) without modifying systems.
 *
 * For most games, prefer `defineInputSchema()` which co-locates action
 * definitions with their context. Use `defineInputContext()` when you need
 * to bind existing actions (defined via `defineAction()`) to a new context.
 *
 * @template Name - The literal context name, checked in `defaultActiveContexts`.
 * @param name - Unique context name. Used with `player.activateContext(name)`.
 * @param config - Context configuration (priority + binding entries).
 * @returns An immutable `InputContextDef` to register with the plugin.
 *
 * @example
 * ```typescript
 * import { defineInputContext, bind } from '@gwenjs/input'
 * import { Jump, Move } from '../actions'
 * import { Keys, GamepadButtons } from '@gwenjs/input/constants'
 *
 * export const GameplayContext = defineInputContext('gameplay', {
 *   priority: 0,
 *   bindings: [
 *     bind(Jump, Keys.Space),
 *     bind(Jump, GamepadButtons.South),
 *   ],
 * })
 *
 * export const MenuContext = defineInputContext('menu', {
 *   priority: 10,  // takes its keys from gameplay
 *   bindings: [
 *     bind(Confirm, Keys.Enter),
 *     bind(Back, Keys.Escape),
 *   ],
 * })
 * ```
 */
export function defineInputContext<const Name extends string>(
  name: Name,
  config: InputContextConfig,
): InputContextDef<Name> {
  return {
    name,
    priority: config.priority,
    bindings: config.bindings,
  };
}

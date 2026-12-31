import type { BindingSource } from "../contexts/binding.js";

/**
 * The keys that a player chose, to save and to restore. Each one is found by the name of its context
 * and its place there: a context that an update of the game adds does not move it.
 */
export interface BindingsSnapshot {
  /** The form of the file. Version 1 had no `context`: it is refused, with a warning. */
  version: 2;
  /** Player slot index (0-based). */
  player: number;
  /** Array of binding overrides applied on top of context defaults. */
  overrides: Array<{
    /** `ActionRef.name` of the action being overridden. */
    actionId: string;
    /** The name of the context that declares the binding. */
    context: string;
    /** The place of the binding among those of the action in this context, from 0. */
    bindingIndex: number;
    /** The new binding source replacing the default. */
    newBinding: BindingSource;
  }>;
}

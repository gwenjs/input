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

/**
 * What `importBindings()` left out of a file, and why. `reason` is a stable value: test it, and say
 * it to the player in their language. `actionId`, `context` and `bindingIndex` are those of the file.
 */
export type BindingImportIssue =
  | {
      /**
       * - `unknown-action`: the game has no such action.
       * - `unknown-binding`: the action has no binding at this place of this context.
       * - `unreadable-source`: the control lacks or is damaged, no frame can read it.
       * - `wrong-axes`: the control cannot drive the action, such as a whole stick for one axis.
       */
      readonly reason: "unknown-action" | "unknown-binding" | "unreadable-source" | "wrong-axes";
      readonly actionId: string;
      readonly context: string;
      readonly bindingIndex: number;
    }
  | {
      /** The action, the context or the place lacks or has another type: it is `undefined` here. */
      readonly reason: "incomplete-entry";
      readonly actionId: string | undefined;
      readonly context: string | undefined;
      readonly bindingIndex: number | undefined;
    }
  | {
      /**
       * The file is refused as a whole, and no key changes.
       * - `unsupported-version`: an older or a newer version of the game saved it.
       * - `not-a-snapshot`: it is no file of `exportBindings()`.
       */
      readonly reason: "unsupported-version" | "not-a-snapshot";
    };

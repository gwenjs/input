import type { InputContextDef } from "./define-input-context.js";
import type { BindingEntry } from "./binding.js";
import type { ActionRef, ActionType } from "../types.js";

/** A binding of an action, and where the game declares it. */
export interface DeclaredBinding {
  readonly context: string;
  /** Its place among the bindings of the action in this context. */
  readonly place: number;
  readonly entry: BindingEntry;
}

/**
 * Runtime context manager for a single player.
 *
 * Maintains an ordered stack of active `InputContextDef` instances,
 * sorted by priority (descending), then activation order (most recent first).
 *
 * The plugin queries `getBindingsForAction()` each frame to resolve which
 * bindings apply for a given action.
 */
export class InputContext {
  private readonly registered = new Map<string, InputContextDef>();
  private readonly active: InputContextDef[] = [];
  /** How many bindings each action has in the contexts declared so far, by `ActionRef.id`. */
  private readonly _counts = new Map<string, number>();
  /** The same, just before each context: the number of its first binding of an action. */
  private readonly _firstNumbers = new Map<string, ReadonlyMap<string, number>>();

  /**
   * Registers a context definition. Must be called before `activate()`.
   * Idempotent — registering the same context twice is a no-op.
   */
  register(def: InputContextDef): void {
    if (this.registered.has(def.name)) return;
    this.registered.set(def.name, def);
    this._firstNumbers.set(def.name, new Map(this._counts));
    for (const { action } of def.bindings)
      this._counts.set(action.id, (this._counts.get(action.id) ?? 0) + 1);
  }

  /**
   * Activates a previously registered context by name.
   * If already active, moves it to the top of same-priority group.
   *
   * @throws {Error} If the context name was never registered.
   */
  activate(name: string): void {
    const def = this.registered.get(name);
    if (!def) {
      throw new Error(
        `[@gwenjs/input] Cannot activate unregistered context "${name}". ` +
          `Declare it in input({ contexts }) of gwen.config.ts, or in InputPlugin({ contexts }).`,
      );
    }
    // Remove if already active (will re-insert at correct priority position)
    this.deactivate(name);
    // Insert sorted by priority descending, preserving insertion order for ties
    const insertIdx = this.active.findIndex((c) => c.priority < def.priority);
    if (insertIdx === -1) {
      this.active.push(def);
    } else {
      this.active.splice(insertIdx, 0, def);
    }
  }

  /**
   * Deactivates a context by name. No-op if not currently active.
   */
  deactivate(name: string): void {
    const idx = this.active.findIndex((c) => c.name === name);
    if (idx !== -1) this.active.splice(idx, 1);
  }

  /**
   * Returns the names of all currently active contexts, in priority order (highest first).
   */
  get activeContextNames(): readonly string[] {
    return this.active.map((c) => c.name);
  }

  /**
   * Returns all binding entries for the given action across all active contexts.
   *
   * Bindings from higher-priority contexts appear first. The plugin evaluates
   * them in order and uses the first matching source that produces a non-zero value.
   *
   * @param overrides - What replaces a binding, by its number in `getDeclaredBindings()`.
   * @param suspended - The names of the contexts to leave out.
   */
  getBindingsForAction<T extends ActionType>(
    ref: ActionRef<T>,
    overrides?: ReadonlyMap<number, BindingEntry>,
    suspended?: ReadonlySet<string>,
  ): BindingEntry[] {
    const result: BindingEntry[] = [];
    for (const ctx of this.active) {
      if (suspended?.has(ctx.name)) continue;
      let number = overrides ? (this._firstNumbers.get(ctx.name)?.get(ref.id) ?? 0) : 0;
      for (const entry of ctx.bindings) {
        if (entry.action.id !== ref.id) continue;
        result.push(overrides === undefined ? entry : (overrides.get(number++) ?? entry));
      }
    }
    return result;
  }

  /**
   * Returns the bindings in use of one registered context.
   *
   * @param overrides - What replaces a binding, by action id, then by its number.
   */
  getEntriesOf(
    name: string,
    overrides: ReadonlyMap<string, ReadonlyMap<number, BindingEntry>>,
  ): BindingEntry[] {
    const numbers = new Map(this._firstNumbers.get(name));
    return (this.registered.get(name)?.bindings ?? []).map((entry) => {
      const number = numbers.get(entry.action.id) ?? 0;
      numbers.set(entry.action.id, number + 1);
      return overrides.get(entry.action.id)?.get(number) ?? entry;
    });
  }

  /**
   * Returns every binding of the action, in the order of the declared contexts, active or not.
   * The index in this list is the number of the binding: no context that opens or closes moves it.
   */
  getDeclaredBindings(ref: ActionRef<ActionType>): DeclaredBinding[] {
    const result: DeclaredBinding[] = [];
    for (const ctx of this.registered.values()) {
      let place = 0;
      for (const entry of ctx.bindings) {
        if (entry.action.id === ref.id) result.push({ context: ctx.name, place: place++, entry });
      }
    }
    return result;
  }

  /**
   * Returns the priority of a registered context by name, or `undefined` if not registered.
   *
   * @param name - Context name.
   */
  getPriorityOf(name: string): number | undefined {
    return this.registered.get(name)?.priority;
  }

  /**
   * Returns all registered context definitions (active or not).
   */
  getAllRegistered(): InputContextDef[] {
    return [...this.registered.values()];
  }
}

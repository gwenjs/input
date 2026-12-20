/**
 * Shared 4-state button/key state machine used by `KeyboardDevice` and `MouseDevice`.
 *
 * State transitions per frame:
 *   idle → justPressed → held → justReleased → idle
 *
 * Rules:
 *  - `justPressed`: only on the first frame a key/button goes down
 *  - `held`: all subsequent frames while held
 *  - `justReleased`: only on the first frame after release
 *  - `idle`: not pressed
 */

// Build flag `scenes`, set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENES = typeof __GWEN_SCENES__ !== "undefined" ? __GWEN_SCENES__ : true;

export type ButtonState = "idle" | "justPressed" | "held" | "justReleased";

export class ButtonStateMachine<TKey extends string | number> {
  /** @internal */
  readonly states = new Map<TKey, ButtonState>();
  /** @internal */
  readonly pendingDown = new Set<TKey>();
  /** @internal */
  readonly pendingUp = new Set<TKey>();
  /**
   * @internal Keys locked by a scene change (`lockHeldOnSceneChange: "all"`): they read idle until
   * released once. Declared only (no field emitted); written by `players/scene-input.ts`.
   */
  declare _rawLocked: Set<TKey> | undefined;

  /** Schedule a key/button as pressed for the next `update()`. */
  press(key: TKey): void {
    // Locked by a scene change: a key that is still down (OS auto-repeat) is not a new press.
    if (SCENES && this._rawLocked?.has(key)) return;
    const current = this.states.get(key);
    if (!current || current === "idle" || current === "justReleased") {
      this.pendingDown.add(key);
    }
  }

  /** Schedule a key/button as released for the next `update()`. */
  release(key: TKey): void {
    if (SCENES) this._rawLocked?.delete(key);
    this.pendingUp.add(key);
  }

  /** Advance all states by one frame. Must be called once per frame. */
  update(): void {
    for (const [key, state] of this.states) {
      if (state === "justReleased") {
        this.states.set(key, "idle");
      } else if (state === "justPressed" || state === "held") {
        if (!this.pendingUp.has(key)) {
          this.states.set(key, "held");
        }
      }
    }

    for (const key of this.pendingDown) {
      this.states.set(key, "justPressed");
    }
    this.pendingDown.clear();

    for (const key of this.pendingUp) {
      const current = this.states.get(key);
      if (current === "justPressed" || current === "held") {
        this.states.set(key, "justReleased");
      } else {
        this.states.set(key, "idle");
      }
    }
    this.pendingUp.clear();
  }

  /** Reset all states to idle. Call when focus is lost. */
  reset(): void {
    for (const key of this.states.keys()) {
      this.states.set(key, "idle");
    }
    this.pendingDown.clear();
    this.pendingUp.clear();
    // Focus lost: no keyup will come. Nothing is held any more.
    if (SCENES) this._rawLocked?.clear();
  }

  /** Get the current state for a key/button. Returns `"idle"` if never seen. */
  getState(key: TKey): ButtonState {
    return this.states.get(key) ?? "idle";
  }

  /** Returns all keys/buttons in `justPressed` state this frame. */
  getJustPressed(): TKey[] {
    const result: TKey[] = [];
    for (const [key, state] of this.states) {
      if (state === "justPressed") result.push(key);
    }
    return result;
  }
}

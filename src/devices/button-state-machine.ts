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
 *
 * A press and a release between two frames give both facts in one frame (`wasPressed` and
 * `wasReleased`, as `GetKeyDown` and `GetKeyUp` of Unity). The state is where the key ended.
 */

// Build flag `scenes`, set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENES = typeof __GWEN_SCENES__ !== "undefined" ? __GWEN_SCENES__ : true;

export type ButtonState = "idle" | "justPressed" | "held" | "justReleased";

export class ButtonStateMachine<TKey extends string | number> {
  /** @internal */
  readonly states = new Map<TKey, ButtonState>();
  /** @internal Keys that went down since the last `update()`. */
  readonly pendingDown = new Set<TKey>();
  /** @internal Keys that went up, after being down, since the last `update()`. */
  readonly pendingUp = new Set<TKey>();
  /** @internal Keys that are physically down now, whatever their state says. */
  readonly down = new Set<TKey>();
  /**
   * @internal Keys that went down and up between two frames: this frame holds a press and a
   * release for them. The state says where the key ended (`justReleased`: a tap, `justPressed`:
   * released then pressed again).
   */
  readonly both = new Set<TKey>();
  /**
   * @internal Keys locked by a scene change (`lockHeldOnSceneChange: "all"`): they read idle until
   * released once. Declared only (no field emitted); written by `players/scene-input.ts`.
   */
  declare _rawLocked: Set<TKey> | undefined;

  /** Schedule a key/button as pressed for the next `update()`. */
  press(key: TKey): void {
    // Locked by a scene change: a key that is still down (OS auto-repeat) is not a new press.
    if (SCENES && this._rawLocked?.has(key)) return;
    if (this.down.has(key)) return;
    this.down.add(key);
    this.pendingDown.add(key);
  }

  /** Schedule a key/button as released for the next `update()`. */
  release(key: TKey): void {
    if (SCENES) this._rawLocked?.delete(key);
    if (this.down.delete(key)) this.pendingUp.add(key);
  }

  /** Advance all states by one frame. Must be called once per frame. */
  update(): void {
    this.both.clear();
    for (const [key, state] of this.states) {
      if (state === "justReleased") this.states.set(key, "idle");
      else if (state === "justPressed") this.states.set(key, "held");
    }

    for (const key of this.pendingDown) {
      // Down and up in the same frame: a tap, or a release then a press again.
      if (this.pendingUp.has(key)) this.both.add(key);
      this.states.set(key, this.down.has(key) ? "justPressed" : "justReleased");
    }

    for (const key of this.pendingUp) {
      if (this.pendingDown.has(key)) continue;
      this.states.set(key, this.states.get(key) === "held" ? "justReleased" : "idle");
    }
    this.pendingDown.clear();
    this.pendingUp.clear();
  }

  /** Reset all states to idle. Call when focus is lost. */
  reset(): void {
    for (const key of this.states.keys()) {
      this.states.set(key, "idle");
    }
    this.pendingDown.clear();
    this.pendingUp.clear();
    this.down.clear();
    this.both.clear();
    // Focus lost: no keyup will come. Nothing is held any more.
    if (SCENES) this._rawLocked?.clear();
  }

  /** Get the current state for a key/button. Returns `"idle"` if never seen. */
  getState(key: TKey): ButtonState {
    return this.states.get(key) ?? "idle";
  }

  /** `true` when the key went down this frame, even if it was released again in the same frame. */
  wasPressed(key: TKey): boolean {
    return this.states.get(key) === "justPressed" || this.both.has(key);
  }

  /** `true` when the key went up this frame, even if it was pressed again in the same frame. */
  wasReleased(key: TKey): boolean {
    return this.states.get(key) === "justReleased" || this.both.has(key);
  }

  /** Returns all keys/buttons that went down this frame. */
  getJustPressed(): TKey[] {
    const result: TKey[] = [];
    for (const [key, state] of this.states) {
      if (state === "justPressed" || this.both.has(key)) result.push(key);
    }
    return result;
  }
}

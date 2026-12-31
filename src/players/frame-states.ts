/**
 * What each action reads in the last frame, by its id. The objects are written again in each frame
 * (#121): what leaves the player is a copy.
 */
export class FrameStates<State extends object> {
  private readonly all = new Map<string, { frame: number; readonly state: State }>();
  private frame = 0;

  constructor(private readonly make: () => State) {}

  /** A frame starts: no action has a state yet. A `Map` that is cleared makes a new table. */
  clear(): void {
    this.frame += 1;
  }

  /** `undefined` for an action that this frame did not read. */
  get(id: string): Readonly<State> | undefined {
    const kept = this.all.get(id);
    return kept?.frame === this.frame ? kept.state : undefined;
  }

  /** The object to write for this frame. */
  write(id: string): State {
    let kept = this.all.get(id);
    if (kept === undefined) this.all.set(id, (kept = { frame: 0, state: this.make() }));
    kept.frame = this.frame;
    return kept.state;
  }
}

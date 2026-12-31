import type { InteractionResult } from "../interactions/pipeline.js";
import type { DeviceAssignment } from "../players/binding-resolver.js";
import { planOf, type FramePlan } from "../players/frame-plan.js";
import type { PlayerInput } from "../players/player-input.js";
import type { ActionRef, ActionType } from "../types.js";

/** What `input.debug` looks at in each frame, for one player, with no copy of its actions (#148). */
export class FollowedPlayer {
  /** The button actions: the others have no press and no release. */
  buttons: readonly ActionRef<ActionType>[] = [];
  activeContexts: readonly string[] = [];
  device: DeviceAssignment;
  private played: PlayerInput["_playbackStates"] = null;
  private plan: FramePlan | undefined;
  /** A context or a binding changed, and nobody took it yet. It waits when a listener throws. */
  private changed = false;

  constructor(readonly player: PlayerInput) {
    this.device = player.assignedDevice;
  }

  /** Call for every player before the first listener, which can change any of them. */
  read(): void {
    this.activeContexts = this.player.activeContexts;
    this.device = this.player.assignedDevice;
    // A playback makes another map when it moves: this one stays the one of the frame.
    this.played = this.player._playbackStates;
    this.follow();
  }

  /** The state of a button in this frame, or the one that a recording plays. To read, not to keep. */
  stateOf({ id }: ActionRef<ActionType>): Readonly<InteractionResult> | undefined {
    const played = this.played?.get(id);
    return played?.type === "button" ? played : this.player._currentStates.get(id);
  }

  /** `true` once when a context or a binding changed, a listener of this frame included. */
  takeChange(): boolean {
    this.follow();
    const { changed } = this;
    this.changed = false;
    return changed;
  }

  /** The plan is another one after each change of a context or of a binding. */
  private follow(): void {
    const plan = planOf(this.player);
    if (plan === this.plan) return;
    this.plan = plan;
    this.changed = true;
    const actions = [...this.player._getRegisteredActionRefs().values()];
    this.buttons = actions.filter(({ type }) => type === "button");
  }
}

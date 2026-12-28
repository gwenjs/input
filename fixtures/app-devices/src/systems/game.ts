import { defineSystem, onUpdate } from "@gwenjs/core/system";
import { useAction } from "@gwenjs/input";
import { Attack, Fire, Jump, Lean, Steer, Zoom } from "../actions";

declare global {
  interface Window {
    /** What the last frame read of each action. */
    actions?: {
      steer: number;
      jump: boolean;
      zoom: number;
      lean: number;
      fire: boolean;
      /** Frames where Attack was just triggered. */
      attacks: number;
    };
  }
}

export const Game = defineSystem("Game", () => {
  onUpdate(() => {
    window.actions = {
      steer: useAction(Steer).value,
      jump: useAction(Jump).isPressed,
      // A pinch gives its move once: the sum stays.
      zoom: (window.actions?.zoom ?? 0) + useAction(Zoom).value,
      lean: useAction(Lean).value,
      fire: useAction(Fire).isPressed,
      attacks: (window.actions?.attacks ?? 0) + (useAction(Attack).isJustTriggered ? 1 : 0),
    };
  });
});

import { defineSystem, onUpdate } from "@gwenjs/core/system";
import { useAction, useKeyboard, useMouse, usePointer } from "@gwenjs/input";
import { Attack, Fire, Jump, Steer, Swipe, Zoom } from "../actions";

declare global {
  interface Window {
    /** What each frame read: the key Space, the left mouse button, the action Jump. */
    reads?: string[];
    /** Frames where Jump was just triggered. */
    jumps?: number;
    /** Frames where Attack was just triggered. */
    attacks?: number;
    /** What each frame read of the finger, by name. */
    touchReads?: Array<Record<string, string>>;
    /** Frames where each touch action was just triggered. */
    starts?: { swipe: number; fire: number };
  }
}

/** pressed, just pressed, just released */
const flags = (p: boolean, j: boolean, r: boolean): string =>
  (p ? "P" : "-") + (j ? "J" : "-") + (r ? "R" : "-");

export const Game = defineSystem("Game", () => {
  const keyboard = useKeyboard();
  const mouse = useMouse();
  window.reads = [];
  window.jumps = 0;
  window.attacks = 0;
  window.touchReads = [];
  window.starts = { swipe: 0, fire: 0 };
  onUpdate(() => {
    // Read inside the update: an action read once outside it never changes.
    const jump = useAction(Jump);
    if (jump.isJustTriggered) window.jumps = (window.jumps ?? 0) + 1;
    if (useAction(Attack).isJustTriggered) window.attacks = (window.attacks ?? 0) + 1;
    const pointer = usePointer();
    const swipe = useAction(Swipe);
    const fire = useAction(Fire);
    if (window.starts !== undefined) {
      window.starts.swipe += swipe.isJustTriggered ? 1 : 0;
      window.starts.fire += fire.isJustTriggered ? 1 : 0;
    }
    window.touchReads?.push({
      pointer: `${pointer.type}:${flags(pointer.isPressed, pointer.isJustPressed, pointer.isJustReleased)}`,
      swipe: flags(swipe.isPressed, swipe.isJustTriggered, swipe.isJustReleased),
      fire: flags(fire.isPressed, fire.isJustTriggered, fire.isJustReleased),
      zoom: String(useAction(Zoom).value),
      steer: useAction(Steer).value.toFixed(2),
    });
    window.reads?.push(
      [
        flags(
          keyboard.isPressed("Space"),
          keyboard.isJustPressed("Space"),
          keyboard.isJustReleased("Space"),
        ),
        flags(
          mouse.isButtonPressed(0),
          mouse.isButtonJustPressed(0),
          mouse.isButtonJustReleased(0),
        ),
        flags(jump.isPressed, jump.isJustTriggered, jump.isJustReleased),
      ].join(" "),
    );
  });
});

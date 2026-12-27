import { defineSystem, onUpdate } from "@gwenjs/core/system";
import { useAction, useKeyboard, useMouse } from "@gwenjs/input";
import { Jump } from "../actions";

declare global {
  interface Window {
    /** What each frame read: the key Space, the left mouse button, the action Jump. */
    reads?: string[];
    /** Frames where Jump was just triggered. */
    jumps?: number;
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
  onUpdate(() => {
    // Read inside the update: an action read once outside it never changes.
    const jump = useAction(Jump);
    if (jump.isJustTriggered) window.jumps = (window.jumps ?? 0) + 1;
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

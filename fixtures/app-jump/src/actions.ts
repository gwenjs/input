import { bind, defineAction, defineInputContext, Keys, TouchGesture } from "@gwenjs/input";

export const Jump = defineAction("Jump", { type: "button" });
export const Swipe = defineAction("Swipe", { type: "button" });
export const Zoom = defineAction("Zoom", { type: "axis1d" });
export const Gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, TouchGesture.Tap()),
    bind(Swipe, TouchGesture.Swipe({ direction: "right" })),
    bind(Zoom, TouchGesture.Pinch()),
  ],
});

import {
  bind,
  defineAction,
  defineInputContext,
  Keys,
  TouchGesture,
  VirtualButton,
} from "@gwenjs/input";

export const Jump = defineAction("Jump", { type: "button" });
export const Swipe = defineAction("Swipe", { type: "button" });
export const Zoom = defineAction("Zoom", { type: "axis1d" });
export const Fire = defineAction("Fire", { type: "button" });
export const Gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, TouchGesture.Tap()),
    bind(Swipe, TouchGesture.Swipe({ direction: "right" })),
    bind(Zoom, TouchGesture.Pinch()),
    bind(Fire, VirtualButton("fire")),
  ],
});

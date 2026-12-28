import {
  bind,
  Composite,
  defineAction,
  defineInputContext,
  Keys,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
} from "@gwenjs/input";

export const Jump = defineAction("Jump", { type: "button" });
export const Swipe = defineAction("Swipe", { type: "button" });
export const Zoom = defineAction("Zoom", { type: "axis1d" });
export const Fire = defineAction("Fire", { type: "button" });
export const Steer = defineAction("Steer", { type: "axis1d" });
export const Gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, TouchGesture.Tap()),
    bind(Swipe, TouchGesture.Swipe({ direction: "right" })),
    bind(Zoom, TouchGesture.Pinch()),
    bind(Fire, VirtualButton("fire")),
    bind(Steer, VirtualJoystick("stick", { axis: "x" })),
    bind(Steer, Composite({ negative: Keys.ArrowLeft, positive: Keys.ArrowRight })),
  ],
});

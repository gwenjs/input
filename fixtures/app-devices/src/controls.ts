import {
  bind,
  Composite,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  GyroAxis,
  Keys,
  MouseButton,
  TouchGesture,
  VirtualButton,
} from "@gwenjs/input";
import { Attack, Fire, Jump, Lean, Steer, Zoom } from "./actions";

export const keys = defineInputContext("keys", {
  priority: 0,
  bindings: [
    bind(Steer, Composite({ negative: Keys.ArrowLeft, positive: Keys.ArrowRight })),
    bind(Attack, MouseButton.Left),
  ],
});
export const pads = defineInputContext("pads", {
  priority: 0,
  bindings: [
    bind(Steer, GamepadStick.LeftX),
    bind(Jump, GamepadButtons.South),
    bind(Zoom, TouchGesture.Pinch()),
    bind(Lean, GyroAxis.Roll),
    bind(Fire, VirtualButton("fire")),
  ],
});

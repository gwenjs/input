import { defineAction } from "@gwenjs/input";

export const Steer = defineAction("Steer", { type: "axis1d" });
export const Jump = defineAction("Jump", { type: "button" });
export const Zoom = defineAction("Zoom", { type: "axis1d" });
export const Lean = defineAction("Lean", { type: "axis1d" });
export const Attack = defineAction("Attack", { type: "button" });
export const Fire = defineAction("Fire", { type: "button" });
export const Swap = defineAction("Swap", { type: "button" });

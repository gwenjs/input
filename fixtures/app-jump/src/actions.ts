import { bind, defineAction, defineInputContext, Keys } from "@gwenjs/input";

export const Jump = defineAction("Jump", { type: "button" });
export const Gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space)],
});

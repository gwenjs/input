// The contexts of the game of tests/module-contexts.test.ts. `gwen.config.ts` imports this file in
// Node; the game imports it again, as the browser bundle does: two evaluations, two sets of values.
import { defineAction } from "../../src/actions/define-action.js";
import { defineInputSchema } from "../../src/actions/define-input-schema.js";
import { Keys } from "../../src/constants/keys.js";
import { bind } from "../../src/contexts/binding.js";
import { Composite2D } from "../../src/contexts/composite.js";
import { defineInputContext } from "../../src/contexts/define-input-context.js";
import { ChordedWith } from "../../src/interactions/chorded-with.js";
import { Press } from "../../src/interactions/press.js";

export const Jump = defineAction("Jump", { type: "button" });
export const Dash = defineAction("Dash", { type: "button" });
export const Ok = defineAction("Ok", { type: "button" });

export const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Dash, Keys.D, { interactions: [ChordedWith(Jump, "isPressed"), Press()] }),
  ],
});
export const menu = defineInputContext("menu", { priority: 10, bindings: [bind(Ok, Keys.Enter)] });
/** What a kit exports: its contexts under their names. A game spreads them beside its own. */
export const controls = { gameplay };
/** The menu of a kit: another context, with the name of the menu of the game. */
export const kitMenu = defineInputContext("menu", { priority: 5, bindings: [bind(Dash, Keys.D)] });
/** The controls of a second kit: a `Jump` too, on an axis. */
export const flight = defineInputContext("flight", {
  priority: 0,
  bindings: [bind(defineAction("Jump", { type: "axis1d" }), Keys.W)],
});
/** Actions and context in one declaration: a key, a source object, a source with an interaction. */
export const { actions: driving, context: vehicle } = defineInputSchema("vehicle", {
  priority: 0,
  actions: {
    Horn: { type: "button", bindings: [Keys.H, Keys.J] },
    Move: {
      type: "axis2d",
      bindings: [Composite2D({ up: Keys.I, down: Keys.K, left: Keys.U, right: Keys.O })],
    },
    Boost: {
      type: "button",
      bindings: [{ source: Keys.B, interactions: [ChordedWith(Jump, "isPressed"), Press()] }],
    },
  },
});

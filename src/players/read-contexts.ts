import type { PlayerInput } from "./player-input.js";

// Build flags set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENE_STACK = typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true;
const SCENE_KEEPALIVE =
  typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true;
const SUSPENDS = SCENE_STACK || SCENE_KEEPALIVE;

/** The contexts of the player whose bindings are read: active, and not suspended by a scene. */
export function readContexts(player: PlayerInput): readonly string[] {
  const names = player._context.activeContextNames;
  return SUSPENDS ? names.filter((name) => !player._suspended?.has(name)) : names;
}

/**
 * Ticket #65, point 5: a binding whose interactions are only conditions (`AllOf`, `ChordedWith`)
 * starts its action as `Press()` does. Real engine, real input plugin, DOM key events.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  ChordedWith,
  defineAction,
  defineInputContext,
  Hold,
  Keys,
  Press,
} from "../src/index.js";
import type { InteractionDescriptor } from "../src/index.js";
import { closeWorlds, frame, openWorld, read, type World } from "./fixtures/touch-world.js";

const undo = defineAction("CaUndo", { type: "button" });
const sprint = defineAction("CaSprint", { type: "button" });

/** `undo` on `Keys.Z` with these interactions, and `sprint` on the left Shift key. */
const world = (...interactions: InteractionDescriptor[]): Promise<World> =>
  openWorld({
    contexts: [
      defineInputContext("ca", {
        priority: 0,
        bindings: [bind(undo, Keys.Z, { interactions }), bind(sprint, Keys.ShiftLeft)],
      }),
    ],
  });
/** What `undo` reads after each change: `+KeyZ` presses, `-KeyZ` releases, `` waits one frame. */
async function play(w: World, ...changes: string[]): Promise<string[]> {
  const seen: string[] = [];
  for (const change of changes) {
    const type = change.startsWith("+") ? "keydown" : "keyup";
    if (change !== "") w.target.dispatchEvent(new KeyboardEvent(type, { code: change.slice(1) }));
    await frame(w);
    seen.push(read(w, undo));
  }
  return seen;
}

afterEach(closeWorlds);

describe("a condition as the only interaction (#65)", () => {
  it("A5 AllOf alone, the example of the guide: triggers one time when both keys are down", async () => {
    const w = await world(AllOf(Keys.ControlLeft));
    const seen = await play(w, "+KeyZ", "-KeyZ", "+ControlLeft", "+KeyZ", "", "-KeyZ", "");
    expect(seen).toEqual(["---", "---", "---", "PT-", "P--", "--R", "---"]);
  });

  it("A5 AllOf alone: the modifier released ends the press", async () => {
    const w = await world(AllOf(Keys.ControlLeft, Keys.AltLeft));
    const seen = await play(w, "+ControlLeft", "+KeyZ", "+AltLeft", "-ControlLeft", "+ControlLeft");
    expect(seen).toEqual(["---", "---", "PT-", "--R", "PT-"]);
  });

  it('A5 ChordedWith(action, "isPressed") alone: triggers while the other action is pressed', async () => {
    const w = await world(ChordedWith(sprint, "isPressed"));
    const seen = await play(w, "+KeyZ", "-KeyZ", "+ShiftLeft", "+KeyZ", "", "-ShiftLeft");
    expect(seen).toEqual(["---", "---", "---", "PT-", "P--", "--R"]);
  });

  it('A5 ChordedWith(action, "isJustTriggered") alone: pressed in the frame the other one starts', async () => {
    const w = await world(ChordedWith(sprint, "isJustTriggered"));
    expect(await play(w, "+KeyZ", "+ShiftLeft", "", "")).toEqual(["---", "PT-", "--R", "---"]);
  });

  it("A5 both conditions with no other interaction: both must be true", async () => {
    const w = await world(AllOf(Keys.ControlLeft), ChordedWith(sprint, "isPressed"));
    const seen = await play(w, "+KeyZ", "+ControlLeft", "+ShiftLeft", "-ControlLeft");
    expect(seen).toEqual(["---", "---", "PT-", "--R"]);
  });

  it("a condition beside another interaction keeps the rule of that interaction", async () => {
    const pressed = await world(AllOf(Keys.ControlLeft), Press());
    const held = await world(AllOf(Keys.ControlLeft), Hold({ holdTime: 0.04 }));
    const keys = ["+ControlLeft", "+KeyZ", "", "", ""];
    expect([await play(pressed, ...keys), await play(held, ...keys)]).toEqual([
      ["---", "PT-", "P--", "P--", "P--"],
      ["---", "---", "---", "PT-", "P--"],
    ]);
  });
});

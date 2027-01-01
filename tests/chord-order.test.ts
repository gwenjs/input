/**
 * Ticket #175: an action with a `ChordedWith` is read after the action that it names, whatever the
 * order of the bindings. Real engine, real input plugin, DOM events.
 */
import { describe, expect, it } from "vitest";
import { bind, ChordedWith, defineAction, Keys } from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import { planOf } from "../src/players/frame-plan.js";
import { openLevels } from "./fixtures/levels-world.js";

const jump = defineAction("OrJump", { type: "button" });
const save = defineAction("OrSave", { type: "button" });
const ctrl = defineAction("OrCtrl", { type: "button" });
const fire = defineAction("OrFire", { type: "button" });
const walk = defineAction("OrWalk", { type: "axis1d" });
const ok = defineAction("OrOk", { type: "button" });

const withAction = (named: typeof jump) => ({ interactions: [ChordedWith(named, "isPressed")] });
const ofCtrl = bind(ctrl, Keys.ControlLeft);
/** `Save` is on S with `Ctrl`, and `Jump` on A with `Save`. */
const ofSave = bind(save, Keys.S, withAction(ctrl));
const ofJump = bind(jump, Keys.A, withAction(save));

/** What `action` reads as the keys go down one after the other, a frame each. */
async function read(
  w: Awaited<ReturnType<typeof openLevels>>,
  action: typeof jump,
  keys: string[],
): Promise<string> {
  const seen: string[] = [];
  for (const key of keys) {
    w.down(key);
    seen.push(await w.frame(action));
  }
  return seen.join(" ");
}
const chordKeys = [Keys.ControlLeft, Keys.S, Keys.A];

describe("#175 the order of the bindings does not silence a chain of ChordedWith", () => {
  it("Jump needs Save, that needs Ctrl: Jump starts in each order of the three", async () => {
    const orders = [
      [ofJump, ofSave, ofCtrl],
      [ofJump, ofCtrl, ofSave],
      [ofSave, ofJump, ofCtrl],
      [ofSave, ofCtrl, ofJump],
      [ofCtrl, ofJump, ofSave],
      [ofCtrl, ofSave, ofJump],
    ];
    const readings: string[] = [];
    for (const bindings of orders)
      readings.push(await read(await openLevels({ game: [0, bindings] }), jump, chordKeys));
    expect(readings).toEqual(orders.map(() => "--- --- PJ-"));
  });

  it("a chain of three ChordedWith, from the last to the first: it starts", async () => {
    const ofFire = bind(fire, Keys.F, withAction(jump));
    const w = await openLevels({ game: [0, [ofFire, ofJump, ofSave, ofCtrl]] });
    expect(await read(w, fire, [...chordKeys, Keys.F])).toBe("--- --- --- PJ-");
  });

  it("a chain between two contexts: Jump of the game needs Save of the menu, and it starts", async () => {
    const w = await openLevels({ game: [0, [ofJump]], menu: [10, [ofSave, ofCtrl]] });
    expect(await read(w, jump, chordKeys)).toBe("--- --- PJ-");
  });

  it("rebind() of the action in the middle: the chain starts with the new key", async () => {
    const w = await openLevels({ game: [0, [ofJump, ofSave, ofCtrl]] });
    expect(w.player.rebind(save, 0, Keys.W)).toBe(true);
    expect(await read(w, jump, [Keys.ControlLeft, Keys.W, Keys.A])).toBe("--- --- PJ-");
  });

  it("two actions that name each other: the first one declared is read first, so the second starts", async () => {
    // Each has a key with no condition too.
    const pair = (a: typeof jump, b: typeof jump, free: string, both: string): BindingEntry[] => [
      bind(a, free),
      bind(a, both, withAction(b)),
    ];
    const game = [...pair(jump, save, Keys.D, Keys.A), ...pair(save, jump, Keys.W, Keys.S)];
    expect(await read(await openLevels({ game: [0, game] }), save, [Keys.D, Keys.S])).toBe(
      "--- PJ-",
    );
    expect(await read(await openLevels({ game: [0, game] }), jump, [Keys.W, Keys.A])).toBe(
      "--- ---",
    );
  });

  it("an action that needs one of two that name each other, declared before them: it starts", async () => {
    const back = bind(save, Keys.S, withAction(ctrl));
    const forth = bind(ctrl, Keys.ControlLeft, withAction(save));
    const w = await openLevels({ game: [0, [ofJump, bind(save, Keys.W), back, forth]] });
    expect(await read(w, jump, [Keys.W, Keys.A])).toBe("--- PJ-");
  });

  it("the actions with no ChordedWith keep their order, and a chain comes in its own", async () => {
    const ofFire = bind(fire, Keys.F, withAction(ctrl));
    const ofWalk = bind(walk, Keys.D);
    const w = await openLevels({ game: [0, [ofFire, ofWalk, ofSave, bind(ok, Keys.K), ofCtrl]] });
    expect(planOf(w.player).map(({ ref }) => ref.id)).toEqual(
      [walk, ok, ctrl, fire, save].map(({ id }) => id),
    );
  });
});

/**
 * Ticket #149: the push that chooses a stick is no press of its action. `rebind()` gives a stick
 * that is held to a button action, on the real engine, with a connected gamepad.
 */
import { afterEach, describe, expect, it } from "vitest";
import { AllOf, bind, defineAction, GamepadStick, Keys } from "../src/index.js";
import type { BindingEntry, BindingSource } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

const jump = defineAction("RsJump", { type: "button" });
const walk = defineAction("RsWalk", { type: "axis1d" });
const other = defineAction("RsOther", { type: "button" });
afterEach(closeLevels);

/**
 * Plays `script` with `Jump` on `entry`: `p` pushes the stick, `o` lets it go, `s` holds Shift, `k`
 * presses K, `!` gives `source` to `Jump`, `c` captures the next input. Gives what `Jump` reads in
 * each frame, a `.`.
 */
async function play(script: string, source: BindingSource, entry: BindingEntry): Promise<string> {
  const w = await openLevels({ game: [0, [entry, bind(walk, Keys.W), bind(other, Keys.K)]] });
  const seen: string[] = [];
  for (const step of script)
    if (step === ".") seen.push(await w.frame(jump));
    else if (step === "p") w.pad.axes[0] = 1;
    else if (step === "o") w.pad.axes[0] = 0;
    else if (step === "s") w.down(Keys.ShiftLeft);
    else if (step === "k") w.down(Keys.K);
    else if (step === "!") w.player.rebind(jump, 0, source);
    else void w.player.captureNextInput();
  return seen.join(" ");
}

describe.each([
  ["GamepadStick.Left", GamepadStick.Left],
  ["GamepadStick.LeftX", GamepadStick.LeftX],
])("#149 rebind() to %s that is held", (_, stick) => {
  const onSpace = bind(jump, Keys.Space);

  it("is no press until the stick is released once, and a stick at rest acts at once", async () => {
    const read = [
      await play(".p..!...o.p..", stick, onSpace),
      await play(".!.p..", stick, onSpace),
    ];
    expect(read).toEqual(["--- --- --- --- --- --- --- PJ- P--", "--- --- PJ- P--"]);
  });

  it("with an `AllOf` the stick waits, and Shift does not", async () => {
    const chord = bind(jump, Keys.Space, { interactions: [AllOf(Keys.ShiftLeft)] });
    const read = [await play("p.!.s..o.p.", stick, chord), await play("s.p.!..o.p.", stick, chord)];
    expect(read).toEqual(["--- --- --- --- --- PJ-", "--- --- --- --- --- PJ-"]);
  });

  it("sees the release in the frame that ends the capture of the next control", async () => {
    expect(await play("p.!.c.ok.p.", stick, onSpace)).toBe("--- --- --- --- PJ-");
  });
});

it("#149 an axis reads the held stick at once, and a button does not", async () => {
  const w = await openLevels({ game: [0, [bind(jump, Keys.Space), bind(walk, Keys.W)]] });
  w.pad.axes[0] = 1;
  await w.frame(jump);
  for (const action of [jump, walk]) w.player.rebind(action, 0, GamepadStick.LeftX);
  expect([await w.frame(jump), w.player.action(walk).value]).toEqual(["---", 1]);
  // The button waits. The axis keeps nothing: a stick that never rests would leave it for ever.
  expect(w.player._locked?.size).toBe(1);
});

it.each([
  ["a release", []],
  ["a release and a new press", [Keys.Space]],
])(
  "#149 a context opens on a held key: %s in the frame that ends a capture counts",
  async (_, again) => {
    const w = await openLevels(
      { menu: [1, [bind(other, Keys.K)]], game: [0, [bind(jump, Keys.Space)]] },
      ["menu"],
    );
    w.down(Keys.Space);
    await w.frame(jump);
    w.player.activateContext("game");
    const seen = [await w.frame(jump)];
    void w.player.captureNextInput();
    w.up(Keys.Space);
    w.down(Keys.K, ...again);
    // The capture ends here: no binding is read.
    await w.frame(jump);
    if (again.length === 0) w.down(Keys.Space);
    seen.push(await w.frame(jump), await w.frame(jump));
    expect(seen).toEqual(["---", "PJ-", "P--"]);
  },
);

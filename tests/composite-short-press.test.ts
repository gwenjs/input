/**
 * Ticket #158: a key of a composite goes down and up between two frames. The button action reads
 * what a longer press gives, with the two edges in one frame, as on a key alone. Real engine, real
 * input plugin and DOM events.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  Clamp,
  Composite,
  Composite2D,
  DeadZone,
  defineAction,
  Keys,
  MouseButton,
  Press,
  Release,
  Smooth,
  Tap,
  Toggle,
} from "../src/index.js";
import type { BindingEntry, BindingSource } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

const jump = defineAction("CsJump", { type: "button" });
const walk = defineAction("CsWalk", { type: "axis1d" });
const ok = defineAction("CsOk", { type: "button" });
const sides = Composite({ negative: Keys.A, positive: Keys.D });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
afterEach(closeLevels);

/** Goes down with its small letter, and up with its capital. */
const codes: Record<string, string> = {
  a: Keys.A,
  d: Keys.D,
  w: Keys.W,
  s: Keys.S,
  h: Keys.ShiftLeft,
  l: MouseButton.Left,
};

/**
 * Plays `script` with `Jump` on `source`. A letter of `codes` is a key. `m` opens a menu that has D,
 * `M` closes it, and `G` and `g` close and open the game. `!` gives the same source to `Jump` with `rebind()`. Gives what `Jump` reads in
 * each frame, a `.`: pressed, just triggered, just released, and `>` when `Walk`, on A and D, is 1.
 */
async function play(
  source: BindingSource,
  script: string,
  options: Partial<Pick<BindingEntry, "interactions" | "processors">> = {},
): Promise<string> {
  const entry = bind(jump, source, {
    interactions: [...(options.interactions ?? [])],
    processors: [...(options.processors ?? [])],
  });
  const w = await openLevels(
    { menu: [1, [bind(ok, Keys.D)]], game: [0, [entry, bind(walk, sides)]] },
    ["game"],
  );
  const seen: string[] = [];
  for (const step of script) {
    const code = codes[step.toLowerCase()];
    if (step === ".")
      seen.push((await w.frame(jump)) + (w.player.action(walk).value === 1 ? ">" : ""));
    else if (step === "g") w.player.activateContext("game");
    else if (step === "G") w.player.deactivateContext("game");
    else if (step === "m") w.player.activateContext("menu");
    else if (step === "M") w.player.deactivateContext("menu");
    else if (step === "!") w.player.rebind(jump, 0, source);
    else if (code === undefined) throw new Error(step);
    else if (step === step.toLowerCase()) w.down(code);
    else w.up(code);
  }
  return seen.join(" ");
}

describe("#158 a press of a composite that is shorter than the frame", () => {
  it.each([
    ["Press", Press(), "--- -JR ---", "PJ-> PJR> P-->"],
    ["Tap", Tap(), "--- -J- --R", "---> -JR> --->"],
    ["Release", Release(), "--- PJR ---", "--R> -JR> --->"],
    ["Toggle", Toggle(), "--- PJ- P--", "PJ-> --R> --->"],
  ])("%s reads it as on a key alone", async (_, interaction, short, again) => {
    for (const source of [Keys.D, sides, wasd]) {
      const read = [
        await play(source, ".dD..", { interactions: [interaction] }),
        await play(source, "d.Dd..", { interactions: [interaction] }),
      ];
      expect(read).toEqual([short, again]);
    }
  });

  it("sees a mouse button, and two keys", async () => {
    const mouse = Composite({ negative: Keys.A, positive: MouseButton.Left });
    const read = [
      await play(mouse, ".lL.."),
      await play(wasd, ".wdWD.."),
      await play(wasd, "wd.WDwd.."),
      // One after the other, though they are opposite.
      await play(sides, ".adAD.."),
    ];
    expect(read).toEqual(["--- -JR ---", "--- -JR ---", "PJ-> PJR> P-->", "--- -JR ---"]);
  });

  it("with another key held, gives the edges of a longer press", async () => {
    // A is let go for the time of D: the two give 0.
    expect(await play(sides, "a.d.D..")).toBe("PJ- --R PJ- P--");
    expect(await play(sides, "a.dD..")).toBe("PJ- PJR P--");
    // D is let go: A alone presses.
    expect(await play(sides, "ad.D.d..")).toBe("--- PJ- --R ---");
    expect(await play(sides, "ad.Dd..")).toBe("--- -JR ---");
    expect(await play(wasd, "ws.Ss..")).toBe("--- -JR ---");
    // W holds the action all the time.
    expect(await play(wasd, "w.d.D..")).toBe("PJ- P--> P-- P--");
    expect(await play(wasd, "w.dD..")).toBe("PJ- P-- P--");
    // The order of A and S is not known: together with W they can hold it too.
    expect(await play(wasd, "w.asSA..dD.")).toBe("PJ- P-- P-- P--");
  });

  it("in the frame where a menu takes D, a short press of W is one", async () => {
    const read = [
      await play(wasd, ".mwW.."),
      await play(wasd, ".mwW..", { interactions: [Toggle()] }),
      // The menu takes D, that holds the `Tap`. W is not of the menu: it is a tap, as a frame later.
      await play(wasd, "d.mwW..", { interactions: [Tap()] }),
      await play(wasd, "d.m.wW..", { interactions: [Tap()] }),
      // W is not of the menu. S ends the `Tap`, not the menu: it is one, as a frame later.
      await play(wasd, "w.msS..", { interactions: [Tap()] }),
      await play(wasd, "w.m.sS..", { interactions: [Tap()] }),
      // The game closed with W down, and opens again: W is over.
      await play(wasd, "w.G.W.gmsS..", {}),
    ];
    expect(read).toEqual([
      "--- -JR ---",
      "--- PJ- P--",
      "---> -J- --R",
      "---> --- -J- --R",
      "--- -JR ---",
      "--- --- -JR ---",
      "PJ- --- --- -JR ---",
    ]);
  });

  it("with `Smooth`, a key that is still read as down hides the short press", async () => {
    const processors = [Smooth(0.5)];
    const read = [
      await play(sides, ".dD..", { processors }),
      // A longer press of D does not bring the value to 0.
      await play(sides, "a....d.D..", { processors }),
      await play(sides, "a....dD..", { processors }),
      await play(sides, "d..D.dD..", { processors }),
      // It is not a press yet, and D up and down does not make one.
      await play(sides, "d.Dd....", { processors: [Smooth(0.3), DeadZone(0.7)] }),
    ];
    expect(read).toEqual([
      "--- -JR ---",
      "PJ- P-- P-- P-- P-- P-- P--",
      "PJ- P-- P-- P-- P-- P--",
      "PJ-> P--> P-- P-- P--",
      "---> ---> ---> PJ-> P-->",
    ]);
  });

  it("starts nothing for a key that a menu has, and starts after it", async () => {
    expect(await play(sides, "m.dD..M.dD..")).toBe("--- --- --- --- -JR ---");
    // The menu has D, and D is down: W is a press all the same.
    expect(await play(wasd, "m.d.wW..")).toBe("--- --- -JR ---");
  });

  it("starts nothing for a key that waits for its release, and starts after it", async () => {
    // Chosen by a short press, then a new one.
    expect(await play(sides, ".dD!..dD..")).toBe("--- --- --- -JR ---");
    // D is let go and pressed again: a new press, though W waits (#163).
    expect(await play(wasd, "wd.!.Dd..WD.dD..")).toBe("PJ-> ---> PJ-> P--> --R -JR ---");
    // W, held since `rebind()`, starts nothing when D is let go.
    expect(await play(wasd, "wd.!.Dd.D..W.w.")).toBe("PJ-> ---> PJ-> --R --- --- PJ-");
  });

  it("follows `AllOf` and the processors", async () => {
    const interactions = [AllOf(Keys.ShiftLeft)];
    expect(await play(sides, ".dD.h.dD..", { interactions })).toBe("--- --- --- -JR ---");
    // Only D is a press of the action.
    const processors = [Clamp(0, 1)];
    expect(await play(sides, ".aA..dD..", { processors })).toBe("--- --- --- -JR ---");
  });
});

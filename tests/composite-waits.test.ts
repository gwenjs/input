/**
 * Ticket #163: a key of a composite that waits for its release is at rest for all the rest too: for
 * `Smooth` and for a `Toggle`. A virtual button of a composite holds back the whole action. Real
 * engine, real input plugin, DOM events.
 */
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import { describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import { bind, defineAction, defineInputContext } from "../src/index.js";
import { Clamp, InputPlugin, Smooth, Tap, Toggle } from "../src/index.js";
import type { BindingEntry, InputPluginConfig } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";
import { makePad } from "./fixtures/pad.js";
import { A, touchEvent } from "./fixtures/touch-world.js";

const jump = defineAction("CwJump", { type: "button" });
/** As a saved file, or JavaScript, gives them: a number is a button of the gamepad. */
const keys = '"_type": "composite2d", "up": "KeyW", "down": "KeyS"';
const wasd = JSON.parse(`{ ${keys}, "left": "KeyA", "right": "KeyD" }`);
const withButton = JSON.parse(
  `{ ${keys}, "left": 0, "right": { "_type": "virtual:button", "id": "v" } }`,
);
const withPad = JSON.parse(`{ ${keys}, "left": 0, "right": "KeyD" }`);

/**
 * A small letter goes down, its capital goes up: `v` is the virtual button, `x` the button 0 of the
 * gamepad, the others are keys. `2` changes the scene, `5` covers it with a modal and `6` comes back.
 * `p` takes the gamepad from the player and gives it back. With `false`, the first scene has the
 * context: the modal covers it.
 */
async function play(
  entry: BindingEntry,
  script: string,
  lock: InputPluginConfig["lockHeldOnSceneChange"] = true,
): Promise<string> {
  const pad = makePad();
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  try {
    const { engine } = handle;
    const eventTarget = new EventTarget();
    const virtualButtons = [{ id: "v", label: "v", position: { x: 50, y: 50 } }];
    await engine.use(
      InputPlugin({
        contexts: { game: defineInputContext("game", { priority: 0, bindings: [entry] }) },
        defaultActiveContexts: lock === false ? [] : ["game"],
        eventTarget,
        lockHeldOnSceneChange: lock,
        touch: { forceVirtualControls: true, virtualButtons },
      }),
    );
    await engine.startExternal();
    const player = engine.inject("input").player(0);
    const first = defineScene("CwFirst", () => {
      if (lock === false) player.activateContext("game");
    });
    const next = defineScene("CwNext", () => {});
    const modal = defineScene("CwModal", () => {}, { overlay: "modal" });
    const all = [first, next, modal];
    await startScenes(engine, (r) => all.forEach((scene) => r.register(scene)), "CwFirst");
    const stack = engine.run(() => useScenes());
    const button = document.getElementById("gwen-input-overlay")?.children[0];
    const steps: Record<string, () => unknown> = {
      "2": () => stack.replace("CwNext"),
      "5": () => stack.push("CwModal"),
      "6": () => stack.back(),
      p: () => [1, 0].forEach((slot) => player.assignDevice("gamepad", slot)),
      v: () => button?.dispatchEvent(touchEvent("touchstart", [A], [A])),
      V: () => button?.dispatchEvent(touchEvent("touchend", [A], [])),
    };
    const seen: string[] = [];
    for (const step of script) {
      const down = step === step.toLowerCase();
      if (step === ".") {
        await engine.advance(1 / 60);
        seen.push(readButton(player, jump));
      } else if (steps[step]) await steps[step]();
      else if (step === "x" || step === "X")
        pad.buttons[0] = { pressed: down, touched: down, value: Number(down) };
      else {
        const code = `Key${step.toUpperCase()}`;
        eventTarget.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
      }
    }
    return seen.join(" ");
  } finally {
    await handle.dispose();
    Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  }
}

describe("#163 a virtual button in a composite", () => {
  it("acts while W waits, and starts nothing when it is held too", async () => {
    const entry = bind(jump, withButton);
    const read = [
      await play(entry, "w.2.v.V.W.w."),
      // Held with W at a scene change, then with S when the player gets the gamepad.
      await play(entry, "wv.2..W..V.v."),
      await play(entry, "sv.p..S..V.v."),
      // The scene changes a second time while W waits.
      await play(entry, "w.2.v.2.V.v."),
    ];
    expect(read).toEqual([
      "PJ- --- PJ- --R --- PJ-",
      "PJ- --- --- --- --- --- PJ-",
      "PJ- --- --- --- --- --- PJ-",
      "PJ- --- PJ- --- --- PJ-",
    ]);
  });
});

describe("#163 a key that waits is at rest", () => {
  it("for `Smooth`: a key let go under a modal leaves nothing when the game comes back", async () => {
    const entry = bind(jump, withPad, { processors: [Smooth(0.5)] });
    expect(await play(entry, "x.p.w.5W.6....X.", false)).toBe(
      "PJ- --- PJ- --- --- --- --- --- ---",
    );
  });

  it("for a `Toggle` that another key turned on, and a `Tap` that ended has no release", async () => {
    const interactions = [Tap()];
    const right = JSON.parse('{ "_type": "composite1d", "negative": "KeyA", "positive": "KeyD" }');
    const read = [
      await play(bind(jump, wasd, { interactions: [Toggle()] }), "d.2.w.W..2..D."),
      // D ends the `Tap` of A, and the scene changes with the two keys down.
      await play(bind(jump, wasd, { interactions }), "a.d.2..A.D."),
      // The same with A alone, that reads 0.
      await play(bind(jump, right, { interactions, processors: [Clamp(0, 1)] }), "d.aD.2..A."),
    ];
    expect(read).toEqual([
      "PJ- --- PJ- P-- P-- P-- P-- P--",
      "--- -J- --- --- --- ---",
      "--- -J- --- --- ---",
    ]);
  });
});

/**
 * Ticket #121: the player writes the same objects again in each frame. What a game or a recording
 * keeps does not change, and no action reads the result of another one. Real engine, real input
 * plugin and DOM key events.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  ChordedWith,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
} from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";

const move = defineAction("FsMove", { type: "axis2d" });
const turn = defineAction("FsTurn", { type: "axis1d" });
const jump = defineAction("FsJump", { type: "button" });
const ad = Composite({ negative: Keys.A, positive: Keys.D });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

async function game(contexts: InputPluginConfig["contexts"], active: string[]) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  await engine.use(InputPlugin({ contexts, defaultActiveContexts: active, eventTarget }));
  await engine.startExternal();
  const input = engine.inject("input");
  return {
    input,
    player: input.player(0),
    frame: () => engine.advance(16),
    key: (type: "keydown" | "keyup", code: string) =>
      eventTarget.dispatchEvent(new KeyboardEvent(type, { code })),
  };
}

describe("#121 the objects that a player writes again", () => {
  it("what the game keeps of a frame is the same after the next one", async () => {
    const bindings = [bind(move, wasd), bind(turn, ad), bind(jump, Keys.D)];
    const contexts = { game: defineInputContext("game", { priority: 0, bindings }) };
    const { player, frame, key } = await game(contexts, ["game"]);
    key("keydown", Keys.D);
    await frame();
    const kept = [player.action(move), player.action(turn), player.action(jump)];
    key("keyup", Keys.D);
    await frame();
    expect(player.action(move).value).toEqual({ x: 0, y: 0 });
    expect(kept).toMatchObject([
      { value: { x: 1, y: 0 }, rawValue: { x: 1, y: 0 } },
      { value: 1, rawValue: 1 },
      { isPressed: true, isJustTriggered: true, isJustReleased: false },
    ]);
  });

  it("a binding object that two open contexts share keeps its press", async () => {
    const shared = bind(jump, Keys.Space);
    const contexts = {
      a: defineInputContext("a", { priority: 0, bindings: [shared] }),
      b: defineInputContext("b", { priority: 0, bindings: [shared] }),
    };
    const { player, frame, key } = await game(contexts, ["a", "b"]);
    key("keydown", Keys.Space);
    await frame();
    expect(player.action(jump)).toMatchObject({ isPressed: true, isJustTriggered: true });
  });

  it("a key that a menu always takes stays taken when a condition takes another one", async () => {
    const shift = defineAction("FsShift", { type: "button" });
    const chord = { interactions: [ChordedWith(shift, "isPressed")] };
    const contexts = {
      game: defineInputContext("game", { priority: 0, bindings: [bind(turn, ad)] }),
      menu: defineInputContext("menu", {
        priority: 10,
        bindings: [bind(shift, Keys.ShiftLeft), bind(jump, Keys.A), bind(jump, Keys.D, chord)],
      }),
    };
    const { player, frame, key } = await game(contexts, ["game", "menu"]);
    key("keydown", Keys.A);
    key("keydown", Keys.D);
    await frame();
    expect(player.action(turn).value).toBe(1);
    key("keydown", Keys.ShiftLeft);
    await frame();
    expect(player.action(turn).value).toBe(0);
  });
});

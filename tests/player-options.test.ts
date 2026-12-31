/**
 * What the plugin and a player pass on to a game, one value at a time (#86). Real engine, real
 * plugin, DOM events.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { bind, defineAction, defineInputContext, GamepadStick, Keys } from "../src/index.js";
import type { BindingsSnapshot, InputPluginConfig } from "../src/index.js";
import { closeWorlds, frame, FRAME, openWorld } from "./fixtures/touch-world.js";

const Jump = defineAction("PoJump", { type: "button" });
const Move = defineAction("PoMove", { type: "axis2d" });
const game = defineInputContext("game", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space), bind(Move, GamepadStick.Left)],
});
const start = async (config: InputPluginConfig = {}) => {
  const w = await openWorld({ target: window, contexts: [game], config });
  return { w, input: w.handle.engine.inject("input") };
};
const chosen = (player: number, newBinding: string): BindingsSnapshot => ({
  version: 2,
  player,
  overrides: [{ actionId: "PoJump", context: "game", bindingIndex: 0, newBinding }],
});

afterEach(async () => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "getGamepads");
  await closeWorlds();
});

describe("the options of two players", () => {
  it("`initialBindings` gives each player their own keys", async () => {
    const { input } = await start({
      players: 2,
      initialBindings: [chosen(0, Keys.J), chosen(1, Keys.K)],
    });
    const key = (i: number) => input.player(i).getRemappableActions()[0]?.bindings[0]?.source;
    expect([key(0), key(1)]).toEqual([Keys.J, Keys.K]);
  });

  it("`onBindingsChanged` says which player changed a key, and keeps the options as `this`", async () => {
    const seen: unknown[] = [];
    const { input } = await start({
      players: 2,
      onBindingsChanged(player, snapshot) {
        seen.push([this.players, player, snapshot]);
      },
    });
    input.player(1).rebind(Jump, 0, Keys.K);
    input.player(0).rebind(Jump, 0, Keys.J);
    expect(seen).toEqual([
      [2, 1, chosen(1, Keys.K)],
      [2, 0, chosen(0, Keys.J)],
    ]);
  });
});

describe("the state of an action", () => {
  it("says how long a button is held", async () => {
    const { w, input } = await start();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.Space }));
    for (let i = 0; i < 3; i += 1) await frame(w);
    const { holdTime } = input.player(0).action(Jump);
    expect(holdTime).toBeGreaterThan(FRAME);
    expect(holdTime).toBeLessThan(4 * FRAME);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: Keys.Space }));
  });

  it("says the length of a stick", async () => {
    const pad = { connected: true, index: 0, axes: [0.3, -0.4, 0, 0], buttons: [] };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
    const { w, input } = await start();
    await frame(w);
    const { value, magnitude } = input.player(0).action(Move);
    expect(value).toEqual({ x: 0.3, y: -0.4 });
    expect(magnitude).toBeCloseTo(0.5, 10);
  });
});

it("requestMotionPermission() answers when a page sets DeviceOrientationEvent to null", async () => {
  vi.stubGlobal("DeviceOrientationEvent", null);
  const { input } = await start();
  expect(await input.requestMotionPermission()).toBe("granted");
});

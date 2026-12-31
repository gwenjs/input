/**
 * Ticket #65, points 1 and 2, in a production build (`__GWEN_DEV__` false): a source that cannot
 * drive the action is still refused at run time, with a short warning. Real engine.
 */
import { afterEach, expect, it, vi } from "vitest";
import { bind, defineAction, defineInputContext, GamepadStick, Keys } from "../src/index.js";
import { closeWorlds, openWorld } from "./fixtures/touch-world.js";

const steer = defineAction("DoSteer", { type: "axis1d" });

afterEach(async () => {
  vi.restoreAllMocks();
  await closeWorlds();
});

it("rebind() and importBindings() keep the key, and the warning has no fix", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const bindings = [bind(steer, Keys.A)];
  const w = await openWorld({ contexts: [defineInputContext("do", { priority: 0, bindings })] });
  const player = w.handle.engine.inject("input").player(0);
  const changed = player.rebind(steer, 0, GamepadStick.Left);
  const newBinding = GamepadStick.Left;
  player.importBindings({
    version: 2,
    player: 0,
    overrides: [{ actionId: steer.name, context: "do", bindingIndex: 0, newBinding }],
  });
  const logged = warn.mock.calls.map((call) => call.map(String).join(" "));
  expect([changed, player.getRemappableActions()[0]?.bindings[0]?.source]).toEqual([false, Keys.A]);
  expect(logged.length).toBe(2);
  for (const line of logged) {
    expect(line).toMatch(
      /"DoSteer"( in context "do")? not changed: the source does not have the axes/,
    );
    expect(line).not.toContain("GamepadStick");
  }
});

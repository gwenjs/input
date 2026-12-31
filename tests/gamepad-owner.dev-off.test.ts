/** Ticket #123, in a production build: the last player assigned has the gamepad, with no warning. */
import { afterEach, expect, it, vi } from "vitest";
import { bind, defineAction, GamepadButtons } from "../src/index.js";
import { closeLevels, openLevels, readButton } from "./fixtures/levels-world.js";

const jump = defineAction("GoOffJump", { type: "button" });

afterEach(async () => {
  await closeLevels();
  vi.restoreAllMocks();
});

it("two players with one slot: the last one reads the gamepad, and nothing is told", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const w = await openLevels({ game: [0, [bind(jump, GamepadButtons.South)]] }, undefined, 2);
  w.input.player(0).assignDevice("gamepad", 0);
  w.press(GamepadButtons.South, true);
  await w.frame();
  const read = [0, 1].map((i) => readButton(w.input.player(i), jump));
  expect({ read, told: warn.mock.calls }).toEqual({ read: ["PJ-", "---"], told: [] });
});

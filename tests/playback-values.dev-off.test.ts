/**
 * Ticket #88 in a production build (`__GWEN_DEV__` false): a recorded value that is not of the type of
 * its action is ignored too, with the same warning. Real engine.
 */
import { afterEach, expect, it, vi } from "vitest";
import { bind, defineAction, defineInputContext, GamepadStick } from "../src/index.js";
import type { InputRecording } from "../src/index.js";
import { closeWorlds, openWorld } from "./fixtures/touch-world.js";

const move = defineAction("PdMove", { type: "axis2d" });

afterEach(async () => {
  vi.restoreAllMocks();
  await closeWorlds();
});

it("the action is at rest, and the warning names it", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const bindings = [bind(move, GamepadStick.Left)];
  const w = await openWorld({ contexts: [defineInputContext("pd", { priority: 0, bindings })] });
  const { engine } = w.handle;
  const recording: InputRecording = {
    version: 1,
    frameCount: 3,
    targetFps: 60,
    playerCount: 1,
    actionNames: ["PdMove"],
    frames: [{ index: 0, changes: [{ player: 0, actionIndex: 0, value: true }] }],
  };
  const { playback } = engine.inject("input");
  playback.load(recording);
  playback.play();
  await engine.advance(1 / 60);
  const { value, magnitude } = engine.inject("input").player(0).action(move);
  expect({ value, magnitude }).toEqual({ value: { x: 0, y: 0 }, magnitude: 0 });
  expect(warn.mock.calls.flat().map(String).join()).toContain('action "PdMove" is "axis2d"');
});

/**
 * Ticket #122: `touch.enabled` and `gyro.enabled` turn their device off. Real engine.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  GyroAxis,
  InputPlugin,
  MotionGesture,
  TouchGesture,
} from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";
import { touchEvent } from "./fixtures/touch-world.js";

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

const tap = defineAction("Tap", { type: "button" });
const lean = defineAction("Lean", { type: "button" });
const roll = defineAction("Roll", { type: "axis1d" });
const play = defineInputContext("play", {
  priority: 0,
  bindings: [
    bind(tap, TouchGesture.Tap()),
    bind(lean, MotionGesture.Tilt({ axis: "roll", degrees: 5 })),
    bind(roll, GyroAxis.Roll),
  ],
});

async function start(given: Partial<InputPluginConfig>) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const eventTarget = new EventTarget();
  await handle.engine.use(InputPlugin({ contexts: { play }, eventTarget, ...given }));
  await handle.engine.startExternal();
  const input = handle.engine.inject("input");
  return { input, player: input.player(0), eventTarget, engine: handle.engine };
}

const tilt = () =>
  window.dispatchEvent(
    Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 0, gamma: 30 }),
  );

const cases: [string, boolean | null | undefined, boolean][] = [
  ["false", false, false],
  ["true", true, true],
  ["nothing", undefined, true],
  // From JavaScript: `null` is as no value.
  ["null", null, true],
];

describe("#122 touch.enabled", () => {
  it.each(cases)("%s: a finger and a tap are read or not", async (_, enabled, read) => {
    const touch = {};
    Object.assign(touch, { enabled });
    const { input, player, eventTarget, engine } = await start({ touch });
    const finger = { id: 1, x: 10, y: 10 };
    eventTarget.dispatchEvent(touchEvent("touchstart", [finger], [finger]));
    const down = input.touch.isTouching();
    eventTarget.dispatchEvent(touchEvent("touchend", [finger], []));
    await engine.advance(1 / 60);
    expect({ down, tap: player.action(tap).isJustTriggered }).toEqual({ down: read, tap: read });
  });
});

it.each([
  [false, false],
  [true, true],
])("#122 touch.enabled %s: the debug API says if the touch is there", async (enabled, there) => {
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  const { input } = await start({ touch: { enabled } });
  expect(input.debug?.getSnapshot().devices.touch).toBe(there);
});

describe("#122 gyro.enabled", () => {
  const gyroOf = (enabled: boolean | null | undefined) => {
    const gyro = { smoothing: 1, deadZone: 0 };
    Object.assign(gyro, { enabled });
    return gyro;
  };

  it.each(cases)("%s: the orientation is read or not", async (_, enabled, read) => {
    const { input, player, engine } = await start({ gyro: gyroOf(enabled) });
    tilt();
    await engine.advance(1 / 60);
    await engine.advance(1 / 60);
    expect({
      available: input.gyro.isAvailable,
      roll: player.action(roll).value !== 0,
      lean: player.action(lean).isPressed,
    }).toEqual({ available: read, roll: read, lean: read });
  });

  it.each([
    ["false", false, "unavailable", 0],
    ["true", true, "granted", 1],
  ])("%s: the player is asked for the permission or not", async (_, enabled, answer, asked) => {
    const requestPermission = vi.fn(async () => "granted");
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission });
    const { input, engine } = await start({ gyro: gyroOf(enabled) });
    expect(await input.requestMotionPermission()).toBe(answer);
    expect(requestPermission).toHaveBeenCalledTimes(asked);
    tilt();
    await engine.advance(1 / 60);
    expect(input.gyro.isAvailable).toBe(enabled);
  });
});

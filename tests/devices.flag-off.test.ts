/**
 * Ticket #30: the module flags of the input features are false (project `flags-off` of
 * vitest.config.ts defines them as `gwen:features` does). Real engine, real input plugin, real DOM
 * events, the public reads.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  GyroAxis,
  InputPlugin,
  Keys,
  MotionGesture,
  useGamepad,
  useGyroscope,
  useInputPlayback,
  useInputRecorder,
  usePointer,
  useTouch,
  VirtualButton,
} from "../src/index.js";
import type { InputPluginConfig, InputRecording, InputService } from "../src/index.js";

const Jump = defineAction("OffJump", { type: "button" });
const PadA = defineAction("OffPadA", { type: "button" });
const PadX = defineAction("OffPadX", { type: "axis1d" });
const Stick = defineAction("OffStick", { type: "axis2d" });
const Tilt = defineAction("OffTilt", { type: "axis1d" });
const Lean = defineAction("OffLean", { type: "button" });
const VBtn = defineAction("OffVBtn", { type: "button" });
const game = defineInputContext("off-game", {
  priority: 0,
  // The key binding comes last: a cut device that threw would leave it unread.
  bindings: [
    bind(PadA, GamepadButtons.South),
    bind(PadX, "gamepad:stick:left:x"),
    bind(Stick, GamepadStick.Left),
    bind(Tilt, GyroAxis.Roll),
    bind(Lean, MotionGesture.Tilt({ axis: "roll", degrees: 5 })),
    bind(VBtn, VirtualButton("a")),
    bind(Jump, Keys.Space),
  ],
});
const virtual: InputPluginConfig["touch"] = {
  enabled: true,
  forceVirtualControls: true,
  virtualButtons: [{ id: "a", label: "A", position: { x: 10, y: 10 } }],
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  Reflect.deleteProperty(navigator, "maxTouchPoints");
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

async function boot(extra: InputPluginConfig = {}) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  await handle.engine.use(
    InputPlugin({ contexts: { "off-game": game }, eventTarget: window, ...extra }),
  );
  await handle.engine.startExternal();
  const input: InputService = handle.engine.inject("input");
  return { engine: handle.engine, input };
}

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** What a read of a cut feature throws: code, feature and the flag in the message. */
function disabled(error: unknown) {
  return {
    code: typeof error === "object" && error !== null && "code" in error ? error.code : "none",
    feature: typeof error === "object" && error !== null && "feature" in error ? error.feature : "",
    flag: (error instanceof Error ? error.message : "").match(/__GWEN_INPUT_\w+__/)?.[0],
  };
}

const cut = (feature: string, flag: string) => ({ code: "INPUT:DEVICE_DISABLED", feature, flag });

describe("input with every feature flag false", () => {
  it("registers no gamepad, touch or gyroscope listener and builds no virtual overlay", async () => {
    const add = vi.spyOn(window, "addEventListener");
    await boot({ touch: virtual });
    const types = add.mock.calls.map(([type]) => type);
    expect({
      cut: types.filter((type) => /gamepad|touch|device/.test(type)),
      keyboard: types.includes("keydown"),
      overlays: document.querySelectorAll("#gwen-input-overlay").length,
    }).toEqual({ cut: [], keyboard: true, overlays: 0 });
  });

  it("a direct read of a cut device or feature throws INPUT:DEVICE_DISABLED naming the flag", async () => {
    const { engine, input } = await boot();
    const read = (fn: () => unknown) => disabled(thrownBy(fn));
    expect({
      gamepad: read(() => input.gamepad),
      touch: read(() => input.touch),
      gyro: read(() => input.gyro),
      recorder: read(() => input.recorder),
      playback: read(() => input.playback),
      useGamepad: read(() => engine.run(() => useGamepad())),
      useTouch: read(() => engine.run(() => useTouch())),
      useGyroscope: read(() => engine.run(() => useGyroscope())),
      useInputRecorder: read(() => engine.run(() => useInputRecorder())),
      useInputPlayback: read(() => engine.run(() => useInputPlayback())),
    }).toEqual({
      gamepad: cut("gamepad", "__GWEN_INPUT_GAMEPAD__"),
      touch: cut("touch", "__GWEN_INPUT_TOUCH__"),
      gyro: cut("gyro", "__GWEN_INPUT_GYRO__"),
      recorder: cut("recording", "__GWEN_INPUT_RECORDING__"),
      playback: cut("recording", "__GWEN_INPUT_RECORDING__"),
      useGamepad: cut("gamepad", "__GWEN_INPUT_GAMEPAD__"),
      useTouch: cut("touch", "__GWEN_INPUT_TOUCH__"),
      useGyroscope: cut("gyro", "__GWEN_INPUT_GYRO__"),
      useInputRecorder: cut("recording", "__GWEN_INPUT_RECORDING__"),
      useInputPlayback: cut("recording", "__GWEN_INPUT_RECORDING__"),
    });
  });

  it("the debug API gives no touch on a touch screen when the build cut it (#122)", async () => {
    Object.defineProperty(navigator, "maxTouchPoints", { value: 5, configurable: true });
    const { input } = await boot();
    expect(input.debug?.getSnapshot().devices.touch).toBe(false);
  });

  it("a recording plugin option rejects engine.use with INPUT:DEVICE_DISABLED", async () => {
    const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
    opened.push(handle);
    const recording: InputRecording = {
      version: 1,
      frameCount: 0,
      targetFps: 60,
      playerCount: 1,
      actionNames: [],
      frames: [],
    };
    let thrown: unknown;
    try {
      await handle.engine.use(
        InputPlugin({ contexts: { "off-game": game }, eventTarget: window, recording }),
      );
    } catch (error) {
      thrown = error;
    }
    expect(disabled(thrown)).toEqual(cut("recording", "__GWEN_INPUT_RECORDING__"));
  });

  it("a binding on a cut device reads idle while the device is active, and keys still work", async () => {
    const pad = {
      connected: true,
      index: 0,
      axes: [0.9, -0.8, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: true, touched: true, value: 1 })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
    const { engine, input } = await boot({ gyro: { smoothing: 1, deadZone: 0 } });
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 45, gamma: 20 }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    await engine.advance(1 / 60);
    const player = input.player(0);
    expect({
      button: player.action(PadA).isPressed,
      axis: player.action(PadX).value,
      stick: player.action(Stick).value,
      tilt: player.action(Tilt).value,
      lean: player.action(Lean).isPressed,
      virtual: player.action(VBtn).isPressed,
      jump: player.action(Jump).isPressed,
    }).toEqual({
      button: false,
      axis: 0,
      stick: { x: 0, y: 0 },
      tilt: 0,
      lean: false,
      virtual: false,
      jump: true,
    });
  });

  it("requestMotionPermission answers unavailable, usePointer reads the mouse, the debug snapshot reads idle", async () => {
    const { engine, input } = await boot();
    window.dispatchEvent(new MouseEvent("mousedown", { button: 0 }));
    await engine.advance(1 / 60);
    const pointer = engine.run(() => usePointer());
    const snapshot = input.debug?.getSnapshot();
    expect({
      permission: await input.requestMotionPermission(),
      pointer: { type: pointer.type, pressed: pointer.isPressed },
      recording: snapshot?.players[0]?.recording,
      gamepads: snapshot?.devices.gamepads,
    }).toEqual({
      permission: "unavailable",
      pointer: { type: "mouse", pressed: true },
      recording: { state: "idle", frame: 0, totalFrames: 0 },
      gamepads: [false, false, false, false],
    });
  });
});

/**
 * Ticket #30: one module flag of the input features is false, the others have no define (on).
 * vitest.config.ts runs this file once per flag, the name in `INPUT_FLAG_OFF`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  MotionGesture,
} from "../src/index.js";
import type { InputService } from "../src/index.js";

const off = process.env.INPUT_FLAG_OFF ?? "";
/** The window listeners of each device a flag cuts. */
const LISTENERS: Readonly<Record<string, readonly string[]>> = {
  GAMEPAD: ["gamepadconnected", "gamepaddisconnected"],
  TOUCH: ["touchcancel", "touchend", "touchmove", "touchstart"],
  GYRO: ["devicemotion", "deviceorientation"],
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

describe(`input with only __GWEN_INPUT_${off}__ false`, () => {
  it("cuts that device or feature and keeps the others", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
    opened.push(handle);
    const touch = {
      enabled: true,
      forceVirtualControls: true,
      virtualButtons: [{ id: "a", label: "A", position: { x: 10, y: 10 } }],
    };
    await handle.engine.use(InputPlugin({ eventTarget: window, touch }));
    const input: InputService = handle.engine.inject("input");
    const types = new Set(add.mock.calls.map(([type]) => type));
    const listening = Object.entries(LISTENERS)
      .filter(([, names]) => names.every((name) => types.has(name)))
      .map(([flag]) => flag);
    const recording = (() => {
      try {
        return input.recorder.state;
      } catch (error) {
        return error instanceof Error && "code" in error ? error.code : "other";
      }
    })();
    expect({
      listening,
      virtual: document.querySelectorAll("#gwen-input-overlay").length,
      recording,
    }).toEqual({
      listening: Object.keys(LISTENERS).filter((flag) => flag !== off),
      virtual: off === "VIRTUAL" ? 0 : 1,
      recording: off === "RECORDING" ? "INPUT:DEVICE_DISABLED" : "idle",
    });
  });

  it("a motion gesture whose flag is off reads idle and says so once, naming the flag (#65)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const Lean = defineAction("OneOffLean", { type: "button" });
    const source = MotionGesture.Tilt({ axis: "roll", degrees: 5 });
    const game = defineInputContext("one-off", { priority: 0, bindings: [bind(Lean, source)] });
    const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
    opened.push(handle);
    const gyro = { smoothing: 1, deadZone: 0 };
    await handle.engine.use(
      InputPlugin({ contexts: { "one-off": game }, eventTarget: window, gyro }),
    );
    await handle.engine.startExternal();
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 0, gamma: 20 }));
    await handle.engine.advance(1 / 60);
    await handle.engine.advance(1 / 60);
    const input: InputService = handle.engine.inject("input");
    const cut = off === "GYRO" || off === "MOTION";
    expect({
      pressed: input.player(0).action(Lean).isPressed,
      said: warn.mock.calls.map(([text]) => String(text).match(/__GWEN_INPUT_\w+__/)?.[0]),
    }).toEqual({ pressed: !cut, said: cut ? [`__GWEN_INPUT_${off}__`] : [] });
  });
});

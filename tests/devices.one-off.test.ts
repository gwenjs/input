/**
 * Ticket #30: one module flag of the input features is false, the others have no define (on).
 * vitest.config.ts runs this file once per flag, the name in `INPUT_FLAG_OFF`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { InputPlugin } from "../src/index.js";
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
});

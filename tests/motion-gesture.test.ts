/**
 * Ticket #65, point 3: `MotionGesture.Shake()` and `MotionGesture.Tilt()` answer to the motion of
 * the device. Real engine, real plugin, the events a phone sends to `window`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  MotionGesture,
} from "../src/index.js";
import type {
  BindingSource,
  BindingsSnapshot,
  InputPluginConfig,
  InputService,
} from "../src/index.js";

const Act = defineAction("MotionAct", { type: "button" });
const Other = defineAction("MotionOther", { type: "button" });

const opened: RealEngineHandle[] = [];

beforeEach(() => {
  // The end of a shake is a time without one: the test owns that clock.
  vi.useFakeTimers({ toFake: ["performance"] });
});
afterEach(async () => {
  // First: the plugin needs `window` to remove its listeners.
  vi.unstubAllGlobals();
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
  Reflect.deleteProperty(window.screen, "orientation");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A game with one button action bound to `source`. The angles are read with no smoothing. */
async function open(source: BindingSource, other?: BindingSource, options: InputPluginConfig = {}) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const bindings = [bind(Act, source), ...(other === undefined ? [] : [bind(Other, other)])];
  const game = defineInputContext("motion-game", { priority: 0, bindings });
  await handle.engine.use(
    InputPlugin({
      contexts: { "motion-game": game },
      eventTarget: new EventTarget(),
      gyro: { smoothing: 1, deadZone: 0 },
      ...options,
    }),
  );
  await handle.engine.startExternal();
  const input: InputService = handle.engine.inject("input");
  /** One step of the game, `ms` after the last one: what the action reads. */
  const step = async (ms = 16): Promise<"triggered" | "held" | "released" | "idle"> => {
    vi.advanceTimersByTime(ms);
    await handle.engine.advance(1 / 60);
    const state = input.player(0).action(Act);
    if (state.isJustTriggered) return "triggered";
    if (state.isJustReleased) return "released";
    return state.isPressed ? "held" : "idle";
  };
  return { engine: handle.engine, input, step };
}

type Vector = { x: number | null; y: number | null; z: number | null };

/** The phone stands upright: gravity is on y, and is no part of `acceleration`. */
function accelerate(acceleration: Vector | null, timeStamp = performance.now()): void {
  const gravity = { x: acceleration?.x ?? 0, y: (acceleration?.y ?? 0) + 9.81, z: 0 };
  const event = Object.assign(new Event("devicemotion"), {
    acceleration,
    accelerationIncludingGravity: gravity,
    rotationRate: null,
  });
  // The clock of the test, as a browser has one clock for both.
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  window.dispatchEvent(event);
}
const along = (x: number): void => accelerate({ x, y: 0, z: 0 });

function turn(angles: { beta?: number; gamma?: number }): void {
  const event = new Event("deviceorientation");
  window.dispatchEvent(Object.assign(event, { alpha: 0, beta: 0, gamma: 0, ...angles }));
}

/** `angle` is the turn of the screen, counter-clockwise from its natural side (W3C). */
function turnScreen(angle: number): void {
  Object.defineProperty(window.screen, "orientation", { value: { angle }, configurable: true });
}

describe("MotionGesture.Shake() (#65)", () => {
  it("a shake triggers the action on the next step", async () => {
    const { step } = await open(MotionGesture.Shake());
    along(20);
    expect(await step()).toBe("triggered");
  });

  it("15 m/s² does not trigger, a little more does", async () => {
    const { step } = await open(MotionGesture.Shake());
    along(15);
    const at = await step();
    along(15.1);
    expect([at, await step()]).toEqual(["idle", "triggered"]);
  });

  it("a shake that goes on is no press of an easier one that a file loads (#124)", async () => {
    const { input, step } = await open(MotionGesture.Shake({ threshold: 30 }));
    along(20);
    const at = await step();
    const override = { actionId: Act.name, context: "motion-game", bindingIndex: 0 };
    const newBinding = MotionGesture.Shake({ threshold: 10 });
    const overrides = [{ ...override, newBinding }];
    input.player(0).importBindings({ version: 2, player: 0, overrides });
    expect([at, await step(), await step(400)]).toEqual(["idle", "idle", "idle"]);
    along(20);
    expect(await step()).toBe("triggered");
  });

  it("reads the threshold of the binding, on the three axes together", async () => {
    const { step } = await open(MotionGesture.Shake({ threshold: 5 }));
    accelerate({ x: 3, y: 0, z: -4 });
    const at = await step();
    accelerate({ x: 3, y: 1, z: -4 });
    expect([at, await step()]).toEqual(["idle", "triggered"]);
  });

  it("gravity is no part of a shake", async () => {
    const { step } = await open(MotionGesture.Shake({ threshold: 9 }));
    along(0);
    expect(await step()).toBe("idle");
  });

  it("a peak between two steps is seen, and a calm event after it does not hide it", async () => {
    const { step } = await open(MotionGesture.Shake());
    along(20);
    along(0);
    expect(await step()).toBe("triggered");
  });

  it("the back and forth of one shake counts once, and the action ends after 300 ms of calm", async () => {
    const { step } = await open(MotionGesture.Shake());
    const seen: string[] = [];
    for (const x of [20, 0, -20, 0, 20]) {
      along(x);
      seen.push(await step(100));
    }
    along(0);
    // 100 ms have passed since the last peak.
    seen.push(await step(199), await step(1), await step());
    expect(seen).toEqual(["triggered", "held", "held", "held", "held", "held", "released", "idle"]);
  });

  it("gyro.reset() ends the shake", async () => {
    const { input, step } = await open(MotionGesture.Shake());
    along(20);
    const before = await step();
    input.gyro.reset();
    expect([before, await step()]).toEqual(["triggered", "released"]);
  });

  it("a shake that gets weaker counts once, until the last peak over the threshold is old", async () => {
    const { step } = await open(MotionGesture.Shake());
    const seen: string[] = [];
    for (const x of [40, 30, 20, 0]) {
      along(x);
      seen.push(await step(100));
    }
    seen.push(await step(99), await step(1));
    expect(seen).toEqual(["triggered", "held", "held", "held", "held", "released"]);
  });

  it("an event that comes late has its own time", async () => {
    const { step } = await open(MotionGesture.Shake());
    vi.advanceTimersByTime(1000);
    accelerate({ x: 20, y: 0, z: 0 }, performance.now() - 900);
    expect(await step()).toBe("idle");
  });

  it("a shake from long before the next frame is over", async () => {
    const { step } = await open(MotionGesture.Shake());
    along(20);
    expect(await step(300)).toBe("idle");
  });

  it("a second shake after the calm triggers again", async () => {
    const { step } = await open(MotionGesture.Shake());
    along(20);
    await step();
    await step(300);
    along(20);
    expect(await step()).toBe("triggered");
  });

  it("two bindings with their own threshold do not share their state", async () => {
    const { input, step } = await open(
      MotionGesture.Shake(),
      MotionGesture.Shake({ threshold: 25 }),
    );
    along(20);
    await step();
    const first = input.player(0).action(Other).isPressed;
    along(30);
    await step();
    expect([first, input.player(0).action(Other).isJustTriggered]).toEqual([false, true]);
  });

  it.each([
    ["null", null],
    ["an object of nulls", { x: null, y: null, z: null }],
  ])("acceleration is %s: stays idle, and says why once", async (_name, acceleration) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { step } = await open(MotionGesture.Shake({ threshold: 5 }));
    accelerate(acceleration);
    const seen = [await step()];
    accelerate(acceleration);
    seen.push(await step());
    expect(seen).toEqual(["idle", "idle"]);
    expect(warn.mock.calls.map(([text]) => String(text))).toEqual([
      expect.stringMatching(/MotionGesture\.Shake\(\).*no acceleration without gravity/),
    ]);
  });

  it("a game with no shake gets no message from a device with no acceleration", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: 30 }));
    accelerate(null);
    await step();
    expect(warn.mock.calls).toEqual([]);
  });
});

describe("a shake and a scene change (#65)", () => {
  const A = defineScene("MotionA", () => {});
  const B = defineScene("MotionB", () => {});
  async function inScenes(options: InputPluginConfig = {}) {
    const game = await open(MotionGesture.Shake(), undefined, options);
    await startScenes(
      game.engine,
      (registry) => [A, B].forEach((scene) => registry.register(scene)),
      A.sceneName,
    );
    const next = () => game.engine.run(() => useScenes()).replace(B.sceneName);
    return { ...game, next };
  }

  it("a shake that no frame saw does not trigger in the next scene, a new one does", async () => {
    const { step, next } = await inScenes();
    await step();
    along(20);
    await next();
    const seen = [await step(), await step(300)];
    along(20);
    expect([...seen, await step()]).toEqual(["idle", "idle", "triggered"]);
  });

  it("a shake from before the change does not trigger a context that the next scene opens", async () => {
    const { input, step, next } = await inScenes({ defaultActiveContexts: [] });
    along(20);
    await step(100);
    along(0);
    await step(100);
    await next();
    input.player(0).activateContext("motion-game");
    along(20);
    expect(await step()).toBe("idle");
  });
});

describe("MotionGesture.Tilt() (#65)", () => {
  it("is pressed past the angle, and released a little before it", async () => {
    const { step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: 30 }));
    const seen: string[] = [];
    for (const gamma of [0, 29.9, 30.1, 29, 24.1, 23.9, 29, 31]) {
      turn({ gamma });
      seen.push(await step());
    }
    expect(seen).toEqual([
      "idle",
      "idle",
      "triggered",
      "held",
      "held",
      "released",
      "idle",
      "triggered",
    ]);
  });

  it("a negative angle is the other side", async () => {
    const { step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: -30 }));
    turn({ gamma: 40 });
    const right = await step();
    turn({ gamma: -40 });
    expect([right, await step()]).toEqual(["idle", "triggered"]);
  });

  it("pitch is the front and back angle, and not the left and right one", async () => {
    const { step } = await open(MotionGesture.Tilt({ axis: "pitch", degrees: 45 }));
    turn({ gamma: 60 });
    const roll = await step();
    turn({ beta: 60 });
    expect([roll, await step()]).toEqual(["idle", "triggered"]);
  });

  it("two players read the same tilt, between the two angles too", async () => {
    const tilt = MotionGesture.Tilt({ axis: "roll", degrees: 30 });
    const { input, step } = await open(tilt, undefined, { players: 2 });
    const seen: boolean[][] = [];
    for (const gamma of [27, 31, 27]) {
      turn({ gamma });
      await step();
      seen.push([0, 1].map((player) => input.player(player).action(Act).isPressed));
    }
    expect(seen).toEqual([
      [false, false],
      [true, true],
      [true, true],
    ]);
  });

  it("captureNextInput() does not release a tilt that is held", async () => {
    const { engine, input, step } = await open(
      MotionGesture.Tilt({ axis: "roll", degrees: 30 }),
      undefined,
      { eventTarget: window },
    );
    turn({ gamma: 31 });
    await step();
    turn({ gamma: 27 });
    await step();
    const captured = engine.run(() => input.player(0).captureNextInput());
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
    await step();
    expect([await captured, await step()]).toEqual(["KeyF", "held"]);
  });

  it("the smoothing of the gyroscope delays the tilt", async () => {
    const smooth = { gyro: { smoothing: 0.5, deadZone: 0 } };
    const { step } = await open(
      MotionGesture.Tilt({ axis: "roll", degrees: 30 }),
      undefined,
      smooth,
    );
    turn({ gamma: 45 });
    expect([await step(), await step()]).toEqual(["idle", "triggered"]);
  });

  // Angles of the W3C texts for a phone held in this position. Near vertical, `beta` and `gamma`
  // are far from the lean of the screen.
  it.each([
    ["portrait, held at 80°, leans by 7°", 0, { beta: 77.8, gamma: 35.3 }, "idle"],
    ["portrait, held at 80°, leans by 35°", 0, { beta: 53.8, gamma: 76.1 }, "triggered"],
    ["landscape, 2° past vertical, level", 90, { beta: 179.9, gamma: 88 }, "idle"],
    ["landscape, 2° past vertical, leans by 40°", 90, { beta: 140, gamma: 88 }, "triggered"],
    ["landscape, 2° before vertical, leans by 40°", 90, { beta: 40, gamma: -88 }, "triggered"],
  ])("roll is the lean of the screen: %s", async (_name, screen, angles, expected) => {
    turnScreen(screen);
    const { step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: 30 }));
    turn(angles);
    expect(await step()).toBe(expected);
  });

  // The top of a phone that lies on its side goes up and down with the smallest tremble.
  it("a phone that lies on its side does not press or release pitch when it trembles", async () => {
    const { step } = await open(MotionGesture.Tilt({ axis: "pitch", degrees: 30 }));
    const seen: string[] = [];
    const tremble = async (): Promise<void> => {
      for (const beta of [2, -2, 2]) {
        turn({ beta, gamma: 89 });
        seen.push(await step());
      }
    };
    await tremble();
    turn({ beta: 45 });
    seen.push(await step());
    await tremble();
    expect(seen).toEqual(["idle", "idle", "idle", "triggered", "held", "held", "held"]);
  });

  it("calibrate() on a still phone presses nothing, with the smoothing by default", async () => {
    const { input, step } = await open(
      MotionGesture.Tilt({ axis: "pitch", degrees: -20 }),
      undefined,
      { gyro: {} },
    );
    turn({ beta: 60 });
    await step();
    input.gyro.calibrate();
    const seen = new Set<string>();
    for (let frame = 0; frame < 30; frame += 1) seen.add(await step());
    expect([...seen]).toEqual(["idle"]);
  });

  it("calibrate() on a phone that leans makes this lean the zero of roll", async () => {
    const { input, step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: 30 }));
    turn({ gamma: 40 });
    input.gyro.calibrate();
    const neutral = await step();
    turn({ gamma: 75 });
    expect([neutral, await step()]).toEqual(["idle", "triggered"]);
  });

  it("calibrate() works with no window and no screen, as in Node", async () => {
    const { input, step } = await open(MotionGesture.Tilt({ axis: "pitch", degrees: 30 }));
    turn({ beta: 50 });
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("screen", undefined);
    input.gyro.calibrate();
    vi.unstubAllGlobals();
    const neutral = await step();
    turn({ beta: 85 });
    expect([neutral, await step()]).toEqual(["idle", "triggered"]);
  });

  it("calibrate() in portrait still holds after the screen turned", async () => {
    const { input, step } = await open(MotionGesture.Tilt({ axis: "roll", degrees: -30 }));
    turn({ beta: 45 });
    input.gyro.calibrate();
    await step();
    // The same position of the hands, in landscape.
    turnScreen(90);
    turn({ gamma: -45 });
    expect(await step()).toBe("idle");
  });

  it("goes the short way round for a phone held with its screen down", async () => {
    const { input, step } = await open(MotionGesture.Tilt({ axis: "pitch", degrees: 30 }));
    turn({ beta: 170 });
    input.gyro.calibrate();
    const neutral = await step();
    turn({ beta: -150 });
    expect([neutral, await step()]).toEqual(["idle", "triggered"]);
  });

  it("starts from the position of calibrate()", async () => {
    const { input, step } = await open(MotionGesture.Tilt({ axis: "pitch", degrees: 30 }));
    turn({ beta: 50 });
    input.gyro.calibrate();
    const neutral = await step();
    turn({ beta: 85 });
    const tilted = await step();
    // The zero is a flat phone again.
    turn({ beta: 25 });
    input.gyro.resetCalibration();
    expect([neutral, tilted, await step()]).toEqual(["idle", "triggered", "held"]);
  });

  // The right side of the screen goes down, then its top comes up, for each turn of the screen.
  it.each([
    [0, { gamma: 40 }, { beta: 40 }],
    [90, { beta: 40 }, { gamma: -40 }],
    [180, { gamma: -40 }, { beta: -40 }],
    [270, { beta: -40 }, { gamma: 40 }],
  ])("follows the screen turned by %i°", async (angle, right, up) => {
    turnScreen(angle);
    const { input, step } = await open(
      MotionGesture.Tilt({ axis: "roll", degrees: 30 }),
      MotionGesture.Tilt({ axis: "pitch", degrees: 30 }),
    );
    const read = async (angles: { beta?: number; gamma?: number }) => {
      turn(angles);
      await step();
      const player = input.player(0);
      return { roll: player.action(Act).isPressed, pitch: player.action(Other).isPressed };
    };
    expect([await read(right), await read(up)]).toEqual([
      { roll: true, pitch: false },
      { roll: false, pitch: true },
    ]);
  });
});

describe("a saved binding that is no source (#65)", () => {
  it.each([
    [{}, 0],
    [{ foo: 1 }, 0],
    [{ _type: 5 }, 0],
    [{ _type: { toString: 1 } }, 0],
    [{ _type: "motion:tilt", axis: "roll", degrees: { toString: 1 } }, 0],
    // A type that is one, with fields that can be read: the binding is changed.
    [{ _type: "motion:tilt", axis: "roll", degrees: "x" }, 1],
  ])("%j reads idle and stops no other action, and %i binding is changed", async (raw, count) => {
    const { input, step } = await open(MotionGesture.Shake(), "Space", {
      eventTarget: window,
    });
    const saved: BindingsSnapshot = JSON.parse(
      JSON.stringify({
        version: 2,
        player: 0,
        overrides: [
          { actionId: Act.name, context: "motion-game", bindingIndex: 0, newBinding: raw },
        ],
      }),
    );
    input.player(0).importBindings(saved);
    expect(input.player(0).exportBindings().overrides).toHaveLength(count);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    expect([await step(), input.player(0).action(Other).isPressed]).toEqual(["idle", true]);
  });
});

/**
 * A recording whose values are not of the type of their action: the action changed after the recording
 * was made, or the file was written by hand (#88). Real engine, real plugin, one system that reads.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineSystem, onUpdate } from "#gwen/system";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  InputRecording,
  Keys,
} from "../src/index.js";
import type { InputService } from "../src/index.js";

const jump = defineAction("PvJump", { type: "button" });
const drive = defineAction("PvDrive", { type: "axis1d" });
const move = defineAction("PvMove", { type: "axis2d" });
const game = defineInputContext("pv-game", {
  priority: 0,
  bindings: [bind(jump, Keys.Space), bind(drive, Keys.D), bind(move, GamepadStick.Left)],
});

const AT_REST = {
  jump: { isPressed: false, isJustTriggered: false, isJustReleased: false },
  drive: { value: 0, rawValue: 0 },
  move: { value: { x: 0, y: 0 }, rawValue: { x: 0, y: 0 }, magnitude: 0 },
};

/** What a file can hold: no type is checked. `values`: action name -> value, one entry per frame. */
function recording(...values: Readonly<Record<string, unknown>>[]): InputRecording {
  const names = [...new Set(["PvJump", "PvDrive", "PvMove", ...values.flatMap(Object.keys)])];
  const frames = values.map((frame, index) => ({
    index,
    changes: Object.entries(frame).flatMap(([name, value]) =>
      [0, 1].map((player) => ({ player, actionIndex: names.indexOf(name), value })),
    ),
  }));
  const file: InputRecording = Object.assign(JSON.parse('{ "version": 1, "targetFps": 60 }'), {
    frameCount: values.length,
    playerCount: 2,
    actionNames: names,
    frames,
  });
  return file;
}

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
  vi.restoreAllMocks();
});

async function world(boot?: InputRecording) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  await engine.use(
    InputPlugin({
      contexts: { "pv-game": game },
      eventTarget: new EventTarget(),
      players: 2,
      ...(boot && { recording: boot }),
    }),
  );
  const input: InputService = engine.inject("input");
  let seen = {};
  const Reader = defineSystem("PvReader", () => {
    onUpdate(() => {
      const player = input.player(0);
      const { isPressed, isJustTriggered, isJustReleased } = player.action(jump);
      const { value, rawValue } = player.action(drive);
      const { type: _, ...axes } = player.action(move);
      seen = {
        jump: { isPressed, isJustTriggered, isJustReleased },
        drive: { value, rawValue },
        move: axes,
      };
    });
  });
  await engine.use(Reader());
  await engine.startExternal();
  /** What the system read at the last of these steps. */
  const read = async (steps = 1) => {
    for (let i = 0; i < steps; i += 1) await engine.advance(1 / 60);
    return seen;
  };
  const warnings = () =>
    warn.mock.calls.map((call) => call.map(String).join(" ")).filter((m) => m.includes("playback"));
  return { input, read, warnings };
}

const WRONG: readonly (readonly [string, Readonly<Record<string, unknown>>])[] = [
  ["a boolean on the axes, a number on the button", { PvJump: 0.7, PvDrive: true, PvMove: true }],
  [
    "a point on one axis and on the button, a number on two axes",
    { PvJump: { x: 1, y: 0 }, PvDrive: { x: 1, y: 0 }, PvMove: 0.7 },
  ],
  ["a point with no y", { PvMove: { x: 1 } }],
  ["a point with no x", { PvMove: { y: 1 } }],
  ["numbers that are not finite", { PvDrive: Infinity, PvMove: { x: 1, y: Infinity } }],
  ["NaN", { PvDrive: Number.NaN, PvMove: { x: Number.NaN, y: 0 } }],
  ["a point with a text", { PvMove: { x: 1, y: "1" } }],
  ["a point with a null", { PvMove: { x: null, y: 1 } }],
  ["a point with no magnitude", { PvMove: { x: 1e200, y: 0 } }],
  ["nothing", { PvJump: null, PvDrive: null, PvMove: null }],
];

describe("a recorded value that is not of the type of its action (#88)", () => {
  it.each(WRONG)("%s: the actions are at rest", async (_name, values) => {
    const { input, read } = await world();
    input.playback.load(recording(values, {}, {}));
    input.playback.play();
    expect(await read()).toEqual(AT_REST);
  });

  it("the other actions of the recording play", async () => {
    const { input, read } = await world();
    input.playback.load(recording({ PvJump: true, PvDrive: -0.5, PvMove: true }, {}, {}));
    input.playback.play();
    expect(await read()).toEqual({
      ...AT_REST,
      jump: { isPressed: true, isJustTriggered: false, isJustReleased: false },
      drive: { value: -0.5, rawValue: -0.5 },
    });
  });

  it("a button that goes from a wrong value to a press is just pressed", async () => {
    const { input, read } = await world();
    input.playback.load(recording({ PvJump: 1 }, { PvJump: true }, {}));
    input.playback.play();
    await read();
    expect(await read()).toMatchObject({ jump: { isPressed: true, isJustTriggered: true } });
  });

  it("after seek() too", async () => {
    const { input, read } = await world();
    input.playback.load(recording({}, { PvJump: 0.7, PvDrive: true, PvMove: true }, {}, {}));
    input.playback.play();
    await read();
    input.playback.seek(2);
    expect(input.player(0).action(move).magnitude).toBe(0);
    expect(await read()).toEqual(AT_REST);
  });

  it("with the `recording` option too", async () => {
    const { read } = await world(recording({ PvJump: 0.7, PvDrive: true, PvMove: true }, {}, {}));
    expect(await read()).toEqual(AT_REST);
  });
});

describe("an action that the game declares with another type than its context (#86)", () => {
  it("is at rest during a playback, with a state of its type", async () => {
    const thrust = defineAction("PvJump", { type: "axis1d" });
    const { input, read } = await world();
    input.playback.load(recording({ PvJump: true }, {}, {}));
    input.playback.play();
    await read();
    const player = input.player(0);
    expect(player.action(jump)).toMatchObject({ type: "button", isPressed: true });
    expect(player.action(thrust)).toEqual({ type: "axis1d", value: 0, rawValue: 0 });
  });
});

describe("the warning (#88)", () => {
  it("comes once per action, for all the frames, the loops and the players", async () => {
    const { input, read, warnings } = await world();
    const wrong = { PvJump: 0.7, PvMove: true };
    input.playback.load(recording(wrong, { PvJump: true }, wrong, { PvMove: { x: 1 } }));
    input.playback.loop = true;
    input.playback.play();
    await read(12);
    expect(warnings()).toEqual([
      expect.stringContaining('action "PvJump" is "button", the recording has "axis1d" values'),
      expect.stringContaining('action "PvMove" is "axis2d", the recording has "button" values'),
    ]);
  });

  it("says that a value is for no type of action", async () => {
    const { input, read, warnings } = await world();
    input.playback.load(recording({ PvMove: { x: 1 } }, {}));
    input.playback.play();
    await read();
    expect(warnings()).toEqual([expect.stringContaining('"axis2d", the recording has an invalid')]);
  });

  it("comes for a change with no value", async () => {
    const { input, read, warnings } = await world();
    input.playback.load(recording({ PvMove: undefined }, {}));
    input.playback.play();
    await read();
    expect(warnings()).toEqual([expect.stringContaining('action "PvMove" is "axis2d"')]);
  });

  it("does not come again when the same recording is loaded again", async () => {
    const { input, read, warnings } = await world();
    const file = recording({ PvMove: true }, {});
    for (let i = 0; i < 3; i += 1) {
      input.playback.load(file);
      input.playback.play();
      await read();
    }
    expect(warnings()).toHaveLength(1);
  });

  it("comes again for another recording", async () => {
    const { input, read, warnings } = await world();
    for (let i = 0; i < 2; i += 1) {
      input.playback.load(recording({ PvMove: true }, {}));
      input.playback.play();
      await read();
    }
    expect(warnings()).toHaveLength(2);
  });

  it("names an action that the game does not have, once, and the others play", async () => {
    const { input, read, warnings } = await world();
    const file = recording({ PvDrive: -1, PvGone: true }, {}, {});
    input.playback.load(file);
    input.playback.loop = true;
    input.playback.play();
    expect(await read(9)).toMatchObject({ drive: { value: -1 } });
    expect(warnings()).toEqual([expect.stringContaining('action "PvGone" is unknown: ignored')]);
  });

  it("a good recording has none", async () => {
    const { input, read, warnings } = await world();
    const good = { PvJump: true, PvDrive: 0, PvMove: { x: 0, y: -1 } };
    input.playback.load(recording(good, {}, { PvJump: false }));
    input.playback.play();
    const seen = await read();
    expect(seen).toMatchObject({ move: { value: { x: 0, y: -1 }, magnitude: 1 } });
    expect(warnings()).toEqual([]);
  });
});

describe("InputRecording.fromJSON() and the numbers that are not finite (#88)", () => {
  // JSON.parse reads 1e999 as Infinity.
  const file = (value: string, targetFps = "60", index = "0") =>
    JSON.parse(
      `{ "version": 1, "frameCount": 1, "targetFps": ${targetFps}, "playerCount": 1, "actionNames": ["A"],
        "frames": [{ "index": ${index}, "changes": [{ "player": 0, "actionIndex": 0, "value": ${value} }] }] }`,
    );

  it.each([
    ["1e999", "value must be boolean | number | {x,y}, with finite numbers"],
    ["-1e999", "value must be boolean | number | {x,y}, with finite numbers"],
    ['{ "x": 1e999, "y": 0 }', "value.x must be a finite number"],
    ['{ "x": 0, "y": 1e999 }', "value.y must be a finite number"],
    ['{ "x": 0 }', "value.y must be a finite number"],
  ])("refuses the value %s, and says where it is", (value, why) => {
    const good = file("0");
    const [frame] = file(value).frames;
    const bad = { ...good, frames: [...good.frames, { ...frame, index: 5 }] };
    expect(() => InputRecording.fromJSON(bad)).toThrow(`frame[1].changes[0].${why}`);
  });

  it("refuses the targetFps 1e999", () => {
    expect(() => InputRecording.fromJSON(file("true", "1e999"))).toThrow(/invalid targetFps/);
  });

  it("refuses the frame index 1e999", () => {
    expect(() => InputRecording.fromJSON(file("true", "60", "1e999"))).toThrow(/index must be a/);
  });

  it("reads the largest finite number", () => {
    const { frames } = InputRecording.fromJSON(file(String(Number.MAX_VALUE)));
    expect(frames[0]?.changes[0]?.value).toBe(Number.MAX_VALUE);
  });
});

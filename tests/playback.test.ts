/**
 * What a game reads while a recording is played back. Real engine (real WASM), the real input plugin, a
 * real recorder fed by DOM key events, and one system that reads the action at each step.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineSystem, onUpdate } from "#gwen/system";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  InputPlugin,
  InputRecording,
  Keys,
} from "../src/index.js";
import type { InputPlayback } from "../src/index.js";

const STEP = 1 / 60;
const jump = defineAction("PbJump", { type: "button" });
const drive = defineAction("PbDrive", { type: "axis1d" });
const move = defineAction("PbMove", { type: "axis2d" });
const gameplay = defineInputContext("pb-gameplay", {
  priority: 0,
  // Space moves the axes too: they have one value while it is down, and 0 while it is up.
  bindings: [
    bind(jump, Keys.Space),
    bind(drive, Composite({ negative: Keys.A, positive: Keys.Space })),
    bind(move, Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.Space })),
  ],
});

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
});

interface World {
  readonly playback: InputPlayback;
  /** Runs this number of steps. Gives what the system read at each one: see `read`. */
  readonly steps: (count: number) => Promise<string[]>;
  /** Presses the keys for real, one character per step (`1`: Space is down). Gives the reads. */
  readonly live: (keys: string) => Promise<string[]>;
  /** The same, recorded. `held`: Space is already down when the recording starts. */
  readonly record: (keys: string, held?: "held") => Promise<InputRecording>;
  /** Runs `act` inside the next step, before the system reads the actions, or after it. */
  readonly inNextStep: (act: () => void, when?: "before" | "after") => void;
  /** What player 0 read on the two axes at each step of the last `steps`. */
  readonly axes: () => readonly string[];
  /** What player 0 reads now. */
  readonly read: () => string;
  /** Everything that `steps` read, and what a test adds, in order. */
  readonly log: string[];
}

/** What each player reads: `P` pressed, `T` just pressed, `R` just released, `-` for no. */
async function world(players = 1, recording?: InputRecording): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { "pb-gameplay": gameplay },
      eventTarget: target,
      players,
      ...(recording && { recording }),
    }),
  );
  const input = engine.inject("input");
  const { playback, recorder } = input;
  let reads: string[] = [];
  let axes: string[] = [];
  const log: string[] = [];
  const acts = new Map<string, () => void>();
  const Act = (when: string) =>
    defineSystem(`Pb-${when}`, () => {
      onUpdate(() => {
        acts.get(when)?.();
        acts.delete(when);
      });
    });
  const read = (player = 0): string => {
    const { isPressed, isJustTriggered, isJustReleased } = input.player(player).action(jump);
    return (isPressed ? "P" : "-") + (isJustTriggered ? "T" : "-") + (isJustReleased ? "R" : "-");
  };
  const Reader = defineSystem("PbReader", () => {
    onUpdate(() => {
      const seen = Array.from({ length: players }, (_, i) => read(i));
      reads.push(seen.join(" "));
      log.push(seen.join(" "));
      const { x, y } = input.player(0).action(move).value;
      axes.push(`${input.player(0).action(drive).value} ${x},${y}`);
    });
  });
  await engine.use(Act("before")());
  await engine.use(Reader());
  await engine.use(Act("after")());
  await engine.startExternal();

  const steps = async (count: number): Promise<string[]> => {
    reads = [];
    axes = [];
    for (let i = 0; i < count; i += 1) await engine.advance(STEP);
    expect(reads).toHaveLength(count);
    return reads;
  };
  const key = (type: "keydown" | "keyup"): boolean =>
    target.dispatchEvent(new KeyboardEvent(type, { code: Keys.Space }));
  const live = async (keys: string): Promise<string[]> => {
    const seen: string[] = [];
    for (const char of keys) {
      key(char === "1" ? "keydown" : "keyup");
      seen.push(...(await steps(1)));
    }
    return seen;
  };
  const record: World["record"] = async (keys, held) => {
    if (held) await live("1");
    recorder.start();
    await live(keys);
    recorder.stop();
    await live("00");
    return recorder.export();
  };
  const inNextStep: World["inNextStep"] = (act, when = "before") => void acts.set(when, act);
  return { playback, steps, live, record, inNextStep, axes: () => axes, read, log };
}

/** The reads with no quiet step (`---`) before the first event and after the last one. */
function trim(reads: readonly string[]): string[] {
  const loud = reads.map((read) => read !== "---");
  return reads.slice(loud.indexOf(true), loud.lastIndexOf(true) + 1);
}

/** Runs steps to the one that reads this, 20 at most. */
async function stepsUntil(steps: World["steps"], read: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) if ((await steps(1)).includes(read)) return;
  expect.fail(`no step read ${read}`);
}

/** Records the keys, then plays them back to the end and three steps more. */
async function replay(keys: string, speed = 1): Promise<string[]> {
  const { playback, record, steps } = await world();
  playback.load(await record(keys));
  playback.speed = speed;
  playback.play();
  const reads = await steps(Math.ceil(keys.length / speed) + 4);
  expect(playback.state).toBe("idle");
  return trim(reads);
}

describe("a press and a release are each reported once (#55)", () => {
  it("a button held for four frames is just pressed on the first step only", async () => {
    expect(await replay("0011110")).toEqual(["PT-", "P--", "P--", "P--", "--R"]);
  });

  it("a button that was let go is just released on one step only", async () => {
    expect(await replay("0010000")).toEqual(["PT-", "--R"]);
  });

  it("two presses one frame apart are two presses and two releases", async () => {
    expect(await replay("0010110")).toEqual(["PT-", "--R", "PT-", "P--", "--R"]);
  });

  it("a button still down on the last frame is just pressed once", async () => {
    expect(await replay("00011")).toEqual(["PT-", "P--"]);
  });

  it("at half speed, a press is just pressed on one step and just released on one step", async () => {
    expect(await replay("00100", 0.5)).toEqual(["PT-", "P--", "--R"]);
  });

  it("at a quarter of the speed too", async () => {
    expect(await replay("00100", 0.25)).toEqual(["PT-", "P--", "P--", "P--", "--R"]);
  });

  it("a press that the playback skips gives no press and no release", async () => {
    expect(await replay("0100000", 2)).toEqual([]);
  });

  it("a release that the playback skips gives no release and no second press", async () => {
    expect(await replay("0011011110000", 3)).toEqual(["PT-", "P--", "--R"]);
  });

  it("paused on the step of the press: the button stays held, then is let go once", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("0011000"));
    playback.play();
    await stepsUntil(steps, "PT-");
    playback.pause();
    expect(await steps(5)).toEqual(["P--", "P--", "P--", "P--", "P--"]);
    playback.play();
    expect(await steps(3)).toEqual(["P--", "--R", "---"]);
  });

  it("paused on the step of the release: it is not reported again, also after the pause", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("0010000"));
    playback.play();
    await stepsUntil(steps, "--R");
    playback.pause();
    expect(await steps(3)).toEqual(["---", "---", "---"]);
    playback.play();
    expect(await steps(2)).toEqual(["---", "---"]);
  });

  it("a system that pauses, or pauses and plays, on the step of the press hides it from no system", async () => {
    for (const again of [false, true]) {
      const { playback, record, steps, inNextStep } = await world();
      playback.load(await record("00110"));
      playback.play();
      const reads: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        inNextStep(() => {
          // The recorded frame of the press.
          if (playback.currentFrame !== 2) return;
          playback.pause();
          if (again) playback.play();
        });
        reads.push(...(await steps(1)));
      }
      expect(trim(reads).slice(0, 2)).toEqual(["PT-", "P--"]);
    }
  });

  it("a system that jumps into a hold with `seek` reads the button held, not just pressed", async () => {
    const { playback, record, steps, inNextStep } = await world();
    playback.load(await record("00011110"));
    playback.play();
    inNextStep(() => playback.seek(4));
    expect(await steps(3)).toEqual(["P--", "P--", "P--"]);
    playback.load(await record("1111"));
    playback.play();
    inNextStep(() => playback.seek(0));
    expect(await steps(3)).toEqual(["P--", "P--", "P--"]);
  });

  it("a loop that starts on a held button reads it held, not just pressed", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("1100", "held"));
    playback.loop = true;
    playback.play();
    await stepsUntil(steps, "--R");
    expect(await steps(4)).toEqual(["---", "P--", "P--", "--R"]);
  });

  it("each player has its own press and its own release", async () => {
    const { playback, steps } = await world(2);
    const press = (index: number, player: number, value: boolean) => ({
      index,
      changes: [{ player, actionIndex: 0, value }],
    });
    playback.load({
      version: 1,
      frameCount: 8,
      targetFps: 60,
      playerCount: 2,
      actionNames: [jump.name],
      frames: [press(2, 0, true), press(3, 1, true), press(4, 0, false), press(5, 1, false)],
    });
    playback.play();
    const reads = (await steps(9)).filter((read) => read !== "--- ---");
    expect(reads).toEqual(["PT- ---", "P-- PT-", "--R P--", "--- --R"]);
  });

  it("stopped on the step of the press, then played again: the press waits for its frame", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("00011000"));
    playback.play();
    await stepsUntil(steps, "PT-");
    playback.stop();
    playback.play();
    expect((await steps(1))[0]).toBe("---");
    expect(trim(await steps(9))).toEqual(["PT-", "P--", "--R"]);
  });

  it("another recording loaded on the step of the press leaves no press behind", async () => {
    const { playback, record, steps } = await world();
    const rec = await record("0011000");
    playback.load(rec);
    playback.play();
    await stepsUntil(steps, "PT-");
    playback.load(rec);
    expect(await steps(3)).toEqual(["---", "---", "---"]);
  });

  it("a recording that is loaded and not played leaves the live input alone", async () => {
    const { playback, live, record } = await world();
    playback.load(await record("0011000"));
    expect(await live("0110")).toEqual(["---", "PT-", "P--", "--R"]);
  });
});

/**
 * One character per step until the playback is over: `1` pressed, `0` not pressed, then `-`. The step
 * that is over reads the live input, where no key is down.
 */
async function toTheEnd({ playback, steps }: World): Promise<string> {
  let seen = "";
  while (seen.length < 40) {
    const [read = ""] = await steps(1);
    if (playback.state === "idle") return `${seen}${read === "---" ? "-" : "?"}`;
    seen += read.startsWith("P") ? "1" : "0";
  }
  return seen;
}

/** Records the keys, then plays them back to the end. */
async function shape(keys: string, speed = 1): Promise<string> {
  const w = await world();
  w.playback.load(await w.record(keys));
  w.playback.speed = speed;
  w.playback.play();
  return toTheEnd(w);
}

const EMPTY: InputRecording = {
  version: 1,
  frameCount: 0,
  targetFps: 60,
  playerCount: 1,
  actionNames: [jump.name],
  frames: [],
};

describe("a playback shows the first and the last frame (#56)", () => {
  it("a button held from the first frame is held from the first step", async () => {
    expect(await shape("111100")).toBe("111100-");
  });

  it("a press on the first frame only is seen for one step", async () => {
    expect(await shape("100000")).toBe("100000-");
  });

  it("a press in the first frame is just pressed on the first step, and again at each loop", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("1100"));
    playback.loop = true;
    playback.play();
    expect(await steps(6)).toEqual(["PT-", "P--", "--R", "---", "PT-", "P--"]);
  });

  it("a button already down when the recording started is held on the first step, not just pressed", async () => {
    const { playback, record, steps } = await world();
    const recording = await record("1101", "held");
    playback.load(recording);
    playback.play();
    expect(await steps(4)).toEqual(["P--", "P--", "--R", "PT-"]);
    expect(InputRecording.toJSON(recording)).not.toContain("isJustTriggered");
  });

  it("the press of the first frame goes through JSON, and a file with no mark reads it held", async () => {
    const { playback, record, steps } = await world();
    const json = InputRecording.toJSON(await record("110"));
    const old = json.replace(',"isJustTriggered":true', "");
    expect(old).not.toBe(json);
    for (const [recording, first] of [
      [InputRecording.fromJSON(JSON.parse(json)), "PT-"],
      [InputRecording.fromJSON(JSON.parse(old)), "P--"],
      [JSON.parse(json.replace('"isJustTriggered":true', '"isJustTriggered":"no"')), "P--"],
    ] as const) {
      playback.load(recording);
      playback.play();
      expect(await steps(4)).toEqual([first, "P--", "--R", "---"]);
    }
  });

  it("on the first step, each player has its own press or its own hold", async () => {
    const { playback, steps } = await world(2);
    const down = { actionIndex: 0, value: true };
    const changes = [
      { player: 0, ...down },
      { player: 1, ...down, isJustTriggered: true },
    ] as const;
    const up = [{ player: 0, actionIndex: 0, value: false }];
    const frames = [
      { index: 0, changes },
      { index: 1, changes: up },
      // A mark counts on frame 0 only.
      { index: 2, changes: [{ ...changes[1], player: 0 }] },
    ];
    playback.load({ ...EMPTY, frameCount: 3, playerCount: 2, frames });
    playback.play();
    expect(await steps(3)).toEqual(["P-- PT-", "--R P--", "PT- P--"]);
  });

  it("an axis pushed from the first frame has its value from the first step", async () => {
    const { playback, record, steps, axes } = await world();
    playback.load(await record("110"));
    playback.play();
    await steps(4);
    expect(axes()).toEqual(["1 1,0", "1 1,0", "0 0,0", "0 0,0"]);
  });

  it("an axis that never changes keeps its value to the last step", async () => {
    const { playback, record, steps, axes } = await world();
    playback.load(await record("111"));
    playback.play();
    await steps(4);
    expect(axes()).toEqual(["1 1,0", "1 1,0", "1 1,0", "0 0,0"]);
  });

  it("at double speed, a press on the last frame is seen for one step, then the live input is back", async () => {
    expect(await shape("000001", 2)).toBe("0001-");
  });

  it("at a speed of 3 and of 100 too", async () => {
    expect([await shape("000001", 3), await shape("000001", 100)]).toEqual(["001-", "01-"]);
  });

  it("at half speed, the first and the last frame last two steps, as the others", async () => {
    expect(await shape("101", 0.5)).toBe("110011-");
  });

  it("a recording of one frame shows it for one step", async () => {
    const w = await world();
    w.playback.load(await w.record("1"));
    for (const speed of [1, 2, 0.5]) {
      w.playback.speed = speed;
      w.playback.play();
      expect(await toTheEnd(w)).toBe(speed === 0.5 ? "11-" : "1-");
    }
  });

  it("a recording with no frame ends at the first step, once, also in a loop", async () => {
    for (const loop of [false, true]) {
      const w = await world();
      let ends = 0;
      w.playback.onComplete(() => (ends += 1));
      w.playback.load(EMPTY);
      w.playback.loop = loop;
      w.playback.play();
      expect(await toTheEnd(w)).toBe("-");
      await w.steps(3);
      expect(ends).toBe(1);
    }
  });

  it("the completion comes after the last frame was read, once", async () => {
    for (const speed of [1, 2]) {
      const { playback, record, steps, read, log } = await world();
      playback.load(await record("000001"));
      playback.onComplete(() => void log.push(`complete ${read()}`));
      playback.speed = speed;
      playback.play();
      log.length = 0;
      await steps(9);
      expect(log.slice(log.indexOf("PT-"))).toEqual([
        "PT-",
        "complete ---",
        ...Array.from({ length: speed === 1 ? 3 : 5 }, () => "---"),
      ]);
    }
  });

  it("`currentFrame` is the last frame in the completion and after it, at any speed", async () => {
    for (const speed of [1, 2, 100]) {
      const w = await world();
      const seen: number[] = [];
      w.playback.load(await w.record("000001"));
      w.playback.onComplete(() => void seen.push(w.playback.currentFrame));
      w.playback.speed = speed;
      w.playback.play();
      await toTheEnd(w);
      expect([...seen, w.playback.currentFrame]).toEqual([5, 5]);
    }
  });

  it("`stop` before the end gives the live input back at once, with no completion", async () => {
    const { playback, record, steps, inNextStep, log } = await world();
    playback.load(await record("111111"));
    playback.onComplete(() => void log.push("complete"));
    playback.play();
    expect(await steps(2)).toEqual(["PT-", "P--"]);
    inNextStep(() => playback.stop());
    expect(await steps(8)).toEqual(Array.from({ length: 8 }, () => "---"));
    expect(log).not.toContain("complete");
  });

  it("a loop at double speed shows the last frame, then the first one, with no completion", async () => {
    const { playback, record, steps, log } = await world();
    playback.load(await record("000001"));
    playback.onComplete(() => void log.push("complete"));
    playback.loop = true;
    playback.speed = 2;
    playback.play();
    const pressed = (await steps(9)).map((read) => (read.startsWith("P") ? "1" : "0")).join("");
    expect(pressed).toBe("000100010");
    expect(log).not.toContain("complete");
  });

  it("`play` called in a step, before or after the system that reads, gives it the same frames", async () => {
    for (const when of ["before", "after"] as const) {
      const w = await world();
      w.playback.load(await w.record("1101"));
      w.inNextStep(() => w.playback.play(), when);
      expect(await w.steps(1)).toEqual(["---"]);
      expect(await toTheEnd(w)).toBe("1101-");
    }
  });

  it("a recording given to `InputPlugin` shows its first frame at the first step", async () => {
    const recording = await (await world()).record("1100");
    expect(await toTheEnd(await world(1, recording))).toBe("1100-");
  });

  it("a pause before the first step, then in the middle, loses no frame and adds none", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("1011"));
    playback.play();
    playback.pause();
    expect(await steps(2)).toEqual(["---", "---"]);
    playback.play();
    expect(await steps(2)).toEqual(["PT-", "--R"]);
    playback.pause();
    expect(await steps(2)).toEqual(["---", "---"]);
    playback.play();
    expect(await steps(3)).toEqual(["PT-", "P--", "---"]);
  });

  it("`play` after `seek` goes on from there, and the last frame is seen for one step", async () => {
    const w = await world();
    w.playback.load(await w.record("001001"));
    w.playback.seek(1);
    w.playback.play();
    expect(await toTheEnd(w)).toBe("1001-");
    w.playback.seek(5);
    w.playback.play();
    expect(await toTheEnd(w)).toBe("1-");
  });

  it("`play` after the end, or in the completion, plays the whole recording again", async () => {
    const w = await world();
    w.playback.load(await w.record("1101"));
    w.playback.play();
    expect(await toTheEnd(w)).toBe("1101-");
    w.playback.play();
    expect(w.playback.currentFrame).toBe(0);
    expect(await toTheEnd(w)).toBe("1101-");
    const off = w.playback.onComplete(() => {
      off();
      w.playback.play();
    });
    w.playback.play();
    // The step of the completion reads nothing pressed, then the first frame comes.
    expect(await toTheEnd(w)).toBe("110101101-");
  });

  it("`stop` in the `onFrame` of a loop gives the live input back", async () => {
    const { playback, record, live } = await world();
    playback.load(await record("1111"));
    playback.loop = true;
    playback.play();
    let firsts = 0;
    playback.onFrame((frame) => {
      if (frame === 0 && (firsts += 1) === 2) playback.stop();
    });
    expect(await live("000001")).toEqual(["PT-", "P--", "P--", "P--", "---", "PT-"]);
  });

  it("another recording played from the last `onFrame` is played whole", async () => {
    const w = await world();
    const next = await w.record("0110");
    w.playback.load(await w.record("001"));
    w.playback.play();
    const off = w.playback.onFrame((frame) => {
      if (frame !== 2) return;
      off();
      w.playback.load(next);
      w.playback.play();
    });
    expect(await toTheEnd(w)).toBe("0000110-");
  });

  it("`onFrame` gives each frame that is shown, the first and the last ones too", async () => {
    for (const [speed, shown] of [
      [1, [0, 1, 2, 3, 4, 5]],
      [2, [0, 2, 4, 5]],
    ] as const) {
      const w = await world();
      const frames: number[] = [];
      w.playback.onFrame((frame) => void frames.push(frame));
      w.playback.load(await w.record("010010"));
      w.playback.speed = speed;
      w.playback.play();
      await toTheEnd(w);
      expect(frames).toEqual(shown);
      w.playback.seek(5);
      w.playback.play();
      await toTheEnd(w);
      expect(frames).toEqual([...shown, 5]);
    }
  });
});

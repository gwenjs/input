/**
 * What a game reads while a recording is played back. Real engine (real WASM), the real input plugin, a
 * real recorder fed by DOM key events, and one system that reads the action at each step.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineSystem, onUpdate } from "#gwen/system";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { InputPlayback, InputRecording } from "../src/index.js";

const STEP = 1 / 60;
const jump = defineAction("PbJump", { type: "button" });
const gameplay = defineInputContext("pb-gameplay", {
  priority: 0,
  bindings: [bind(jump, Keys.Space)],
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
  /** The same, recorded. */
  readonly record: (keys: string) => Promise<InputRecording>;
  /** Runs `act` inside the next step, before the system reads the action. */
  readonly inNextStep: (act: () => void) => void;
}

/** What each player reads: `P` pressed, `T` just pressed, `R` just released, `-` for no. */
async function world(players = 1): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({ contexts: { "pb-gameplay": gameplay }, eventTarget: target, players }),
  );
  const input = engine.inject("input");
  const { playback, recorder } = input;
  let reads: string[] = [];
  let act: (() => void) | undefined;
  const First = defineSystem("PbFirst", () => {
    onUpdate(() => {
      act?.();
      act = undefined;
    });
  });
  const Reader = defineSystem("PbReader", () => {
    onUpdate(() => {
      const seen = Array.from({ length: players }, (_, i) => {
        const { isPressed, isJustTriggered, isJustReleased } = input.player(i).action(jump);
        return (
          (isPressed ? "P" : "-") + (isJustTriggered ? "T" : "-") + (isJustReleased ? "R" : "-")
        );
      });
      reads.push(seen.join(" "));
    });
  });
  await engine.use(First());
  await engine.use(Reader());
  await engine.startExternal();

  const steps = async (count: number): Promise<string[]> => {
    reads = [];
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
  const record = async (keys: string): Promise<InputRecording> => {
    recorder.start();
    await live(keys);
    recorder.stop();
    await live("00");
    return recorder.export();
  };
  return { playback, steps, live, record, inNextStep: (next) => void (act = next) };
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
  });

  it("a loop that starts on a held button reads it held, not just pressed", async () => {
    const { playback, record, steps } = await world();
    playback.load(await record("1100"));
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

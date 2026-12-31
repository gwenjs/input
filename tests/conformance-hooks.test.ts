import { afterEach, describe, expect, it, vi } from "vitest";
import type { GwenEngine } from "#gwen/core";
import { createEngine } from "@gwenjs/core/node";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";

const Jump = defineAction("Jump", { type: "button" });
const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space)],
});

const engines: GwenEngine[] = [];

/** Installs the plugin and asserts the install resolved: a rejection is a failed assertion. */
async function install(engine: GwenEngine, config: InputPluginConfig): Promise<void> {
  const outcome = await engine.use(InputPlugin({ contexts: { gameplay }, ...config })).then(
    () => ({ installed: true as const }),
    (error: unknown) => ({ installed: false as const, error }),
  );
  expect(outcome.installed, "InputPlugin installs on the stack core").toBe(true);
}

async function openEngine(config: InputPluginConfig = {}): Promise<GwenEngine> {
  const engine = await createEngine({ variant: "light", maxEntities: 64 });
  engines.push(engine);
  await install(engine, { eventTarget: new EventTarget(), ...config });
  await engine.startExternal();
  return engine;
}

function press(target: EventTarget, code: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { code }));
}

function input(engine: GwenEngine): InputService {
  return engine.inject("input");
}

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

describe("InputPlugin on the stack core", () => {
  it("a keydown reaches the bound action only after one advance", async () => {
    const engine = await openEngine({ eventTarget: window });
    press(window, "Space");
    expect(input(engine).player(0).action(Jump).isPressed, "before the advance").toBe(false);
    await engine.advance(1 / 60);
    expect(input(engine).player(0).action(Jump).isPressed, "after one advance").toBe(true);
  });

  it("a key held for two advances is just triggered on the first one only", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    press(target, "Space");
    await engine.advance(1 / 60);
    expect(input(engine).player(0).action(Jump).isJustTriggered, "first advance").toBe(true);
    await engine.advance(1 / 60);
    const second = input(engine).player(0).action(Jump);
    expect(second.isJustTriggered, "second advance").toBe(false);
    expect(second.isPressed, "second advance").toBe(true);
  });

  it("the timeout of captureNextInput counts the dt of engine:tick in seconds", async () => {
    const engine = await openEngine();
    let outcome: unknown = "pending";
    void input(engine)
      .player(0)
      .captureNextInput({ timeout: 100 })
      .then((source) => {
        outcome = source;
      });
    await engine.advance(1 / 60);
    await Promise.resolve();
    expect(outcome, "after 1 frame of 16.7 ms").toBe("pending");
    for (let frame = 0; frame < 6; frame += 1) await engine.advance(1 / 60);
    await Promise.resolve();
    expect(outcome, "after 7 frames of 16.7 ms").toBeNull();
  });

  it("the recorder captures the frame of the press in engine:afterTick, after the players updated", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    const { recorder } = input(engine);
    recorder.start();
    press(target, "Space");
    await engine.advance(1 / 60);
    await engine.advance(1 / 60);
    recorder.stop();
    expect(recorder.frameCount).toBe(2);
    expect(recorder.export().frames[0]).toEqual({
      index: 0,
      changes: [{ player: 0, actionIndex: 0, value: true, isJustTriggered: true }],
    });
  });

  it("the recorder marks a press of its first frame from the live input, also during a playback", async () => {
    const down = { player: 0, actionIndex: 0, value: true } as const;
    for (const [live, played] of [
      ["down before", { ...down, isJustTriggered: true }],
      ["down on frame 0", { ...down, value: false }],
    ] as const) {
      const target = new EventTarget();
      const engine = await openEngine({ eventTarget: target });
      const { recorder, playback } = input(engine);
      if (live === "down before") {
        press(target, "Space");
        await engine.advance(1 / 60);
      }
      playback.load({
        version: 1,
        frameCount: 2,
        targetFps: 60,
        playerCount: 1,
        actionNames: [Jump.name],
        frames: [{ index: 0, changes: [played] }],
      });
      playback.play();
      recorder.start();
      if (live === "down on frame 0") press(target, "Space");
      await engine.advance(1 / 60);
      recorder.stop();
      const [first] = recorder.export().frames;
      expect(first?.changes, live).toEqual([
        live === "down before" ? down : { ...down, isJustTriggered: true },
      ]);
      // The game still reads the playback.
      expect(input(engine).player(0).action(Jump).isPressed).toBe(played.value);
    }
  });

  it("after unuse no device update runs", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    press(target, "Space");
    await engine.advance(1 / 60);
    const player = input(engine).player(0);
    expect(player.action(Jump).isJustTriggered, "before unuse").toBe(true);
    await engine.unuse("@gwenjs/input");
    await engine.advance(1 / 60);
    await engine.advance(1 / 60);
    expect(player.action(Jump).isJustTriggered, "frozen after unuse").toBe(true);
  });

  it("a plugin installed again after unuse updates the devices once per advance", async () => {
    const engine = await openEngine();
    await engine.unuse("@gwenjs/input");
    const target = new EventTarget();
    await install(engine, { eventTarget: target });
    press(target, "Space");
    await engine.advance(1 / 60);
    expect(input(engine).player(0).action(Jump).isJustTriggered).toBe(true);
  });

  it("two engines keep their own device state", async () => {
    const targetA = new EventTarget();
    const engineA = await openEngine({ eventTarget: targetA });
    const engineB = await openEngine({ eventTarget: new EventTarget() });
    press(targetA, "Space");
    await engineA.advance(1 / 60);
    await engineB.advance(1 / 60);
    expect(input(engineA).player(0).action(Jump).isPressed, "engine A").toBe(true);
    expect(input(engineB).player(0).action(Jump).isPressed, "engine B").toBe(false);
  });

  it("a plugin with 2 players provides player:0 and player:1 and no other player", async () => {
    const engine = await openEngine({ players: 2 });
    expect(engine.tryInject("player:0"), "player:0").toBeDefined();
    expect(engine.tryInject("player:1"), "player:1").toBeDefined();
    expect(engine.tryInject("player:2"), "player:2").toBeUndefined();
  });

  it("an invalid players count rejects use() with CORE:PLUGIN_OPTIONS_INVALID and leaves no frame hook", async () => {
    const engine = await createEngine({ variant: "light", maxEntities: 64 });
    engines.push(engine);
    const outcome = await engine
      .use(InputPlugin({ players: 5, eventTarget: new EventTarget() }))
      .then(
        () => ({ rejected: false as const }),
        (error: unknown) => ({ rejected: true as const, error }),
      );
    expect(outcome.rejected, "use() rejects").toBe(true);
    expect(Reflect.get(Object(outcome.rejected ? outcome.error : undefined), "code")).toBe(
      "CORE:PLUGIN_OPTIONS_INVALID",
    );
    await engine.startExternal();
    await expect(engine.advance(1 / 60)).resolves.toBeUndefined();
  });

  it("engine:tick does nothing when there is no window", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    press(target, "Space");
    vi.stubGlobal("window", undefined);
    try {
      await engine.advance(1 / 60);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(input(engine).player(0).action(Jump).isPressed).toBe(false);
  });

  it("the debug API ticks in engine:afterTick, after the players updated", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    const pressed: boolean[] = [];
    input(engine).debug?.onFrame((snapshot) => {
      pressed.push(snapshot.players[0]?.actions[0]?.isJustTriggered ?? false);
    });
    press(target, "Space");
    await engine.advance(1 / 60);
    expect(pressed).toEqual([true]);
  });

  it("the playback position moves one recorded frame per advance of 1/60", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    const { recorder, playback } = input(engine);
    recorder.start();
    press(target, "Space");
    for (let frame = 0; frame < 3; frame += 1) await engine.advance(1 / 60);
    recorder.stop();
    playback.load(recorder.export());
    playback.play();
    const frames: number[] = [];
    for (let step = 0; step < 3; step += 1) {
      await engine.advance(1 / 60);
      frames.push(playback.currentFrame);
    }
    expect(frames).toEqual([0, 1, 2]);
  });
});

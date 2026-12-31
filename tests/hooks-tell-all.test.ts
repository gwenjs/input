/**
 * Ticket #142: the hooks tell each binding that changed, each end of a playback, and the player of
 * a context. Real engine, real plugin, a listener on the hooks of the engine.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine } from "@gwenjs/core/testing";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";
import { closeWorlds, FRAME, openWorld } from "./fixtures/touch-world.js";

const jump = defineAction("HtJump", { type: "button" });
const run = defineAction("HtRun", { type: "button" });
const game = defineInputContext("game", {
  priority: 0,
  bindings: [bind(jump, Keys.Space), bind(run, Keys.R), bind(jump, Keys.W)],
});
const menu = defineInputContext("menu", { priority: 10, bindings: [bind(jump, Keys.Enter)] });

/** A file that puts `key` on the binding `bindingIndex` of `HtJump` in `context`. */
const file = (...keys: [context: string, bindingIndex: number, key: string][]) => ({
  version: 2 as const,
  player: 0,
  overrides: keys.map(([context, bindingIndex, newBinding]) => ({
    actionId: "HtJump",
    context,
    bindingIndex,
    newBinding,
  })),
});

async function open(config: InputPluginConfig = {}) {
  const { handle } = await openWorld({ contexts: [game, menu], config: { players: 2, ...config } });
  const { hooks } = handle.engine;
  const seen: unknown[][] = [];
  hooks.hook("input:bindingChanged", (...told) => void seen.push(told));
  hooks.hook("input:contextActivated", (...told) => void seen.push(["open", ...told]));
  hooks.hook("input:contextDeactivated", (...told) => void seen.push(["close", ...told]));
  hooks.hook("input:recordingState", (...told) => void seen.push(told));
  const input = handle.engine.inject("input");
  /** What the listeners were given since the last call. */
  const told = (): unknown[][] => seen.splice(0);
  return { engine: handle.engine, input, told, seen };
}

afterEach(closeWorlds);

describe("#142 input:bindingChanged", () => {
  it("resetBindings() tells each binding that changes, once, with its player", async () => {
    const { input, told } = await open();
    const player = input.player(1);
    player.rebind(jump, 2, Keys.E);
    player.rebind(run, 0, Keys.T);
    player.rebind(jump, 1, Keys.W); // its default
    told();
    player.resetBindings();
    expect(told()).toEqual([
      [1, "HtRun", 0],
      [1, "HtJump", 2],
    ]);
  });

  it("rebind() and resetBinding() tell their own binding, and resetBindings() the ones left", async () => {
    const { input, told } = await open();
    const player = input.player(1);
    player.rebind(jump, 0, Keys.J);
    player.rebind(jump, 2, Keys.E);
    const seen = [told()];
    player.resetBinding(jump, 2);
    seen.push(told());
    player.resetBindings();
    expect([...seen, told()]).toEqual([
      [
        [1, "HtJump", 0],
        [1, "HtJump", 2],
      ],
      [[1, "HtJump", 2]],
      [[1, "HtJump", 0]],
    ]);
  });

  it("importBindings() tells what it changes, puts back or keeps", async () => {
    const { input, told } = await open();
    const player = input.player(0);
    player.importBindings(file(["game", 0, Keys.J], ["game", 1, Keys.K]));
    const first = told();
    // The binding 0 keeps J, the binding 1 is W again, and the one of the menu changes.
    player.importBindings(file(["menu", 0, Keys.M], ["game", 0, Keys.J]));
    expect([first, told()]).toEqual([
      [
        [0, "HtJump", 0],
        [0, "HtJump", 1],
      ],
      [
        [0, "HtJump", 1],
        [0, "HtJump", 2],
      ],
    ]);
  });

  it("activateAccessibilityProfile() tells the same", async () => {
    const accessibilityProfiles = { left: file(["game", 0, Keys.Q]) };
    const { input, told } = await open({ accessibilityProfiles });
    input.player(1).activateAccessibilityProfile("left");
    const first = told();
    input.player(1).activateAccessibilityProfile("left");
    expect([first, told()]).toEqual([[[1, "HtJump", 0]], []]);
  });

  it("`initialBindings` tells nothing: the player starts with them", async () => {
    const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
    try {
      const seen: unknown[][] = [];
      handle.engine.hooks.hook("input:bindingChanged", (...told) => void seen.push(told));
      const initialBindings = [file(["game", 0, Keys.J])];
      await handle.engine.use(
        InputPlugin({ contexts: { game }, initialBindings, eventTarget: new EventTarget() }),
      );
      const start = seen.splice(0);
      handle.engine.inject("input").player(0).resetBindings();
      expect([start, seen]).toEqual([[], [[0, "HtJump", 0]]]);
    } finally {
      await handle.dispose();
    }
  });

  it("a refused file, and a reset with nothing to reset, tell nothing", async () => {
    const { input, told } = await open();
    const player = input.player(0);
    player.importBindings(file(["game", 0, Keys.J]));
    // As the game reads it from its storage.
    const refused = JSON.parse(JSON.stringify({ ...file(), version: 1 }));
    const seen = [told().length];
    player.importBindings(refused);
    seen.push(told().length);
    player.resetBindings();
    seen.push(told().length);
    player.resetBindings();
    expect([...seen, told().length]).toEqual([1, 0, 1, 0]);
  });

  it("a listener reads the new bindings of all, and can change one", async () => {
    const { engine, input, told } = await open();
    const player = input.player(0);
    player.rebind(jump, 0, Keys.J);
    player.rebind(run, 0, Keys.K);
    told();
    const read: unknown[] = [];
    engine.hooks.hook("input:bindingChanged", (_player, action, index) => {
      read.push(player.exportBindings().overrides.length);
      if (action === "HtJump" && index === 0) player.rebind(jump, 1, Keys.E);
    });
    player.resetBindings();
    expect([read, told()]).toEqual([
      [0, 1, 1],
      [
        [0, "HtJump", 0],
        [0, "HtJump", 1],
        [0, "HtRun", 0],
      ],
    ]);
  });
});

/** A playback of three frames, of a recording that the game made. */
async function play() {
  const world = await open();
  const { input, engine, told } = world;
  input.recorder.start();
  for (let i = 0; i < 3; i += 1) await engine.advance(FRAME);
  input.recorder.stop();
  input.playback.load(input.recorder.export());
  told();
  return world;
}

describe("#142 input:recordingState at the end of a playback", () => {
  it("is 'stopped', once, before onComplete, also when the game calls stop() then", async () => {
    const { input, engine, seen } = await play();
    input.playback.onComplete(() => void seen.push(["complete"]));
    input.playback.play();
    for (let i = 0; i < 8; i += 1) await engine.advance(FRAME);
    input.playback.stop();
    expect(seen).toEqual([["playing"], ["stopped"], ["complete"]]);
  });

  it("is told only when a loop ends", async () => {
    const { input, engine, told } = await play();
    input.playback.loop = true;
    input.playback.play();
    for (let i = 0; i < 12; i += 1) await engine.advance(FRAME);
    const looping = told();
    input.playback.loop = false;
    for (let i = 0; i < 8; i += 1) await engine.advance(FRAME);
    expect([looping, told()]).toEqual([[["playing"]], [["stopped"]]]);
  });
});

describe("#142 input:recordingState when a recording is loaded", () => {
  it("is 'stopped', once, when a playback runs or is paused, also when the game calls stop() then", async () => {
    const { input, told } = await play();
    const { playback } = input;
    const again = input.recorder.export();
    playback.play();
    playback.load(again);
    const seen = [told()];
    playback.stop();
    seen.push(told());
    playback.load(again);
    playback.play();
    playback.pause();
    playback.load(again);
    seen.push(told());
    playback.stop();
    expect([...seen, told()]).toEqual([
      [["playing"], ["stopped"]],
      [],
      [["playing"], ["paused"], ["stopped"]],
      [],
    ]);
  });

  it("is not told when no playback was started since the last end", async () => {
    const { input, engine, told } = await play();
    const { playback } = input;
    const again = input.recorder.export();
    playback.load(again); // After a load().
    playback.stop();
    playback.load(again); // After a stop().
    const before = told();
    playback.play();
    for (let i = 0; i < 8; i += 1) await engine.advance(FRAME);
    playback.load(again); // After the end.
    expect([before, told()]).toEqual([[], [["playing"], ["stopped"]]]);
  });

  it("a listener can play the new recording", async () => {
    const { input, engine, told } = await play();
    const { playback } = input;
    const again = input.recorder.export();
    playback.play();
    let left = 1;
    engine.hooks.hook("input:recordingState", (state) => {
      if (state === "stopped" && left-- > 0) playback.play();
    });
    playback.load(again);
    const seen = [told(), playback.isPlaying];
    playback.stop();
    expect([...seen, told()]).toEqual([
      [["playing"], ["stopped"], ["playing"]],
      true,
      [["stopped"]],
    ]);
  });
});

describe("#142 the hooks of the contexts", () => {
  it("give the player as their last argument", async () => {
    const { input, told } = await open();
    input.player(1).activateContext("menu");
    input.player(0).deactivateContext("menu");
    input.player(1).deactivateContext("menu");
    expect(told()).toEqual([
      ["open", "menu", 10, 1],
      ["close", "menu", 0],
      ["close", "menu", 1],
    ]);
  });
});

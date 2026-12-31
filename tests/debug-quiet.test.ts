/**
 * Ticket #148: `input.debug` copies nothing in a frame where nobody asks, and still tells the same
 * things. Real engine, real input plugin, in development, and DOM key events.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { ActionTriggeredEvent, BindingChangedEvent } from "../src/index.js";

const jump = defineAction("DqJump", { type: "button" });
const ok = defineAction("DqOk", { type: "button" });

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

async function game(players = 1) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  const contexts = {
    game: defineInputContext("game", { priority: 0, bindings: [bind(jump, Keys.Space)] }),
    menu: defineInputContext("menu", { priority: 10, bindings: [bind(ok, Keys.Enter)] }),
  };
  const defaultActiveContexts = ["game"];
  await engine.use(InputPlugin({ contexts, defaultActiveContexts, eventTarget, players }));
  await engine.startExternal();
  const input = engine.inject("input");
  const { debug } = input;
  if (debug === null) throw new Error("no debug API in development");
  await engine.advance(16);
  return {
    input,
    debug,
    player: input.player(0),
    frame: () => engine.advance(16),
    key: (type: "keydown" | "keyup", code: string) =>
      eventTarget.dispatchEvent(new KeyboardEvent(type, { code })),
  };
}

it("nobody listens: the history has the press and the release", async () => {
  const { debug, frame, key } = await game();
  key("keydown", Keys.Space);
  await frame();
  key("keyup", Keys.Space);
  await frame();
  expect(debug.getActionHistory("DqJump", 9).map(({ type }) => type)).toEqual([
    "triggered",
    "released",
  ]);
});

it("nobody listens: the history has the press of an action whose context opened later", async () => {
  const { debug, player, frame, key } = await game();
  player.activateContext("menu");
  key("keydown", Keys.Enter);
  await frame();
  expect(debug.getActionHistory("DqOk", 9)).toMatchObject([{ type: "triggered", player: 0 }]);
});

it("nobody listens: the history has the press that a recording plays", async () => {
  const { input, debug, frame, key } = await game();
  input.recorder.start();
  key("keydown", Keys.Space);
  await frame();
  key("keyup", Keys.Space);
  await frame();
  input.recorder.stop();
  input.playback.load(input.recorder.export());
  const before = debug.getActionHistory("DqJump", 9).length;
  input.playback.play();
  for (let i = 0; i < 4; i += 1) await frame();
  expect(debug.getActionHistory("DqJump", 9).slice(before)).toMatchObject([
    { type: "triggered" },
    { type: "released" },
  ]);
});

it("a listener that is added late hears the next change and not the one before", async () => {
  const { debug, player, frame, key } = await game();
  key("keydown", Keys.Space);
  player.activateContext("menu");
  player.rebind(jump, 0, Keys.J);
  await frame();
  const contexts = vi.fn();
  const bindings = vi.fn();
  debug.onContextChanged(contexts);
  debug.onBindingChanged(bindings);
  await frame();
  expect([contexts.mock.calls, bindings.mock.calls]).toEqual([[], []]);
  player.deactivateContext("menu");
  player.rebind(jump, 0, Keys.K);
  await frame();
  expect(contexts.mock.calls).toMatchObject([[{ activeContexts: ["game"] }]]);
  expect(bindings.mock.calls).toMatchObject([[{ actionName: "DqJump", player: 0 }]]);
});

it("a binding that a listener of the press changes is told in the same frame", async () => {
  const { debug, player, frame, key } = await game();
  const pressed: ActionTriggeredEvent[] = [];
  const changed: BindingChangedEvent[] = [];
  debug.onActionTriggered((event) => {
    pressed.push(event);
    player.rebind(jump, 0, Keys.J);
  });
  debug.onBindingChanged((event) => changed.push(event));
  key("keydown", Keys.Space);
  await frame();
  expect(pressed).toMatchObject([{ actionName: "DqJump", value: true }]);
  expect(changed.map(({ frame: at }) => at)).toEqual([pressed[0].frame]);
});

it("a context that a listener of the press opens is told in the next frame", async () => {
  const { debug, player, frame, key } = await game();
  const contexts = vi.fn();
  debug.onActionTriggered(() => player.activateContext("menu"));
  debug.onContextChanged(contexts);
  key("keydown", Keys.Space);
  await frame();
  expect(contexts).not.toHaveBeenCalled();
  await frame();
  expect(contexts.mock.calls).toMatchObject([[{ activeContexts: ["menu", "game"] }]]);
});

it("what a listener changes for another player is told in the next frame", async () => {
  const { input, debug, frame, key } = await game(2);
  const told: string[] = [];
  debug.onActionTriggered(({ player }) => {
    if (player !== 0) return;
    input.player(1).activateContext("menu");
    input.player(1).assignDevice("gamepad", 3);
  });
  debug.onContextChanged(({ player, activeContexts }) =>
    told.push(`${player}: ${activeContexts.join()}`),
  );
  debug.onDeviceChanged(({ player, device }) => told.push(`${player}: ${device.type}`));
  key("keydown", Keys.Space);
  await frame();
  expect(told).toEqual([]);
  await frame();
  expect(told).toEqual(["1: menu,game", "1: gamepad"]);
});

it("what a listener of the frame changes is told in the next frame", async () => {
  const { debug, player, frame } = await game();
  const told: string[] = [];
  const stop = debug.onFrame(() => {
    player.activateContext("menu");
    player.assignDevice("gamepad", 2);
  });
  debug.onContextChanged(({ activeContexts }) => told.push(activeContexts.join()));
  debug.onDeviceChanged(({ device }) => told.push(device.type));
  await frame();
  stop();
  expect(told).toEqual([]);
  await frame();
  expect(told).toEqual(["menu,game", "gamepad"]);
});

it("a listener that stops the playback hides no press of the frame", async () => {
  const { input, debug, frame, key } = await game(2);
  input.recorder.start();
  key("keydown", Keys.Space);
  await frame();
  input.recorder.stop();
  key("keyup", Keys.Space);
  await frame();
  const pressed: number[] = [];
  debug.onActionTriggered(({ player }) => {
    pressed.push(player);
    if (input.playback.state === "playing") input.playback.stop();
  });
  input.playback.load(input.recorder.export());
  input.playback.play();
  for (let i = 0; i < 3; i += 1) await frame();
  expect(pressed).toEqual([0, 1]);
});

it("a listener that throws loses no change of a binding", async () => {
  const { debug, player, frame, key } = await game();
  const changed: string[] = [];
  const stop = debug.onActionTriggered(() => {
    throw new Error("a broken listener");
  });
  debug.onBindingChanged(({ actionName }) => changed.push(actionName));
  player.rebind(ok, 0, Keys.K);
  key("keydown", Keys.Space);
  await frame().catch(() => undefined);
  stop();
  expect(changed).toEqual([]);
  await frame();
  expect(changed).toEqual(["DqOk"]);
});

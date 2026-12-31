/**
 * Ticket #123 in a game with scenes and `lockHeldOnSceneChange: false`, where what is held is a
 * press of the next scene: not a button of a gamepad that changed hands. Real engine, real scene
 * runtime, real input plugin.
 */
import { afterEach, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadButtons,
  InputPlugin,
  usePlayer,
} from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";
import { southDown } from "./fixtures/pad.js";

const { South, East } = GamepadButtons;
const jump = defineAction("GsJump", { type: "button" });
const ok = defineAction("GsOk", { type: "button" });
const contextsOf = (source: number) => ({
  game: defineInputContext("game", { priority: 0, bindings: [bind(jump, source)] }),
  menu: defineInputContext("menu", { priority: 10, bindings: [bind(ok, South)] }),
});
const title = defineScene("GsTitle", () => {});
const paused = defineScene("GsPaused", () => usePlayer(0).activateContext("menu"));
const level = defineScene("GsLevel", () => usePlayer(0).activateContext("game"));

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

it.each([
  ["a closed context that the next scene opens", title, [], South],
  ["the same, with a button that the player chose", title, [], East],
  ["a menu that took the button, and closes with its scene", paused, ["game"], South],
])("%s: the held button is no press", async (_, first, defaultActiveContexts, source) => {
  Object.defineProperty(navigator, "getGamepads", { value: southDown, configurable: true });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  await engine.use(
    InputPlugin({
      contexts: contextsOf(source),
      defaultActiveContexts,
      players: 2,
      eventTarget: new EventTarget(),
      lockHeldOnSceneChange: false,
    }),
  );
  await engine.startExternal();
  await startScenes(engine, (r) => [first, level].forEach((s) => r.register(s)), first.sceneName);
  const player = engine.inject("input").player(0);
  if (source !== South) player.rebind(jump, 0, South);
  await engine.advance(1 / 60);
  player.assignDevice("gamepad", 0);
  await engine.advance(1 / 60);
  await engine.run(() => useScenes()).replace(level.sceneName);
  const seen: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    await engine.advance(1 / 60);
    seen.push(readButton(player, jump));
  }
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  await engine.advance(1 / 60);
  Object.defineProperty(navigator, "getGamepads", { value: southDown, configurable: true });
  await engine.advance(1 / 60);
  expect([...seen, readButton(player, jump)]).toEqual(["---", "---", "---", "PJ-"]);
});

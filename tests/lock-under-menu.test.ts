/**
 * A stick bound to a button waits for its release, and keeps waiting while a menu takes it: with
 * `lockHeldOnSceneChange: false`, it is no press when the scene closes the menu. Real engine, real
 * scene runtime, real input plugin, and a gamepad.
 */
import { afterEach, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
  usePlayer,
} from "../src/index.js";
import { closeLevels, openLevels, readButton } from "./fixtures/levels-world.js";
import { makePad } from "./fixtures/pad.js";

const jump = defineAction("LuJump", { type: "button" });
const ok = defineAction("LuOk", { type: "button" });
const contexts = {
  game: defineInputContext("game", {
    priority: 0,
    bindings: [bind(jump, GamepadStick.Left), bind(jump, Keys.Enter)],
  }),
  menu: defineInputContext("menu", { priority: 10, bindings: [bind(ok, GamepadStick.Left)] }),
};
const title = defineScene("LuTitle", () => {});
const paused = defineScene("LuPaused", () => usePlayer(0).activateContext("menu"));
const level = defineScene("LuLevel", () => {});

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
  await closeLevels();
});

it("a held stick that a context locked is no press after a menu took it", async () => {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts,
      defaultActiveContexts: [],
      eventTarget: target,
      lockHeldOnSceneChange: false,
    }),
  );
  await engine.startExternal();
  const scenes = [title, paused, level];
  await startScenes(engine, (r) => scenes.forEach((s) => r.register(s)), title.sceneName);
  const player = engine.inject("input").player(0);
  const go = (to: string) => engine.run(() => useScenes()).replace(to);
  const seen: string[] = [];
  const frame = async (): Promise<void> => {
    await engine.advance(1 / 60);
    seen.push(readButton(player, jump));
  };
  const key = (type: string) => target.dispatchEvent(new KeyboardEvent(type, { code: "Enter" }));
  key("keydown");
  const pad = makePad(0, [1, 0, 0, 0]);
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  await frame();
  player.activateContext("game");
  await frame();
  await go(paused.sceneName);
  await frame();
  await go(level.sceneName);
  await frame();
  await frame();
  expect(seen).toEqual(["---", "---", "---", "---", "---"]);
  // The key is let go and pressed again between two frames: its lock ends.
  key("keyup");
  key("keydown");
  await frame();
  await frame();
  expect(seen.slice(5)).toEqual(["PJ-", "P--"]);
});

it("a menu gives back one axis of a stick, and the other one holds the action: it goes on", async () => {
  const w = await openLevels({
    menu: [10, [bind(ok, GamepadStick.LeftX)]],
    game: [0, [bind(jump, GamepadStick.Left)]],
  });
  w.pad.axes[0] = w.pad.axes[1] = 1;
  const seen = [await w.frame(jump)];
  w.player.deactivateContext("menu");
  seen.push(await w.frame(jump), await w.frame(jump));
  // With x alone, that the menu had, it is no press.
  w.player.activateContext("menu");
  w.pad.axes[1] = 0;
  seen.push(await w.frame(jump));
  w.player.deactivateContext("menu");
  seen.push(await w.frame(jump));
  expect(seen).toEqual(["PJ-", "P--", "P--", "--R", "---"]);
});

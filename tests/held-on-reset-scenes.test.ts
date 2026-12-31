/**
 * Ticket #124, with scenes and `lockHeldOnSceneChange: false`: a scene opens a context with a key
 * held, after the bindings were reset or loaded. Real engine, scene runtime and input plugin.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
  usePlayer,
} from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";

const jump = defineAction("Jump", { type: "button" });
const title = defineScene("HrTitle", () => {});
const level = defineScene("HrLevel", () => usePlayer(0).activateContext("level"));

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
});

/** One binding object in `game` and in `level`, both closed. The scene `level` opens the second. */
async function open() {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  const bindings = [bind(jump, Keys.Space)];
  await engine.use(
    InputPlugin({
      contexts: {
        game: defineInputContext("game", { priority: 0, bindings }),
        level: defineInputContext("level", { priority: 0, bindings }),
      },
      defaultActiveContexts: [],
      eventTarget,
      lockHeldOnSceneChange: false,
    }),
  );
  await engine.startExternal();
  await startScenes(engine, (r) => [title, level].forEach((s) => r.register(s)), title.sceneName);
  const player = engine.inject("input").player(0);
  return {
    player,
    down: () => void eventTarget.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.Space })),
    startLevel: () => engine.run(() => useScenes()).replace(level.sceneName),
    frame: async (): Promise<string> => {
      await engine.advance(1 / 60);
      return readButton(player, jump);
    },
  };
}

it("a closed context gets a held key: it is no press when a scene opens it", async () => {
  const w = await open();
  w.player.rebind(jump, 1, Keys.Enter);
  w.down();
  await w.frame();
  w.player.resetBindings();
  await w.startLevel();
  expect([await w.frame(), await w.frame()]).toEqual(["---", "---"]);
});

it("the held key goes on in the loaded context, and is no press of the other one", async () => {
  const w = await open();
  w.player.activateContext("game");
  w.down();
  expect(await w.frame()).toBe("PJ-");
  const override = { actionId: jump.name, context: "game", bindingIndex: 0 };
  const overrides = [{ ...override, newBinding: Keys.Space }];
  w.player.importBindings({ version: 2, player: 0, overrides });
  expect(await w.frame()).toBe("P--");
  w.player.deactivateContext("game");
  await w.startLevel();
  const seen = [await w.frame(), await w.frame()];
  expect(seen.filter((read) => read.includes("J"))).toEqual([]);
});

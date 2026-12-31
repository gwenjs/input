/**
 * Ticket #98 with scenes and recordings: a context that is suspended takes nothing, and a key that
 * is given back follows `lockHeldOnSceneChange` when a scene does it. Real engine, real scene
 * runtime, real input plugin and DOM key events.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes, type SceneFactory } from "#gwen/scene";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
  usePlayer,
} from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";

const jump = defineAction("CsJump", { type: "button" });
const ok = defineAction("CsOk", { type: "button" });
const save = defineAction("CsSave", { type: "button" });
const levels = {
  game: defineInputContext("game", { priority: 0, bindings: [bind(jump, Keys.Enter)] }),
  menu: defineInputContext("menu", { priority: 10, bindings: [bind(ok, Keys.Enter)] }),
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

type Lock = InputPluginConfig["lockHeldOnSceneChange"];
type Plugin = ReturnType<typeof defineActor>["_plugin"];

/** An engine on `scenes`, the first one entered, with `game` active from the start. */
async function world(
  scenes: readonly SceneFactory[],
  lockHeldOnSceneChange?: Lock,
  plugins: readonly Plugin[] = [],
  contexts: InputPluginConfig["contexts"] = levels,
) {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts,
      defaultActiveContexts: Object.keys(contexts ?? {}).filter((key) => key !== "menu"),
      eventTarget: target,
      ...(lockHeldOnSceneChange === undefined ? {} : { lockHeldOnSceneChange }),
    }),
  );
  for (const plugin of plugins) await engine.use(plugin);
  await engine.startExternal();
  const first = scenes[0]?.sceneName;
  await startScenes(engine, (registry) => scenes.forEach((s) => registry.register(s)), first);
  const input = engine.inject("input");
  return {
    input,
    scenes: engine.run(() => useScenes()),
    enter(down: boolean, ...codes: string[]): void {
      for (const code of codes.length > 0 ? codes : ["Enter"])
        target.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
    },
    /** What `jump` and `ok` read in each of the next frames. */
    async frames(count: number): Promise<string[]> {
      const seen: string[] = [];
      for (let i = 0; i < count; i += 1) {
        await engine.advance(1 / 60);
        seen.push([jump, ok].map((action) => readButton(input.player(0), action)).join(" "));
      }
      return seen;
    },
  };
}

let seq = 0;
const name = (): string => `Cps${(seq += 1)}`;
const menuScene = (): SceneFactory =>
  defineScene(name(), () => usePlayer(0).activateContext("menu"));

describe("#98 a suspended context takes nothing", () => {
  it("covered by a modal, it gives the key back, then takes it again", async () => {
    const menu = menuScene();
    const modal = defineScene(name(), () => {}, { overlay: "modal" });
    const w = await world([menu, modal]);
    await w.scenes.push(modal.sceneName);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["PJ- ---"]);
    w.enter(false);
    await w.frames(1);
    await w.scenes.back();
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
  });

  it.each([undefined, false])(
    "closed under the modal, it cuts no held key (%s)",
    async (option) => {
      const menu = menuScene();
      const modal = defineScene(name(), () => {}, { overlay: "modal" });
      const w = await world([menu, modal], option);
      await w.scenes.push(modal.sceneName);
      w.enter(true);
      expect(await w.frames(1)).toEqual(["PJ- ---"]);
      w.input.player(0).deactivateContext("menu");
      expect(await w.frames(2)).toEqual(["P-- ---", "P-- ---"]);
    },
  );
});

describe("#98 the key that a context gives back while it is down", () => {
  it.each([
    [undefined, ["--- ---", "--- ---"]],
    [false, ["PJ- ---", "P-- ---"]],
  ] as const)("its scene ends: it follows the option (%s)", async (option, seen) => {
    const menu = menuScene();
    const level = defineScene(name(), () => {});
    const w = await world([menu, level], option);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    await w.scenes.replace(level.sceneName);
    expect((await w.frames(2)).map((read) => read.slice(0, 3) + " ---")).toEqual(seen);
  });

  it.each([
    [undefined, ["---", "---"]],
    [false, ["PJ-", "P--"]],
  ] as const)("a modal covers its scene: it follows the option (%s)", async (option, seen) => {
    const menu = menuScene();
    const modal = defineScene(name(), () => {}, { overlay: "modal" });
    const w = await world([menu, modal], option);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    await w.scenes.push(modal.sceneName);
    expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(seen);
  });

  it.each(["factory", "onEnter"])("with false, its kept scene falls asleep (%s)", async (where) => {
    const open = (): void => usePlayer(0).activateContext("menu");
    const setup = (): void => (where === "factory" ? open() : onEnter(open));
    const menu = defineScene(name(), setup, { keepAlive: true });
    const level = defineScene(name(), () => {});
    const w = await world([menu, level], false);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    await w.scenes.push(level.sceneName);
    expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(["PJ-", "P--"]);
  });

  it("its scene ends, and a shortcut can take another key: with false, it is a press", async () => {
    const pair = Composite({ negative: Keys.Enter, positive: Keys.D });
    const shortcut = bind(ok, Keys.D, { interactions: [AllOf(Keys.ControlLeft)] });
    const menu = menuScene();
    const level = defineScene(name(), () => {});
    const w = await world([menu, level], false, [], {
      ...levels,
      game: defineInputContext("game", { priority: 0, bindings: [bind(jump, pair)] }),
      hud: defineInputContext("hud", { priority: 5, bindings: [shortcut] }),
    });
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    await w.scenes.replace(level.sceneName);
    expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(["PJ-", "P--"]);
  });

  it.each([
    [undefined, ["---", "---"]],
    [false, ["PJ-", "P--"]],
  ] as const)(
    "the scene of Ctrl, that a shortcut names, ends: as the option (%s)",
    async (option, seen) => {
      const mods = [bind(ok, Keys.D)];
      const shortcut = bind(save, Keys.Enter, { interactions: [ChordedWith(ok, "isPressed")] });
      const menu = menuScene();
      const level = defineScene(name(), () => {});
      const w = await world([menu, level], option, [], {
        ...levels,
        hud: defineInputContext("hud", { priority: 5, bindings: [shortcut] }),
        menu: defineInputContext("menu", { priority: 10, bindings: mods }),
      });
      w.enter(true, "KeyD", "Enter");
      expect(await w.frames(1)).toEqual(["--- PJ-"]);
      await w.scenes.replace(level.sceneName);
      expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(seen);
    },
  );

  it.each([undefined, false])("closed by hand: it asks for the release (%s)", async (option) => {
    const w = await world([menuScene()], option);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    w.input.player(0).deactivateContext("menu");
    expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(["---", "---"]);
    w.enter(false);
    await w.frames(1);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["PJ- ---"]);
  });

  it("its actor ends in the middle of a scene: it asks for the release, with false too", async () => {
    let menu: { despawnAll(): void } | undefined;
    const Menu = defineActor(definePrefab([]), () => usePlayer(0).activateContext("menu"));
    const level = defineScene(name(), () => {
      const handle = useActor(Menu);
      menu = handle;
      onEnter(() => void handle.spawn());
    });
    const w = await world([level], false, [Menu._plugin]);
    w.enter(true);
    expect(await w.frames(1)).toEqual(["--- PJ-"]);
    menu?.despawnAll();
    expect((await w.frames(2)).map((read) => read.slice(0, 3))).toEqual(["---", "---"]);
  });
});

describe("#98 a recording made under a menu", () => {
  it("plays the same, with no menu", async () => {
    const w = await world([defineScene(name(), () => {})]);
    const { recorder, playback } = w.input;
    const player = w.input.player(0);
    player.activateContext("menu");
    recorder.start();
    const live: string[] = [];
    for (const down of [true, true, false, false]) {
      w.enter(down);
      live.push(...(await w.frames(1)));
    }
    recorder.stop();
    expect(live).toEqual(["--- PJ-", "--- P--", "--- --R", "--- ---"]);
    player.deactivateContext("menu");
    playback.load(recorder.export());
    playback.play();
    const played = (await w.frames(8)).filter((read) => read !== "--- ---");
    expect(played).toEqual(live.slice(0, 3));
  });
});

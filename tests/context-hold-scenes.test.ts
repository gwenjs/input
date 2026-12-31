/**
 * Ticket #98, rule 3, in a game with scenes: a context that is opened or closed by hand always asks
 * for the release, and `lockHeldOnSceneChange: false` is followed when a scene opens it. Real
 * engine, real scene runtime, real input plugin and DOM key events.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, onEnter, useScenes, useSystem, type SceneFactory } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import {
  bind,
  defineAction,
  defineInputContext,
  GamepadStick,
  Hold,
  InputPlugin,
  Keys,
  Release,
  Toggle,
  usePlayer,
} from "../src/index.js";
import type { ActionRef, InputPluginConfig } from "../src/index.js";

const jump = defineAction("ChsJump", { type: "button" });
const ok = defineAction("ChsOk", { type: "button" });
const game = defineInputContext("game", { priority: 0, bindings: [bind(jump, Keys.Enter)] });
const menu = defineInputContext("menu", { priority: 10, bindings: [bind(ok, Keys.Enter)] });

const axes = [0, 0, 0, 0];
const stick = {
  game: defineInputContext("game", { priority: 0, bindings: [bind(jump, GamepadStick.Left)] }),
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  axes.fill(0);
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

type Lock = InputPluginConfig["lockHeldOnSceneChange"];

/** An engine on `scenes`, the first one entered, with no context active. */
async function world(
  scenes: readonly SceneFactory[],
  lockHeldOnSceneChange: Lock,
  contexts: InputPluginConfig["contexts"] = { game, menu },
) {
  Object.defineProperty(navigator, "getGamepads", {
    value: () => [{ index: 0, connected: true, axes, buttons: [] }],
    configurable: true,
  });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts,
      defaultActiveContexts: [],
      eventTarget: target,
      lockHeldOnSceneChange,
    }),
  );
  await engine.startExternal();
  const first = scenes[0]?.sceneName;
  await startScenes(engine, (registry) => scenes.forEach((s) => registry.register(s)), first);
  const player = engine.inject("input").player(0);
  return {
    engine,
    player,
    scenes: engine.run(() => useScenes()),
    key: (type: "keydown" | "keyup") =>
      target.dispatchEvent(new KeyboardEvent(type, { code: "Enter" })),
    /** One `<P|-><J|-><R|->` (pressed, just triggered, just released) for each frame. */
    async frames(ref: ActionRef<"button">, count: number): Promise<string[]> {
      const seen: string[] = [];
      for (let i = 0; i < count; i += 1) {
        await engine.advance(1 / 60);
        const { isPressed, isJustTriggered, isJustReleased } = player.action(ref);
        seen.push(
          `${isPressed ? "P" : "-"}${isJustTriggered ? "J" : "-"}${isJustReleased ? "R" : "-"}`,
        );
      }
      return seen;
    },
  };
}

let seq = 0;
const scene = (setup: () => void = () => {}): SceneFactory =>
  defineScene(`Chs${(seq += 1)}`, setup);

/** A level with a system that opens `context` in the next frame after `open()`. */
function opensByHand(context: string) {
  let asked = false;
  const System = defineSystem(() => {
    const player = usePlayer(0);
    onUpdate(() => {
      if (asked) player.activateContext(context);
      asked = false;
    });
  });
  return { level: scene(() => useSystem(System())), open: () => void (asked = true) };
}

describe("#98 lockHeldOnSceneChange: false and a context that opens", () => {
  it("opened by the scene that starts, it reads what is held", async () => {
    const factory = scene(() => usePlayer(0).activateContext("game"));
    const enter = scene(() => onEnter(() => usePlayer(0).activateContext("menu")));
    const w = await world([scene(), factory, enter], false);
    w.key("keydown");
    await w.frames(jump, 2);
    await w.scenes.replace(factory.sceneName);
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
    await w.scenes.replace(enter.sceneName);
    expect(await w.frames(ok, 2)).toEqual(["PJ-", "P--"]);
  });

  it.each([false, true] as const)(
    "opened by hand in a system of the scene, it asks for the release (option %s)",
    async (option) => {
      const hand = opensByHand("menu");
      const w = await world([hand.level], option);
      w.key("keydown");
      await w.frames(ok, 2);
      hand.open();
      expect(await w.frames(ok, 3)).toEqual(["---", "---", "---"]);
      w.key("keyup");
      await w.frames(ok, 1);
      w.key("keydown");
      expect(await w.frames(ok, 1)).toEqual(["PJ-"]);
    },
  );

  it("opened by hand outside any scene, it asks for the release", async () => {
    const w = await world([scene()], false);
    w.key("keydown");
    await w.frames(jump, 2);
    w.player.activateContext("game");
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
  });

  it.each([
    ["Press", [], ["P--", "P--"]],
    ["Hold", [Hold({ holdTime: 0.001 })], ["P--", "P--"]],
    ["Release", [Release()], ["---", "---"]],
    ["Toggle", [Toggle()], ["P--", "P--"]],
  ])("%s goes on from a level to the next one: one press counts once", async (_, how, seen) => {
    const held = bind(jump, Keys.Enter, { interactions: how });
    const contexts = { game: defineInputContext("game", { priority: 0, bindings: [held] }) };
    const level = () => scene(() => onEnter(() => usePlayer(0).activateContext("game")));
    const [one, two] = [level(), level()];
    const w = await world([one, two], false, contexts);
    w.key("keydown");
    await w.frames(jump, 2);
    await w.scenes.replace(two.sceneName);
    expect(await w.frames(jump, 2)).toEqual(seen);
    await w.scenes.replace(two.sceneName);
    expect(await w.frames(jump, 2)).toEqual(seen);
  });

  it("a stick released while its context is closed is a press for the scene that opens it", async () => {
    const level = scene(() => usePlayer(0).activateContext("game"));
    const w = await world([scene(), level], false, stick);
    axes[0] = 1;
    await w.frames(jump, 1);
    w.player.activateContext("game");
    expect(await w.frames(jump, 1)).toEqual(["---"]);
    w.player.deactivateContext("game");
    axes[0] = 0;
    await w.frames(jump, 1);
    axes[0] = 1;
    await w.scenes.replace(level.sceneName);
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
  });

  it("a stick released under a modal is a press when the modal closes", async () => {
    const hand = opensByHand("game");
    const pause = defineScene(`Chs${(seq += 1)}`, () => {}, { overlay: "modal" });
    const w = await world([hand.level, pause], false, stick);
    axes[0] = 1;
    await w.frames(jump, 1);
    hand.open();
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
    await w.scenes.push(pause.sceneName);
    axes[0] = 0;
    await w.frames(jump, 1);
    axes[0] = 1;
    await w.scenes.back();
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
  });

  it("a key that no frame saw is a press for the scene that opens its context", async () => {
    const level = scene(() => usePlayer(0).activateContext("game"));
    const w = await world([scene(), level], false);
    await w.frames(jump, 1);
    w.key("keydown");
    await w.scenes.replace(level.sceneName);
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
  });

  it("a kept scene that wakes opens its context as a scene, then by hand", async () => {
    let byHand = false;
    const Reopen = defineSystem(() => {
      const player = usePlayer(0);
      onUpdate(() => {
        if (byHand) {
          player.deactivateContext("game");
          player.activateContext("game");
        }
        byHand = false;
      });
    });
    const setup = (): void => {
      useSystem(Reopen());
      onEnter(() => usePlayer(0).activateContext("game"));
    };
    const level = defineScene(`Chs${(seq += 1)}`, setup, { keepAlive: true });
    const shop = scene();
    const w = await world([level, shop], false);
    await w.scenes.push(shop.sceneName);
    w.key("keydown");
    await w.frames(jump, 2);
    await w.scenes.back();
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
    byHand = true;
    // The system runs after the input of its frame.
    expect(await w.frames(jump, 3)).toEqual(["P--", "---", "---"]);
  });

  it("a scene that starts again opens its context as a scene", async () => {
    const level = scene(() => usePlayer(0).activateContext("game"));
    const title = scene();
    const w = await world([level, title], false);
    await w.scenes.replace(title.sceneName);
    w.key("keydown");
    await w.frames(jump, 2);
    await w.scenes.replace(level.sceneName);
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
  });
});

describe("#98 a context of a scene", () => {
  it("with the default, a context opened by a factory reads rest while the scene still loads", async () => {
    let loaded = (): void => {};
    const gate = new Promise<void>((resolve) => (loaded = resolve));
    const level = scene(() => {
      usePlayer(0).activateContext("game");
      onEnter(() => gate);
    });
    const w = await world([scene(), level], undefined);
    w.key("keydown");
    await w.frames(jump, 2);
    const change = w.scenes.replace(level.sceneName);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(w.player.activeContexts).toEqual(["game"]);
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
    loaded();
    await change;
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
  });

  it.each([false, true] as const)(
    "closed by the end of its scene, its action has no later edge (option %s)",
    async (option) => {
      const level = scene(() => usePlayer(0).activateContext("game"));
      const title = scene();
      const w = await world([level, title], option);
      w.key("keydown");
      expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
      await w.scenes.replace(title.sceneName);
      w.key("keyup");
      expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
      await w.scenes.replace(level.sceneName);
      expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
    },
  );

  it("suspended under a modal, then opened by hand: what is held is no press", async () => {
    const level = scene(() => usePlayer(0).activateContext("game"));
    const pause = defineScene(`Chs${(seq += 1)}`, () => {}, { overlay: "modal" });
    const w = await world([level, pause], undefined);
    await w.scenes.push(pause.sceneName);
    w.key("keydown");
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
    w.player.activateContext("game");
    expect(await w.frames(jump, 2)).toEqual(["---", "---"]);
    w.key("keyup");
    await w.frames(jump, 1);
    w.key("keydown");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });
});

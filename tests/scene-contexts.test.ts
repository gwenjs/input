/**
 * Input contexts owned by a scene, ticket #27. Real engine (real WASM), the real scene runtime
 * (`startScenes`, `defineScene`, `useScenes`), the real input plugin and real DOM key events.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineComponent, Types } from "#gwen/core";
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineSystem } from "#gwen/system";
import { defineScene, onEnter, useScenes, useSystem, type SceneFactory } from "#gwen/scene";
import type { SceneOptions } from "#gwen/scene";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
  usePlayer,
} from "../src/index.js";
import type { InputService } from "../src/index.js";

type Engine = RealEngineHandle["engine"];

const FRAME = 1 / 60;
const Jump = defineAction("Jump", { type: "button" });
const Ok = defineAction("Ok", { type: "button" });
const Fire = defineAction("Fire", { type: "button" });
const space = bind(Jump, Keys.Space);
const gameplay = defineInputContext("gameplay", { priority: 0, bindings: [space] });
const menu = defineInputContext("menu", { priority: 10, bindings: [bind(Ok, Keys.Enter)] });
const extra = defineInputContext("extra", { priority: 5, bindings: [bind(Fire, Keys.F)] });

/** A pause that jumps too: on a key of its own, and with the binding object of the game. */
const pause = defineInputContext("pause", {
  priority: 10,
  bindings: [bind(Jump, Keys.Enter), space],
});

const Tag = defineComponent({ name: "SceneContextsTag", schema: { value: Types.f32 } });
const Prefab = definePrefab([{ def: Tag, defaults: { value: 0 } }]);

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  if (first !== undefined) throw first;
});

interface World {
  readonly engine: Engine;
  readonly target: EventTarget;
  readonly input: InputService;
  readonly scenes: ReturnType<typeof useScenes>;
}

type Where = "factory" | "onEnter" | "actor" | "system";
let seq = 0;
/** Actor plugins of the scenes defined since the last `world()`: `world()` installs them. */
const actors: Parameters<Engine["use"]>[0][] = [];

/** A scene with a fresh name that activates `name` from `where`. */
function owning(name: string, where: Where = "factory", options?: SceneOptions): SceneFactory {
  const activate = (): void => usePlayer(0).activateContext(name);
  seq += 1;
  const Thing = defineActor(Prefab, activate);
  const Probe = defineSystem(`SceneContextsProbe${seq}`, activate);
  const factory = (): void => {
    if (where === "factory") activate();
    else if (where === "onEnter") onEnter(activate);
    else if (where === "system") useSystem(Probe());
    else {
      const thing = useActor(Thing);
      onEnter(() => void thing.spawn());
    }
  };
  actors.push(Thing._plugin);
  return defineScene(`C${seq}`, factory, options);
}
const plain = (options?: SceneOptions): SceneFactory =>
  defineScene(`P${(seq += 1)}`, () => {}, options);

/** One engine with the input plugin and no default context; `scenes` registered, the first entered. */
async function world(scenes: readonly SceneFactory[]): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  for (const plugin of actors.splice(0)) await engine.use(plugin);
  await engine.use(
    InputPlugin({
      contexts: { gameplay, menu, extra, pause },
      defaultActiveContexts: [],
      eventTarget: target,
    }),
  );
  await engine.startExternal();
  const first = scenes[0]?.sceneName;
  await startScenes(engine, (registry) => scenes.forEach((s) => registry.register(s)), first);
  return { engine, target, input: engine.inject("input"), scenes: engine.run(() => useScenes()) };
}

function key(w: World, type: "keydown" | "keyup", code: string): void {
  w.target.dispatchEvent(new KeyboardEvent(type, { code }));
}

/** Runs `n` frames and counts the frames each action reads pressed. */
async function presses(w: World, n: number): Promise<{ jump: number; ok: number; fire: number }> {
  const count = { jump: 0, ok: 0, fire: 0 };
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(FRAME);
    const player = w.input.player(0);
    if (player.action(Jump).isPressed) count.jump += 1;
    if (player.action(Ok).isPressed) count.ok += 1;
    if (player.action(Fire).isPressed) count.fire += 1;
  }
  return count;
}

/** Runs `n` frames; one `<P|-><J|-><R|->` of Jump (pressed, just triggered, just released) each. */
async function frames(w: World, n: number): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < n; i += 1) {
    await w.engine.advance(FRAME);
    const jump = w.input.player(0).action(Jump);
    seen.push(
      `${jump.isPressed ? "P" : "-"}${jump.isJustTriggered ? "J" : "-"}${jump.isJustReleased ? "R" : "-"}`,
    );
  }
  return seen;
}

const active = (w: World): readonly string[] => w.input.player(0).activeContexts;

describe("a context activated in a scene belongs to the scene", () => {
  it.each<Where>(["factory", "onEnter", "actor", "system"])(
    "AC1 Menu activates menu from its %s, replace by Level: active is ['gameplay']",
    async (where) => {
      const Level = owning("gameplay", where);
      const w = await world([owning("menu", where), Level]);
      const inMenu = [...active(w)];
      await w.scenes.replace(Level.sceneName);
      expect({ inMenu, inLevel: active(w) }).toEqual({ inMenu: ["menu"], inLevel: ["gameplay"] });
    },
  );

  it("AC5 a context activated by a scene factory and its actor stays active until both end", async () => {
    let thing: { despawnAll(): void } | undefined;
    const Thing = defineActor(Prefab, () => usePlayer(0).activateContext("gameplay"));
    actors.push(Thing._plugin);
    const Level = defineScene(`L${(seq += 1)}`, () => {
      usePlayer(0).activateContext("gameplay");
      const handle = useActor(Thing);
      thing = handle;
      onEnter(() => void handle.spawn());
    });
    const Other = plain();
    const w = await world([Level, Other]);
    thing?.despawnAll();
    const oneLeft = [...active(w)];
    await w.scenes.replace(Other.sceneName);
    const noneLeft = [...active(w)];
    await w.scenes.replace(Level.sceneName);
    const reentered = [...active(w)];
    await w.scenes.replace(Other.sceneName);
    expect({ oneLeft, noneLeft, reentered, left: active(w) }).toEqual({
      oneLeft: ["gameplay"],
      noneLeft: [],
      reentered: ["gameplay"],
      left: [],
    });
  });

  it("AC5 a context activated by a level and its modal overlay stays active when the overlay closes", async () => {
    const Pause = owning("gameplay", "factory", { overlay: "modal" });
    const Other = plain();
    const w = await world([owning("gameplay"), Pause, Other]);
    await w.scenes.push(Pause.sceneName);
    await w.scenes.back();
    const afterBack = [...active(w)];
    await w.scenes.replace(Other.sceneName);
    expect({ afterBack, left: active(w) }).toEqual({ afterBack: ["gameplay"], left: [] });
  });

  it("AC6 activateContext outside any scene stays active across scene changes until deactivateContext", async () => {
    const Pause = plain({ overlay: "modal" });
    const Other = plain();
    // The level owns `gameplay` too: the outside activation outlives it and is never suspended.
    const w = await world([owning("gameplay"), Pause, Other]);
    w.engine.run(() => w.input.player(0).activateContext("gameplay"));
    await w.scenes.push(Pause.sceneName);
    key(w, "keydown", "Space");
    const underModal = await presses(w, 3);
    await w.scenes.back();
    await w.scenes.replace(Other.sceneName);
    const afterReplace = [...active(w)];
    w.input.player(0).deactivateContext("gameplay");
    expect({ underModal: underModal.jump, afterReplace, after: active(w) }).toEqual({
      underModal: 3,
      afterReplace: ["gameplay"],
      after: [],
    });
  });

  it("AC6 deactivateContext after an owned activation forgets the owner: a later owner alone keeps it", async () => {
    const Pause = owning("menu", "factory", { overlay: "modal" });
    const w = await world([owning("menu"), Pause]);
    w.input.player(0).deactivateContext("menu");
    const deactivated = [...active(w)];
    await w.scenes.push(Pause.sceneName);
    const underPause = [...active(w)];
    await w.scenes.back();
    expect({ deactivated, underPause, afterBack: active(w) }).toEqual({
      deactivated: [],
      underPause: ["menu"],
      afterBack: [],
    });
  });

  it("Unhappy: a factory that throws after activateContext rolls back: the context is not active", async () => {
    const Bad = defineScene(`B${(seq += 1)}`, () => {
      usePlayer(0).activateContext("extra");
      throw new Error("factory failed");
    });
    const w = await world([plain(), Bad]);
    const failed = await w.scenes.replace(Bad.sceneName).then(
      () => "resolved",
      () => "rejected",
    );
    expect({ failed, active: active(w) }).toEqual({ failed: "rejected", active: [] });
  });
});

describe("a context whose every owner is covered or asleep is suspended", () => {
  it("AC2 Happy: under a modal Pause, the level reads 0 Jump presses in 60 frames, the menu reads its own", async () => {
    const Pause = owning("menu", "factory", { overlay: "modal" });
    const w = await world([owning("gameplay"), Pause]);
    await w.scenes.push(Pause.sceneName);
    key(w, "keydown", "Space");
    key(w, "keydown", "Enter");
    const count = await presses(w, 60);
    expect({ jump: count.jump, ok: count.ok, active: active(w) }).toEqual({
      jump: 0,
      ok: 60,
      active: ["menu", "gameplay"],
    });
  });

  it("AC2 modal over modal: each level answers again in close order", async () => {
    const Pause = owning("menu", "factory", { overlay: "modal" });
    const Confirm = owning("extra", "factory", { overlay: "modal" });
    const w = await world([owning("gameplay"), Pause, Confirm]);
    await w.scenes.push(Pause.sceneName);
    await w.scenes.push(Confirm.sceneName);
    key(w, "keydown", "Space");
    key(w, "keydown", "Enter");
    key(w, "keydown", "KeyF");
    const top = await presses(w, 2);
    for (const code of ["Space", "Enter", "KeyF"]) key(w, "keyup", code);
    await presses(w, 1);
    await w.scenes.back();
    key(w, "keydown", "Space");
    key(w, "keydown", "Enter");
    const pause = await presses(w, 2);
    for (const code of ["Space", "Enter"]) key(w, "keyup", code);
    await presses(w, 1);
    await w.scenes.back();
    key(w, "keydown", "Space");
    const level = await presses(w, 2);
    expect({ top, pause, level }).toEqual({
      top: { jump: 0, ok: 0, fire: 2 },
      pause: { jump: 0, ok: 2, fire: 0 },
      level: { jump: 2, ok: 0, fire: 0 },
    });
  });

  it("AC3 under a passthrough overlay the level's context still answers", async () => {
    const Hud = plain({ overlay: "passthrough" });
    const w = await world([owning("gameplay"), Hud]);
    await w.scenes.push(Hud.sceneName);
    key(w, "keydown", "Space");
    expect((await presses(w, 60)).jump).toBe(60);
  });

  it("AC4 the context of a sleeping keepAlive scene reads idle in the pushed scene, and answers after back(), twice", async () => {
    const Kept = owning("gameplay", "factory", { keepAlive: true });
    const B = plain();
    const w = await world([Kept, B]);
    const rounds: string[][] = [];
    for (let round = 0; round < 2; round += 1) {
      await w.scenes.push(B.sceneName);
      key(w, "keydown", "Space");
      const asleep = await frames(w, 3);
      key(w, "keyup", "Space");
      await frames(w, 1);
      await w.scenes.back();
      key(w, "keydown", "Space");
      const awake = await frames(w, 2);
      key(w, "keyup", "Space");
      await frames(w, 1);
      rounds.push([...asleep, ...awake]);
    }
    const once = ["---", "---", "---", "PJ-", "P--"];
    expect({ rounds, active: active(w) }).toEqual({ rounds: [once, once], active: ["gameplay"] });
  });

  it("AC4 two engines: a modal in engine A does not suspend the same context in engine B", async () => {
    const PauseA = plain({ overlay: "modal" });
    const a = await world([owning("gameplay"), PauseA]);
    const b = await world([owning("gameplay"), plain({ overlay: "modal" })]);
    await a.scenes.push(PauseA.sceneName);
    key(a, "keydown", "Space");
    key(b, "keydown", "Space");
    expect({ a: (await presses(a, 2)).jump, b: (await presses(b, 2)).jump }).toEqual({
      a: 0,
      b: 2,
    });
  });
});

it("#99 keys chosen in a modal over the game: each one stays on the binding of its context", async () => {
  const level = owning("gameplay");
  const over = owning("pause", "factory", { overlay: "modal" });
  const w = await world([level, over]);
  /** The keys that press `Jump`. */
  const jumps = async (): Promise<string[]> => {
    const seen: string[] = [];
    for (const code of [Keys.Space, Keys.Enter, Keys.J, Keys.K]) {
      key(w, "keydown", code);
      if ((await presses(w, 1)).jump > 0) seen.push(code);
      key(w, "keyup", code);
      await presses(w, 1);
    }
    return seen;
  };
  await w.scenes.push(over.sceneName);
  w.input.player(0).rebind(Jump, 0, Keys.J);
  w.input.player(0).rebind(Jump, 1, Keys.K);
  const open = await jumps();
  await w.scenes.back();
  const closed = await jumps();
  await w.scenes.push(over.sceneName);
  expect({ open, closed, again: await jumps() }).toEqual({
    open: [Keys.Space, Keys.K],
    closed: [Keys.J],
    again: [Keys.Space, Keys.K],
  });
});

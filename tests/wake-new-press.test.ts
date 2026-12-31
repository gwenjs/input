/**
 * Ticket #128: a button that is let go while its scene sleeps, or under a modal, is up when the
 * scene comes back. Real engine, real scene runtime, real input plugin and DOM events.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import {
  AllOf,
  bind,
  ChordedWith,
  defineAction,
  defineInputContext,
  DoubleTap,
  InputPlugin,
  Keys,
  Release,
  Tap,
  Toggle,
  usePlayer,
} from "../src/index.js";
import type { BindingEntry, InputPluginConfig, InteractionDescriptor } from "../src/index.js";
import type { PlayerInput } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";

const ok = defineAction("Ok", { type: "button" });
const mod = defineAction("Mod", { type: "button" });
type Lock = InputPluginConfig["lockHeldOnSceneChange"];

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
});

let seq = 0;
/** What pushes the menu away: another scene (it sleeps), or a modal over it. */
type How = "asleep" | "covered";

interface Menu {
  /** The contexts that the menu opens, with their bindings. `Ok` on Enter alone with none. */
  contexts?: Record<string, BindingEntry[]>;
  /** The menu opens them in `onEnter()`: they close when it falls asleep. */
  onEnter?: boolean;
  /** What the settings of the game do at `!`. */
  settings?: (player: PlayerInput) => void;
}

/**
 * Plays `script` on a kept menu scene, and gives what `Ok` reads in each frame, one string before
 * the first scene change and one after each: `d` Enter goes down, `u` it goes up, `c` and `v` the same for Ctrl, `.` a frame,
 * `>` the menu is left, `<` the game comes back to it.
 */
async function playMenu(
  how: How,
  lockHeldOnSceneChange: Lock,
  script: string,
  { contexts = { menu: [bind(ok, Keys.Enter)] }, onEnter: enters, settings }: Menu,
): Promise<string[]> {
  const name = `Wnp${(seq += 1)}`;
  const names = Object.keys(contexts);
  const open = (): void => names.forEach((context) => usePlayer(0).activateContext(context));
  const menu = defineScene(name, () => (enters ? onEnter(open) : open()), { keepAlive: true });
  const next = defineScene(`${name}Next`, () => {}, how === "covered" ? { overlay: "modal" } : {});
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: Object.fromEntries(
        names.map((context) => [
          context,
          defineInputContext(context, { priority: 0, bindings: contexts[context] ?? [] }),
        ]),
      ),
      defaultActiveContexts: [],
      eventTarget,
      lockHeldOnSceneChange,
    }),
  );
  await engine.startExternal();
  await startScenes(engine, (r) => [menu, next].forEach((s) => r.register(s)), menu.sceneName);
  const player = engine.inject("input").player(0);
  const scenes = engine.run(() => useScenes());
  const send = (type: string, code: string) => () =>
    void eventTarget.dispatchEvent(new KeyboardEvent(type, { code }));
  const seen: string[][] = [[]];
  const steps: Record<string, () => unknown> = {
    d: send("keydown", Keys.Enter),
    u: send("keyup", Keys.Enter),
    c: send("keydown", Keys.ControlLeft),
    v: send("keyup", Keys.ControlLeft),
    "!": () => settings?.(player),
    ">": async () => {
      await scenes.push(next.sceneName);
      seen.push([]);
    },
    "<": async () => {
      await scenes.back();
      seen.push([]);
    },
    ".": async () => {
      await engine.advance(1 / 60);
      seen.at(-1)?.push(readButton(player, ok));
    },
  };
  for (const step of script) await steps[step]?.();
  return seen.map((frames) => frames.join(" "));
}
/** The same with one binding, `Ok` on Enter. */
const play = (how: How, lock: Lock, script: string, ...interactions: InteractionDescriptor[]) =>
  playMenu(how, lock, script, { contexts: { menu: [bind(ok, Keys.Enter, { interactions })] } });
/** What `Ok` reads once `menu` is back, with `lockHeldOnSceneChange: false`. */
const back = (how: How, script: string, menu: Menu): Promise<string | undefined> =>
  playMenu(how, false, script, menu).then((seen) => seen.at(-1));
/** What `Ok` reads once the menu is back. */
const after = async (...args: Parameters<typeof play>): Promise<string | undefined> =>
  (await play(...args)).at(-1);

describe.each(["asleep", "covered"] as const)("#128 a kept scene that was %s", (how) => {
  it("reads a new press after it, and a key held all the time goes on", async () => {
    const pressed = await play(how, false, "d..>.u.<d..u.");
    const held = await play(how, false, "d..>..<..u.");
    expect([pressed, held]).toEqual([
      ["PJ- P--", "--- ---", "PJ- P-- --R"],
      ["PJ- P--", "--- ---", "P-- P-- --R"],
    ]);
  });

  it("reads rest, with no release, when the key was let go in between", async () => {
    expect(await after(how, false, "d..>.u.<..d.")).toBe("--- --- PJ-");
  });

  it("reads a press of its first frame when the key was let go just before it was left", async () => {
    expect(await after(how, false, "d..u>..<d..")).toBe("PJ- P--");
  });

  it("starts no Tap and no Release by itself", async () => {
    const tap = await after(how, false, "d.>.u.<..", Tap());
    expect([tap, await after(how, false, "d.>.u.<..", Release())]).toEqual(["--- ---", "--- ---"]);
  });

  it("keeps a Toggle that is on, and a press of its first frame turns it off", async () => {
    expect(await after(how, false, "d.>.u.<d..", Toggle())).toBe("--R ---");
  });

  it("counts for a DoubleTap the tap made before, and not the press let go in between", async () => {
    const before = await after(how, false, "d.u.>.<d.u.", DoubleTap());
    const between = await after(how, false, "d.>.u.<.d.u.", DoubleTap());
    expect([before, between].map((read) => read?.includes("J"))).toEqual([true, false]);
  });

  it.each([false, true])(
    "sees a key let go in the frame of back(), with no release (in onEnter: %s)",
    async (enters) => {
      const read = [[], [Tap()], [Release()]].map((interactions) =>
        back(how, "d.>.u<..d..", {
          contexts: { menu: [bind(ok, Keys.Enter, { interactions })] },
          onEnter: enters,
        }),
      );
      expect(await Promise.all(read)).toEqual([
        "--- --- PJ- P--",
        "--- --- --- ---",
        "--- --- --R ---",
      ]);
    },
  );

  it.each([
    ["importBindings()", (player: PlayerInput) => player.importBindings(player.exportBindings())],
    ["resetBindings()", (player: PlayerInput) => player.resetBindings()],
  ])("sees it after %s in between", async (_, change) => {
    let first = true;
    const settings = (player: PlayerInput): void => {
      if (first) player.rebind(ok, 0, Keys.Enter);
      else change(player);
      first = false;
    };
    expect(await back(how, "!d..>.!.u.<d..", { settings })).toBe("PJ- P--");
  });

  it("sees it for one binding that two contexts of the scene have", async () => {
    const shared = [bind(ok, Keys.Enter)];
    expect(await back(how, "d..>.u.<d..", { contexts: { a: shared, b: shared } })).toBe("PJ- P--");
  });

  it.each([
    ["AllOf", AllOf(Keys.ControlLeft)],
    ["ChordedWith", ChordedWith(mod, "isPressed")],
  ])("sees the condition of %s let go in between", async (_, condition) => {
    const menu = (...more: InteractionDescriptor[]): Menu => ({
      contexts: {
        menu: [
          bind(mod, Keys.ControlLeft),
          bind(ok, Keys.Enter, { interactions: [condition, ...more] }),
        ],
      },
    });
    const script = "c.d..>.v.<..c..";
    expect([await back(how, script, menu()), await back(how, script, menu(Tap()))]).toEqual([
      "--- --- PJ- P--",
      "--- --- --- ---",
    ]);
  });

  it("reads the same new press with each value of lockHeldOnSceneChange", async () => {
    const values: Lock[] = [false, true, "actions", "all"];
    const read = await Promise.all(values.map((lock) => after(how, lock, "d..>.u.<.d..u.")));
    expect(read).toEqual(values.map(() => "--- PJ- P-- --R"));
  });
});

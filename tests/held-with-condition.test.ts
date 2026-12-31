/**
 * Ticket #137: a source that is held when its context opens, when the bindings change or at a scene
 * change waits until it is released once, also when its `AllOf` was not met. A key and a stick, on
 * the real engine, with DOM events and a connected gamepad.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import {
  AllOf,
  bind,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
  Toggle,
} from "../src/index.js";
import type { BindingEntry, InputPluginConfig, PlayerInput } from "../src/index.js";
import { closeLevels, openLevels, readButton } from "./fixtures/levels-world.js";
import { makePad } from "./fixtures/pad.js";

const jump = defineAction("HcJump", { type: "button" });
const run = defineAction("HcRun", { type: "button" });
const walk = defineAction("HcWalk", { type: "axis1d" });
type Lock = InputPluginConfig["lockHeldOnSceneChange"];

const onStick = bind(jump, GamepadStick.Left, { interactions: [AllOf(Keys.ShiftLeft)] });
const onStickX = bind(jump, GamepadStick.LeftX, { interactions: [AllOf(Keys.ShiftLeft)] });
const onKey = bind(jump, Keys.S, { interactions: [AllOf(Keys.ShiftLeft)] });

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  for (const handle of opened.splice(0)) await handle.dispose();
  await closeLevels();
});

/** Plays `script`: each step in turn, and what `Jump` reads after each `.`, a frame. */
async function play(
  script: string,
  steps: Record<string, () => unknown>,
  frame: () => Promise<string>,
): Promise<string> {
  const seen: string[] = [];
  for (const step of script)
    if (step === ".") seen.push(await frame());
    else await steps[step]?.();
  return seen.join(" ");
}

describe("#137 with no scene, a stick that is held with no Shift", () => {
  const changes: [
    string,
    string[],
    (player: PlayerInput) => void,
    (player: PlayerInput) => void,
  ][] = [
    ["its context opens", [], () => {}, (player) => player.activateContext("game")],
    [
      "resetBindings()",
      ["game"],
      (player) => player.rebind(jump, 0, Keys.K),
      (player) => player.resetBindings(),
    ],
    [
      "importBindings()",
      ["game"],
      (player) => player.rebind(jump, 0, Keys.K),
      (player) => player.importBindings({ version: 2, player: 0, overrides: [] }),
    ],
  ];

  it.each(changes)("waits for its release after %s", async (_, active, prepare, change) => {
    const read = [onStick, onStickX].map(async (binding) => {
      const w = await openLevels({ game: [0, [binding]] }, active);
      prepare(w.player);
      const steps = {
        p: () => void (w.pad.axes[0] = 1),
        o: () => void (w.pad.axes[0] = 0),
        s: () => w.down(Keys.ShiftLeft),
        "!": () => change(w.player),
      };
      return play(".p..!..s..o..p..", steps, () => w.frame(jump));
    });
    const waits = "--- --- --- --- --- --- --- --- --- PJ- P--";
    expect([await read[0], await read[1]]).toEqual([waits, waits]);
  });
});

/**
 * The game with `binding`, in two scenes. `!` goes from the first one to the second one. With
 * `closed`, no context is open at the start, and the second scene opens it. `g` opens it by hand,
 * and `c` closes it.
 */
async function acrossScenes(
  binding: BindingEntry,
  lockHeldOnSceneChange: Lock,
  script: string,
  closed = false,
): Promise<string> {
  const pad = makePad();
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  const name = `Hc${opened.length}${String(lockHeldOnSceneChange)}`;
  const first = defineScene(`${name}A`, () => {});
  const second = defineScene(`${name}B`, () => {
    if (closed) player.activateContext("game");
  });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  const bindings = [binding, bind(run, Keys.ShiftLeft), bind(walk, GamepadStick.LeftX)];
  await engine.use(
    InputPlugin({
      contexts: { game: defineInputContext("game", { priority: 0, bindings }) },
      eventTarget,
      lockHeldOnSceneChange,
      ...(closed ? { defaultActiveContexts: [] } : {}),
    }),
  );
  await engine.startExternal();
  await startScenes(engine, (r) => [first, second].forEach((s) => r.register(s)), first.sceneName);
  const player = engine.inject("input").player(0);
  const scenes = engine.run(() => useScenes());
  const send = (type: string, code: string) =>
    void eventTarget.dispatchEvent(new KeyboardEvent(type, { code }));
  // The stick and the key S move together: the binding reads one of them.
  const steps = {
    p: () => ((pad.axes[0] = 1), send("keydown", Keys.S)),
    o: () => ((pad.axes[0] = 0), send("keyup", Keys.S)),
    s: () => send("keydown", Keys.ShiftLeft),
    r: () => send("keyup", Keys.ShiftLeft),
    g: () => player.activateContext("game"),
    c: () => player.deactivateContext("game"),
    "!": () => scenes.replace(second.sceneName),
  };
  return play(script, steps, async () => {
    await engine.advance(1 / 60);
    return readButton(player, jump) + (player.action(walk).value === 0 ? "" : "w");
  });
}

describe.each([
  ["key", onKey],
  ["stick", onStick],
])("#137 at a scene change, a %s that is held with no Shift", (_, binding) => {
  it("waits for its release, and Shift held through the change does not", async () => {
    const read = [
      await acrossScenes(binding, true, "p.!.s..o.p."),
      await acrossScenes(binding, true, "s.!.p."),
    ];
    // The axis on the same stick reads its value in each frame.
    expect(read).toEqual(["---w ---w ---w ---w --- PJ-w", "--- --- PJ-w"]);
  });

  it("waits too when only Shift is let go and pressed again", async () => {
    expect(await acrossScenes(binding, true, "sp.!.r.s.o.p.")).toBe("PJ-w ---w ---w ---w --- PJ-w");
  });

  it("leaves on what a `Toggle` turned on, and Shift does not turn it off", async () => {
    const toggle: BindingEntry = {
      ...binding,
      interactions: [AllOf(Keys.ShiftLeft), Toggle()],
    };
    // On with Shift, which is let go before the change. Then Shift, the source up, and down again.
    expect(await acrossScenes(toggle, true, "sp.r.!.s.o.p.")).toBe("PJ-w P--w P--w P--w P-- --Rw");
  });

  it("starts with Shift with `lockHeldOnSceneChange: false` only", async () => {
    const values: Lock[] = [false, true, "actions", "all"];
    const read: string[] = [];
    for (const lock of values)
      read.push((await acrossScenes(binding, lock, "p.!.s.")).replaceAll("w", ""));
    expect(read).toEqual(["--- --- PJ-", ...values.slice(1).map(() => "--- --- ---")]);
  });
});

it("#137 a key let go and pressed again between two frames was released, with no Shift", async () => {
  const w = await openLevels({ game: [0, [onKey]] }, []);
  const steps = {
    p: () => w.down(Keys.S),
    o: () => w.up(Keys.S),
    s: () => w.down(Keys.ShiftLeft),
    r: () => w.up(Keys.ShiftLeft),
    "!": () => w.player.activateContext("game"),
  };
  const script = "p.!.s.r.op.s.";
  const opens = await play(script, steps, () => w.frame(jump));
  const changes = await acrossScenes(onKey, true, script);
  const waits = "--- --- --- --- --- PJ-";
  expect([opens, changes.replaceAll("w", "")]).toEqual([waits, waits]);
});

it("#137 the same while a menu has Shift: a stick still waits, a key let go does not", async () => {
  const read: string[] = [];
  for (const [binding, again] of [
    [onStick, ""],
    [onKey, "op"],
  ] as const) {
    const menu = bind(run, Keys.ShiftLeft);
    const w = await openLevels({ game: [0, [binding]], menu: [10, [menu]] }, []);
    const steps = {
      p: () => ((w.pad.axes[0] = 1), w.down(Keys.S)),
      o: () => ((w.pad.axes[0] = 0), w.up(Keys.S)),
      s: () => w.down(Keys.ShiftLeft),
      "!": () => w.player.activateContext("game"),
      m: () => w.player.activateContext("menu"),
      n: () => w.player.deactivateContext("menu"),
    };
    read.push(await play(`p.!.m.${again}.n.s.`, steps, () => w.frame(jump)));
  }
  expect(read).toEqual(["--- --- --- --- --- ---", "--- --- --- --- --- PJ-"]);
});

it("#137 the same while its context is closed, with no `AllOf` and `false`", async () => {
  const read = [];
  // Let go and pressed again in one frame, over two frames, or held all the time.
  for (const again of ["op.", "o.p.", "."])
    read.push(await acrossScenes(bind(jump, Keys.S), false, `p.g.c.${again}!.`, true));
  const last = read.map((frames) => frames.replaceAll("w", "").split(" ").at(-1));
  expect(last).toEqual(["PJ-", "PJ-", "---"]);
});

/**
 * Ticket #138: two opposite keys are held, they give 0, and a menu takes one of them. The other one
 * is no press before it is released once. Real engine, real input plugin and DOM events.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
  MouseButton,
  Press,
  Release,
  Smooth,
  Tap,
  Toggle,
} from "../src/index.js";
import type { BindingEntry, InputPluginConfig, PlayerInput } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";
import { makePad } from "./fixtures/pad.js";

const jump = defineAction("OkJump", { type: "button" });
const walk = defineAction("OkWalk", { type: "axis1d" });
const ok = defineAction("OkOk", { type: "button" });
const mod = defineAction("OkMod", { type: "button" });
const sides = Composite({ negative: Keys.A, positive: Keys.D });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
const onA = bind(ok, Keys.A);
const onK = bind(ok, Keys.K);
const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  for (const handle of opened.splice(0)) await handle.dispose();
});

interface Game {
  /** Two menus of a higher priority have it: `m` opens the first one, `n` the second one. */
  menu?: BindingEntry;
  /** The contexts that are open at the start. */
  active?: readonly string[];
  /** For a game with scenes. */
  lock?: InputPluginConfig["lockHeldOnSceneChange"];
}

/** Goes down with its small letter, and up with its capital. */
const codes: Record<string, string> = {
  a: Keys.A,
  d: Keys.D,
  w: Keys.W,
  s: Keys.S,
  h: Keys.ShiftLeft,
  c: Keys.ControlLeft,
};

/**
 * Plays `script` with `Jump` on `entry`. A letter of `codes` is a key, `l` and `r` are two buttons of
 * the mouse, `x` and `y` two of the gamepad. `g`, `m` and `n` open a context, their capital closes
 * it. `p` pushes the stick. `1` goes to a scene that opens the menu, `2` to one that opens nothing.
 * `!` calls `act`. Gives what `Jump` reads in each frame, a `.`: pressed, just triggered, just
 * released, and `>` when `Walk` is 1.
 */
async function play(
  entry: BindingEntry,
  script: string,
  { menu = onA, active = ["game"], lock }: Game = {},
  act: (player: PlayerInput) => unknown = () => {},
): Promise<string> {
  const pad = makePad();
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  const scenes = lock !== undefined;
  const size = { variant: "light", maxEntities: 64 } as const;
  const handle = await createRealEngine(scenes ? { ...size, scenes } : size);
  opened.push(handle);
  const { engine } = handle;
  const eventTarget = new EventTarget();
  const bindings = [entry, bind(walk, sides)];
  const contexts = {
    game: defineInputContext("game", { priority: 0, bindings }),
    menu: defineInputContext("menu", {
      priority: 10,
      bindings: [menu, bind(mod, Keys.ShiftLeft)],
    }),
    menu2: defineInputContext("menu2", { priority: 10, bindings: [{ ...menu }] }),
  };
  await engine.use(
    InputPlugin({
      contexts,
      defaultActiveContexts: [...active],
      eventTarget,
      ...(scenes ? { lockHeldOnSceneChange: lock } : {}),
    }),
  );
  await engine.startExternal();
  const player = engine.inject("input").player(0);
  const names: Record<string, string> = { g: "game", m: "menu", n: "menu2" };
  const goTo: Record<string, () => Promise<unknown>> = {};
  if (scenes) {
    const name = `Ok${opened.length}`;
    const first = defineScene(`${name}First`, () => {});
    const opens = defineScene(`${name}Menu`, () => player.activateContext("menu"));
    const next = defineScene(`${name}Next`, () => {});
    await startScenes(
      engine,
      (r) => [first, opens, next].forEach((scene) => r.register(scene)),
      first.sceneName,
    );
    const stack = engine.run(() => useScenes());
    goTo["1"] = () => stack.replace(opens.sceneName);
    goTo["2"] = () => stack.replace(next.sceneName);
  }
  const seen: string[] = [];
  for (const step of script) {
    const small = step.toLowerCase();
    const down = step === small;
    if (small === "x" || small === "y")
      pad.buttons[small === "x" ? 14 : 15] = { pressed: down, touched: down, value: Number(down) };
    else if (step === ".") {
      await engine.advance(1 / 60);
      // The axis reads its value at once.
      seen.push(readButton(player, jump) + (player.action(walk).value === 1 ? ">" : ""));
    } else if (step === "p") pad.axes[0] = 1;
    else if (step === "!") act(player);
    else if (goTo[step]) await goTo[step]();
    else if (names[small])
      player[down ? "activateContext" : "deactivateContext"](names[small] ?? "");
    else if (small === "l" || small === "r") {
      const button = small === "l" ? 0 : 2;
      eventTarget.dispatchEvent(new MouseEvent(down ? "mousedown" : "mouseup", { button }));
    } else {
      const event = new KeyboardEvent(down ? "keydown" : "keyup", { code: codes[small] ?? "" });
      eventTarget.dispatchEvent(event);
    }
  }
  return seen.join(" ");
}

const file = {
  version: 2 as const,
  player: 0,
  overrides: [{ actionId: "OkOk", context: "menu", bindingIndex: 0, newBinding: Keys.A }],
};
const both = ["game", "menu"];
/** How the menu gets the key A: `!`, once before the keys go down, then with the keys held. */
const ways: [string, Game, (player: PlayerInput, held: boolean) => unknown][] = [
  ["the menu opens", {}, (p, held) => held && p.activateContext("menu")],
  ["rebind()", { menu: onK, active: both }, (p, held) => held && p.rebind(ok, 0, Keys.A)],
  [
    "resetBindings()",
    { menu: onA, active: both },
    (p, held) => (held ? p.resetBindings() : p.rebind(ok, 0, Keys.K)),
  ],
  ["importBindings()", { menu: onK, active: both }, (p, held) => held && p.importBindings(file)],
];

describe.each(ways)("#138 a menu takes A by %s", (_, game, take) => {
  /** `take` before the first frame, then again at the second `!`. */
  const run = (entry: BindingEntry, script: string): Promise<string> => {
    let held = false;
    return play(entry, `!${script}`, game, (player) => {
      take(player, held);
      held = true;
    });
  };

  it.each([
    ["A and D", sides],
    ["W, A, S and D", wasd],
  ])("with A and D held, D waits for its release, on a composite of %s", async (_name, source) => {
    // A is still down, and it is the key of the menu.
    const read = await run(bind(jump, source), "ad..!..D.d..");
    expect(read).toBe("--- --- ---> ---> --- PJ-> P-->");
  });

  it("with D held alone, the action goes on, and with A held too it waits", async () => {
    const read = [await run(bind(jump, sides), "d.!a.D.d."), await run(bind(jump, sides), "ad.!.")];
    expect(read).toEqual(["PJ-> P--> --R PJ->", "--- --->"]);
  });
});

describe("#138 a menu takes one of two opposite keys", () => {
  const onSides = bind(jump, sides);

  it("only while Ctrl is held: D waits if it was held with A", async () => {
    const read: string[] = [];
    // A and D held, D alone, D and then A, A and then D, both in the frame of Ctrl.
    for (const script of ["ad.c..D.d.", "d.c..D.d.", "d.ac..", "a.dc..", ".adc.."])
      read.push(await play(onSides, script, { menu: withCtrl, active: both }));
    expect(read).toEqual([
      "--- ---> ---> --- PJ->",
      "PJ-> P--> P--> --R PJ->",
      "PJ-> P--> P-->",
      "PJ- P--> P-->",
      "--- PJ-> P-->",
    ]);
  });

  it("while a `ChordedWith` of the menu is met, or in the frame where the menu opens", async () => {
    const chorded = bind(ok, Keys.A, { interactions: [ChordedWith(mod, "isPressed")] });
    const read = [
      await play(onSides, "ad.h...D.d.", { menu: chorded, active: both }),
      await play(onSides, "ad.mc..D.d.", { menu: withCtrl }),
    ];
    expect(read).toEqual(["--- ---> ---> ---> --- PJ->", "--- ---> ---> --- PJ->"]);
  });

  it("D waits when the menu takes A, and W does not when S is let go in that frame", async () => {
    const read = [await play(bind(jump, wasd), "ad.m.."), await play(bind(jump, wasd), "ws.mS..")];
    expect(read).toEqual(["--- ---> --->", "--- PJ- P--"]);
  });

  it("D acts after its release, with W and S held too", async () => {
    expect(await play(bind(jump, wasd), "adws.m..D.d.")).toBe("--- ---> ---> --- PJ->");
  });

  it("with an `AllOf` of the game: D waits if it was held with A, and not when it was alone", async () => {
    const chord = bind(jump, sides, { interactions: [AllOf(Keys.ControlLeft)] });
    const read = [await play(chord, "adc.m.."), await play(chord, "d.m.M.c.")];
    expect(read).toEqual(["--- ---> --->", "---> ---> ---> PJ->"]);
  });

  it("the menu closes with both keys down: nothing starts before a release", async () => {
    expect(await play(onSides, "ad.m.M.A..D.d.")).toBe("--- ---> --- ---> ---> --- PJ->");
  });

  it("the menu closes and opens again: D acts after its release, with A held", async () => {
    expect(await play(onSides, "ad.m.M.m.D.d.")).toBe("--- ---> --- ---> --- PJ->");
  });

  it("another menu takes its place at once: D waits, or goes on and starts nothing", async () => {
    const read = [await play(onSides, "ad.m.Mn.")];
    for (const interaction of [Press(), Tap(), Release()])
      read.push(await play(bind(jump, sides, { interactions: [interaction] }), "md.a.Mn.."));
    expect(read).toEqual([
      "--- ---> --->",
      "PJ-> P--> P--> P-->",
      "---> ---> ---> --->",
      "--R> ---> ---> --->",
    ]);
  });

  it("D let go and pressed again between two frames is a new press", async () => {
    const read = [
      await play(onSides, "ad.m.Dd.."),
      // W is held all the time.
      await play(bind(jump, wasd), "wd.g.Dd..W.D.d.", { active: [] }),
    ];
    expect(read).toEqual(["--- ---> PJ-> P-->", "--- ---> PJ-> P--> P--> --R PJ->"]);
    // W, held since the context opened, starts nothing when D is let go.
    const left = await play(bind(jump, wasd), "wd.g.Dd.D..W.w.", { active: [] });
    expect(left).toBe("--- ---> PJ-> --R --- --- PJ-");
  });

  it("two buttons of the gamepad are opposite too, in a saved composite", async () => {
    const saved = JSON.parse('{ "_type": "composite1d", "negative": 14, "positive": 15 }');
    const read = await play(onSides, "!xy.m..M.X.Y.y.", { menu: bind(ok, 14) }, (player) =>
      player.rebind(jump, 0, saved),
    );
    expect(read).toBe("--- --- --- --- --- --- PJ-");
  });

  it("two buttons of the mouse are opposite too", async () => {
    const buttons = Composite({ negative: MouseButton.Left, positive: MouseButton.Right });
    const menu = bind(ok, MouseButton.Left);
    expect(await play(bind(jump, buttons), "lr.m..R.r.", { menu })).toBe("--- --- --- --- PJ-");
  });
});

describe("#138 at a scene change", () => {
  const smooth = bind(jump, wasd, { processors: [Smooth(0.5)] });
  const onStick = bind(jump, GamepadStick.Left);

  it("gives no second press for a key that is opposite to the one of the menu", async () => {
    const read: string[] = [];
    for (const entry of [bind(jump, wasd), smooth])
      for (const script of ["ws.mw.2.", "s.mw.2."])
        read.push(await play(entry, script, { menu: bind(ok, Keys.W), lock: true }));
    const each = ["--- --- ---", "PJ- P-- ---"];
    expect(read).toEqual([...each, ...each]);
  });

  it("D waits, and so does what waited before a scene opened the menu", async () => {
    const read = [await play(bind(jump, sides), "ad.1.2..", { lock: true })];
    // With `false`, a scene that closes the menu locks nothing: what waits is still waited for.
    const game = { active: [], lock: false } as const;
    for (const taken of [GamepadStick.Left, GamepadStick.LeftX])
      read.push(await play(onStick, "p.g.1.2..", { ...game, menu: bind(ok, taken) }));
    read.push(await play(bind(jump, sides), "ad.g.1.2.A.", { ...game, menu: bind(ok, sides) }));
    read.push(await play(bind(jump, sides), "a.g.1.2..", game));
    const waits = "--- --- --- --- ---";
    expect(read).toEqual(["--- ---> --- ---", waits, waits, "--- --- --- --- --->", waits]);
  });

  it("a key that goes down after it is a new press", async () => {
    const read = [
      await play(bind(jump, sides), "ad.m2.", { lock: true }),
      await play(bind(jump, sides), "a.m.2d..", { lock: true }),
    ];
    expect(read).toEqual(["--- --->", "PJ- --R PJ-> P-->"]);
  });

  it("the action that a menu ends in that frame gives no release, and its `Toggle` is off", async () => {
    const toggle = bind(jump, sides, { interactions: [Toggle()] });
    const read = [
      await play(bind(jump, sides), "ad.m2.", { lock: true }),
      await play(bind(jump, sides), "a.m2..", { lock: true }),
      await play(toggle, "a.m.2..", { lock: true }),
    ];
    expect(read).toEqual(["--- --->", "PJ- --- ---", "PJ- P-- --- ---"]);
  });
});

describe("#158 a short press after a scene change", () => {
  it("of A does not wake D, held since the scene before", async () => {
    const read = await play(bind(jump, sides), "d.2..aA..D.dD..", { lock: true });
    // A is let go before D, and D stays at rest: no frame reads the action pressed.
    expect(read.slice(5)).not.toContain("P");
    // The short press of A is one, as on a binding of its own.
    expect(read).toBe("PJ-> ---> ---> -JR> ---> --- -JR ---");
  });

  it("is read in the frame that sees the release too, and does not wake W", async () => {
    const read = [
      await play(bind(jump, wasd), "w.2..aWA.dD.", { lock: true }),
      await play(bind(jump, wasd), "w.2aWA.dD.", { lock: true }),
      await play(bind(jump, wasd), "w.2dD.W.dD.", { lock: "all" }),
    ];
    // W waits until it is released: no frame after the change reads the action pressed.
    for (const each of read) expect(each.slice(4)).not.toContain("P");
    expect(read).toEqual(["PJ- --- --- -JR -JR", "PJ- -JR -JR", "PJ- -JR --- -JR"]);
  });
});

describe("#157 two opposite keys are held", () => {
  const onSides = bind(jump, sides);
  const onWasd = bind(jump, wasd);
  const onTap = bind(jump, sides, { interactions: [Tap()] });
  const lock = true;

  it("at a scene change: the one that is left waits until it is released once", async () => {
    for (const entry of [onSides, onWasd])
      expect(await play(entry, "ad.2.A..D.d.", { lock })).toBe("--- --- ---> ---> --- PJ->");
    // Three keys: W goes up first, then A.
    expect(await play(onWasd, "wad.2.W.A.D.d.", { lock })).toBe("PJ- --- --- ---> --- PJ->");
    // The other way: D goes up, and A waits.
    expect(await play(onSides, "ad.2.D.A.a.", { lock })).toBe("--- --- --- --- PJ-");
    // Two scenes, one after the other.
    expect(await play(onSides, "ad.2.2.A.D.d.", { lock })).toBe("--- --- --- ---> --- PJ->");
    expect(await play(onTap, "ad.2.A.D..d.D.", { lock })).toBe("--- --- ---> --- --- ---> -J-");
  });

  it("at a scene change: a key that is pressed after it acts, though another one waits", async () => {
    const read = [
      // D again: a new press, though A is held all the time. The same in one frame.
      await play(onSides, "ad.2.D.d.A.", { lock }),
      await play(onSides, "ad.2.Dd.", { lock }),
      // W, just before the change or after it.
      await play(onWasd, "ad.w2..A.", { lock }),
      await play(onWasd, "ad.2.w.A.", { lock }),
      // W and D are not opposite.
      await play(onWasd, "wd.2.W.w.", { lock }),
    ];
    expect(read).toEqual([
      "--- --- --- PJ- P-->",
      "--- --- PJ-",
      "--- PJ- P-- P-->",
      "--- --- PJ- P-->",
      "PJ-> ---> ---> PJ->",
    ]);
  });

  it("at a scene change: only the default waits, and one key alone waits with no effect on the other", async () => {
    const mouse = Composite({ negative: MouseButton.Left, positive: MouseButton.Right });
    const onMouse = bind(jump, mouse);
    const read: string[] = [];
    for (const each of [true, false, "all"] as const)
      read.push(await play(onSides, "ad.2.A..D.d.", { lock: each }));
    read.push(
      await play(onWasd, "ad.2w..", { lock: "all" }),
      // Let go before the change and pressed after it, in one frame.
      await play(onSides, "ad.D2d..", { lock: "all" }),
      await play(onSides, "ad.D2d..", { lock }),
      await play(onMouse, "lr.R2r..", { lock: "all" }),
      await play(onSides, "d.2..D.d.", { lock }),
      await play(onSides, "a.2.d.A.", { lock }),
    );
    expect(read).toEqual([
      "--- --- ---> ---> --- PJ->",
      "--- --- PJ-> P--> --R PJ->",
      "--- --- --- --- --- PJ->",
      "--- PJ- P--",
      "--- PJ-> P-->",
      "--- PJ- P--",
      "--- PJ- P--",
      "PJ-> ---> ---> --- PJ->",
      "PJ- --- PJ- P-->",
    ]);
  });

  it("the bindings are reset, or loaded again, while D waits: it still waits", async () => {
    const changes = [
      (player: PlayerInput): void => player.resetBindings(),
      (player: PlayerInput): void => void player.importBindings(player.exportBindings()),
    ];
    for (const change of changes) {
      let isBound = false;
      const read = await play(onSides, "!ad.2!.A.D.d.", { lock }, (player) => {
        if (isBound) change(player);
        else player.rebind(jump, 0, sides);
        isBound = true;
      });
      expect(read).toBe("--- --- ---> --- PJ->");
    }
  });

  it("the scene change closes the menu that had A: D, that held the action, starts nothing", async () => {
    const read: string[] = [];
    for (const interaction of [Press(), Tap(), Release()]) {
      const entry = bind(jump, sides, { interactions: [interaction] });
      for (const each of [lock, "all"] as const)
        read.push(await play(entry, "1ad..2..", { lock: each }));
    }
    const each = (first: string): string[] => Array(2).fill(`${first} --- ---`);
    expect(read).toEqual([...each("PJ-> P-->"), ...each("---> --->"), ...each("--R> --->")]);
  });

  it("a menu has W, and D waits: W starts nothing before a new press", async () => {
    const menu = bind(ok, Keys.W);
    const read = [
      await play(onWasd, "mad.2.w.A.", { lock, menu }),
      // Pressed for the menu, that closes.
      await play(onWasd, "wd.2.m.W.w.M..WD.w.", { lock, menu }),
      await play(onWasd, "mwsd.2.M..WSD.w.", { lock, menu }),
    ];
    expect(read).toEqual([
      "--- --- --- --->",
      "PJ-> ---> ---> ---> ---> ---> ---> --- PJ-",
      "PJ-> ---> ---> ---> --- PJ-",
    ]);
  });

  it("a second scene change, and what is left of the first one", async () => {
    const chord = bind(jump, wasd, {
      interactions: [AllOf(Keys.ControlLeft)],
      processors: [Smooth(0.5)],
    });
    const read = [
      // A waits since the first one: D is a new press at once.
      await play(onSides, "ad.2.D.2.d.", { lock }),
      // Nothing waits any more: then A does, and D acts.
      await play(onSides, "ad.2.AD.a.2.d.A.", { lock }),
      // `Smooth` keeps nothing of what was held.
      await play(chord, "wd...2.c..", { lock }),
    ];
    expect(read).toEqual([
      "--- --- --- --- PJ-",
      "--- --- --- PJ- --- PJ- P-->",
      "---> ---> ---> ---> ---> --->",
    ]);
  });

  it("when the player gets the gamepad: the button that is left waits too", async () => {
    const saved = JSON.parse('{ "_type": "composite1d", "negative": 14, "positive": 15 }');
    const run = (script: string, game: Game): Promise<string> => {
      let isBound = false;
      return play(bind(jump, sides), script, game, (player) => {
        if (isBound) for (const slot of [1, 0]) player.assignDevice("gamepad", slot);
        else player.rebind(jump, 0, saved);
        isBound = true;
      });
    };
    expect(await run("!xy.!.X.Y.y.", {})).toBe("--- --- --- --- PJ-");
    // One button waits alone: the other one acts (#163).
    expect(await run("!x.!.y.X.Y.", {})).toBe("PJ- --- PJ- P-- --R");
    // The menu has one of the two: the other one does not wait for it.
    const menu = bind(ok, 14);
    expect(await run("!m.xy.!.Y.y.", { menu, lock: false })).toBe("--- PJ- --- --- PJ-");
  });
});

describe("#156 the menu has A, then A and D are held, and the menu closes", () => {
  const onSides = bind(jump, sides);
  const onWasd = bind(jump, wasd);
  const onTap = bind(jump, sides, { interactions: [Tap()] });

  it("D holds the action, and A waits until it is released once: nothing starts", async () => {
    const read: string[] = [];
    for (const interaction of [Press(), Tap(), Release(), Toggle()]) {
      const entry = bind(jump, sides, { interactions: [interaction] });
      read.push(await play(entry, "mad..M..A.D.d.D."));
    }
    expect(read).toEqual([
      "PJ-> P--> P-- P-- P--> --R PJ-> --R",
      // The player lets D go: it is the `Tap`, or the `Release`.
      "---> ---> --- --- ---> -J- --R> -J-",
      "--R> ---> --- --- ---> PJ- --R> PJ-",
      "PJ-> P--> P-- P-- P--> P-- --R> ---",
    ]);
    // The keys were held before the menu opened: the two wait.
    for (const interaction of [Press(), Tap(), Release()]) {
      const entry = bind(jump, sides, { interactions: [interaction] });
      expect(await play(entry, "ad.m.M..A.D..")).toBe("--- ---> --- --- ---> --- ---");
    }
  });

  it("the same for `Composite2D`, with W held, and when Ctrl gives A back in a frame", async () => {
    const read = [
      await play(onWasd, "mad.M.A.D.d."),
      // W holds the action first, then D.
      await play(onWasd, "mwad.M.W.A."),
      await play(onSides, "cad.C.A.D.d.", { menu: withCtrl, active: both }),
      await play(onTap, "cad.C.A.D.", { menu: withCtrl, active: both }),
    ];
    expect(read).toEqual([
      "PJ-> P-- P--> --R PJ->",
      "PJ-> P-- P-- P-->",
      "PJ-> P-- P--> --R PJ->",
      "---> --- ---> -J-",
    ]);
  });

  it("Ctrl gives A back, and D waited: the two wait, as when the player closes the menu", async () => {
    const game = { menu: withCtrl, active: both };
    const read = [
      await play(onSides, "ad.c.C..A.D.d.", game),
      await play(onWasd, "adw.W.c.C..A.", game),
      // D goes down in the frame that gives A back: a new press.
      await play(onSides, "ca.Cd.D.", game),
      // D alone, with Ctrl down for the menu that opens in the same frame.
      await play(onSides, "c.dm..D.", { menu: withCtrl }),
      await play(onSides, "c.d1..D.", { menu: withCtrl, lock: true }),
    ];
    expect(read).toEqual([
      "--- ---> --- --- ---> --- PJ->",
      "PJ- --R ---> --- --- --->",
      "--- PJ- --R",
      "--- PJ-> P--> --R",
      "--- PJ-> P--> --R",
    ]);
  });

  it("A is pressed for the menu, that closes before a frame sees it: A waits too", async () => {
    const read = [
      await play(onTap, "md.aM..A..D."),
      await play(onTap, "md.aMAa.A.D."),
      // Up again too: D goes on, and the next press of A hides it.
      await play(onSides, "md.aAM..a."),
      await play(onSides, "md.aMA.."),
      // Pressed after the menu closed: it hides D, as with no menu.
      await play(onSides, "md.aAMa.A."),
      await play(onSides, "cd.Ca.A.", { menu: withCtrl, active: both }),
    ];
    expect(read).toEqual([
      "---> --- --- ---> ---> -J-",
      "---> --- ---> -J-",
      "PJ-> P--> P--> --R",
      "PJ-> P--> P-->",
      "PJ-> --R PJ->",
      "PJ-> --R PJ->",
    ]);
  });

  it("with a scene change: what waits already goes on waiting", async () => {
    const game = { lock: true, menu: bind(ok, Keys.W) };
    const read = [
      // D waits since the scene change. S holds the action, and W is for the menu.
      await play(onWasd, "ad.2.A.msw.M.S.D.d.", game),
      // The menu opens and gives nothing back: D waits for the scene, and S acts, as with no menu.
      await play(onWasd, "d.m2.s.", game),
      await play(onWasd, "d.2.s.", game),
      // The menu closes and the scene changes before a frame: A was for the menu, up or not.
      await play(onSides, "md.aM2..A.a.", { lock: true }),
      await play(onSides, "md.aAM2..a.", { lock: true }),
    ];
    expect(read).toEqual([
      "--- --- ---> PJ-> P--> --R> --- PJ->",
      "PJ-> ---> PJ->",
      "PJ-> ---> PJ->",
      "PJ-> --- --- ---> PJ-",
      "PJ-> ---> ---> PJ-",
    ]);
  });

  it("A alone waits: it acts when it is pressed again, and D too", async () => {
    const read = [
      await play(onSides, "mad.M.D.A.a."),
      await play(onSides, "mad.M.D.d."),
      // Another menu has A at once, or one frame later.
      await play(onSides, "mad.Mn.."),
      await play(onTap, "mad.M.n.."),
      // A goes down after the menu closed: it hides D, as with no menu.
      await play(onSides, "md.Ma.A."),
    ];
    expect(read).toEqual([
      "PJ-> P-- --R --- PJ-",
      "PJ-> P-- --R PJ-",
      "PJ-> P--> P-->",
      "---> --- ---> --->",
      "PJ-> --R PJ->",
    ]);
  });
});

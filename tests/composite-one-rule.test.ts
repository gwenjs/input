/**
 * Ticket #163: one rule for the button action of a composite. Each key counts, or waits until it is
 * released once, and the action reads the composite of the keys that count. The same when a context
 * opens, when the binding changes, with a menu, and for a part that is no key. Real engine, real
 * input plugin, DOM events.
 */
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import { describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import { AllOf, bind, ChordedWith, Composite, Composite2D, defineAction } from "../src/index.js";
import {
  Clamp,
  DeadZone,
  defineInputContext,
  InputPlugin,
  Keys,
  MouseButton,
} from "../src/index.js";
import { Release, Smooth, Tap } from "../src/index.js";
import type { BindingEntry, BindingSource, InputPluginConfig } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";
import { A, touchEvent } from "./fixtures/touch-world.js";

const jump = defineAction("CoJump", { type: "button" });
const ok = defineAction("CoOk", { type: "button" });
const mod = defineAction("CoMod", { type: "button" });
const sides = Composite({ negative: Keys.A, positive: Keys.D });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
/** As a saved file, or JavaScript, gives it. */
const withButton = JSON.parse(
  `{ "_type": "composite2d", "up": "KeyW", "down": "KeyS", "left": "KeyA",
     "right": { "_type": "virtual:button", "id": "v" } }`,
);
const chorded = bind(ok, Keys.A, { interactions: [ChordedWith(mod, "isPressed")] });

interface Game {
  /** What the menu has, with `Mod` on Ctrl. */
  menu?: BindingEntry | BindingEntry[];
  /** The contexts that are open at the start. */
  active?: readonly string[];
  lock?: InputPluginConfig["lockHeldOnSceneChange"];
  /** What `r` and `i` give to `Jump`: the same source by default. */
  next?: BindingSource;
}
const codes: Record<string, string> = {
  a: Keys.A,
  d: Keys.D,
  w: Keys.W,
  s: Keys.S,
  c: Keys.ControlLeft,
};

/**
 * Plays `script` with `Jump` on `source`. A small letter goes down, its capital goes up: a letter of
 * `codes` is a key, `l` a button of the mouse, `v` one on the screen. `f` is a tap of one finger. `g`, `m` and `n` open the
 * game, the menu and a second menu that has A, their capital closes them. `1` goes to a scene that opens the game, `2` to one that opens
 * nothing, `3` to one that opens the menu. `r` gives `next` to `Jump` with `rebind()`, `t` is `captureNextInput()`, `i` with `importBindings()`, and `u` is
 * `resetBindings()`. Gives what `Jump` reads in each frame, a `.`.
 */
async function play(
  source: BindingSource | BindingEntry,
  script: string,
  { menu = bind(ok, Keys.A), active = ["game"], lock = true, next }: Game = {},
): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  try {
    const { engine } = handle;
    const eventTarget = new EventTarget();
    const entry = typeof source === "object" && "action" in source ? source : bind(jump, source);
    const contexts = {
      game: defineInputContext("game", { priority: 0, bindings: [entry] }),
      menu: defineInputContext("menu", {
        priority: 10,
        bindings: [...[menu].flat(), bind(mod, Keys.ControlLeft)],
      }),
    };
    const menu2 = defineInputContext("menu2", { priority: 20, bindings: [bind(ok, Keys.A)] });
    const virtualButtons = [{ id: "v", label: "v", position: { x: 50, y: 50 } }];
    await engine.use(
      InputPlugin({
        contexts: { ...contexts, menu2 },
        defaultActiveContexts: [...active],
        eventTarget,
        lockHeldOnSceneChange: lock,
        touch: { forceVirtualControls: true, virtualButtons },
      }),
    );
    await engine.startExternal();
    const player = engine.inject("input").player(0);
    const scenes = [
      defineScene("CoFirst", () => {}),
      defineScene("CoGame", () => player.activateContext("game")),
      defineScene("CoNext", () => {}),
      defineScene("CoMenu", () => player.activateContext("menu")),
    ];
    await startScenes(engine, (r) => scenes.forEach((scene) => r.register(scene)), "CoFirst");
    const stack = engine.run(() => useScenes());
    const button = document.getElementById("gwen-input-overlay")?.children[0];
    const saved = { actionId: "CoJump", context: "game", bindingIndex: 0 };
    const given = (): BindingSource => next ?? structuredClone(entry.source);
    const steps: Record<string, () => unknown> = {
      "1": () => stack.replace("CoGame"),
      "2": () => stack.replace("CoNext"),
      "3": () => stack.replace("CoMenu"),
      g: () => player.activateContext("game"),
      G: () => player.deactivateContext("game"),
      m: () => player.activateContext("menu"),
      M: () => player.deactivateContext("menu"),
      n: () => player.activateContext("menu2"),
      N: () => player.deactivateContext("menu2"),
      t: () => void player.captureNextInput(),
      r: () => player.rebind(jump, 0, given()),
      i: () =>
        player.importBindings({
          version: 2,
          player: 0,
          overrides: [{ ...saved, newBinding: given() }],
        }),
      u: () => player.resetBindings(),
      v: () => button?.dispatchEvent(touchEvent("touchstart", [A], [A])),
      V: () => button?.dispatchEvent(touchEvent("touchend", [A], [])),
      f: () => {
        eventTarget.dispatchEvent(touchEvent("touchstart", [A], [A]));
        eventTarget.dispatchEvent(touchEvent("touchend", [A], []));
      },
      l: () => eventTarget.dispatchEvent(new MouseEvent("mousedown", { button: 0 })),
      L: () => eventTarget.dispatchEvent(new MouseEvent("mouseup", { button: 0 })),
    };
    const seen: string[] = [];
    for (const step of script) {
      const code = codes[step.toLowerCase()];
      if (step === ".") {
        await engine.advance(1 / 60);
        seen.push(readButton(player, jump));
      } else if (code !== undefined) {
        const type = step === step.toLowerCase() ? "keydown" : "keyup";
        eventTarget.dispatchEvent(new KeyboardEvent(type, { code }));
      } else if (steps[step]) await steps[step]();
      else throw new Error(step);
    }
    return seen.join(" ");
  } finally {
    await handle.dispose();
  }
}
const both = ["game", "menu"];
const closed: Game = { active: [] };

describe("#163 a key that waits holds no other key back", () => {
  it("s2.2a.d.c.w.A.D.S: W acts, though the menu takes A and D waits", async () => {
    const game = { menu: chorded, active: both };
    const read = await play(wasd, "s2.2a.d.c.w.A.D.S...", game);
    // S waits since the second change. A, then D with it: 0. Ctrl takes A: D waits. W is a press.
    expect(read).toBe("PJ- PJ- --R --- PJ- P-- P-- P-- P-- P--");
    expect(await play(wasd, "a.d.c.w.A.D.", game)).toBe("PJ- --R --- PJ- P-- P--");
  });

  it("av.2.w.W.A.V.v: W acts while A and the button on the screen wait", async () => {
    const read = await play(withButton, "av.2.w.W.A.V.v.");
    expect(read).toBe("--- --- PJ- --R --- --- PJ-");
  });

  it("wv.2.a.A.W.V.v: A acts while W and the button on the screen wait", async () => {
    const read = await play(withButton, "wv.2.a.A.W.V.v.");
    expect(read).toBe("PJ- --- PJ- --R --- --- PJ-");
  });

  it('da.c.DC2d with "all": D acts in the frame where it is pressed', async () => {
    const game: Game = { menu: chorded, active: both, lock: "all" };
    expect(await play(sides, "da.c.DC2d..D.", game)).toBe("--- --- PJ- P-- --R");
  });

  it('d.D2d with "all": a key alone, let go before the change and pressed after it, acts', async () => {
    const game: Game = { lock: "all" };
    expect(await play(Keys.D, "d.D2d..D.", game)).toBe("PJ- PJ- P-- --R");
    expect(await play(Keys.D, "d.r.D2d..D.", game)).toBe("PJ- --- PJ- P-- --R");
    expect(await play(MouseButton.Left, "l.L2l..L.", game)).toBe("PJ- PJ- P-- --R");
    expect(await play(withButton.right, "v.V2v..V.", game)).toBe("PJ- PJ- P-- --R");
    // Held at the change: it still waits.
    expect(await play(Keys.D, "d.2..D.d.", game)).toBe("PJ- --- --- --- PJ-");
  });
});

describe("#163 what is down when the binding starts to be read", () => {
  it.each<[string, BindingSource, Game, string]>([
    ["the context opens", wasd, closed, "g"],
    ["a scene opens the context", wasd, closed, "1"],
    ["rebind()", Keys.K, { next: wasd }, "r"],
    ["importBindings()", Keys.K, { next: wasd }, "i"],
  ])("%s: each held key waits alone", async (_, source, game, step) => {
    const read: string[] = [];
    // W acts though D waits. D again acts though W is held. A and D: nothing when A is let go. D is
    // pressed and let go before a frame, then again.
    for (const script of [`d.${step}.w.W.D.d.`, `dw.${step}.Dd.W.D.`, `ad.${step}.A.D.d.`])
      read.push(await play(source, script, game));
    read.push(await play(source, `.dD${step}..dD.`, game));
    expect(read).toEqual([
      "--- --- PJ- --R --- PJ-",
      "--- --- PJ- P-- --R",
      "--- --- --- --- PJ-",
      "--- --- --- -JR",
    ]);
  });

  it("resetBindings() gives the composite back: the same", async () => {
    const game: Game = { next: Keys.K };
    const read = [
      await play(wasd, "r.d.u.w.W.D.d.", game),
      await play(wasd, "r.dw.u.Dd.W.D.", game),
      // It was not changed: what is held goes on.
      await play(wasd, "d.u.w.D.W.", game),
    ];
    expect(read).toEqual([
      "--- --- --- PJ- --R --- PJ-",
      "--- --- --- PJ- P-- --R",
      "PJ- P-- P-- P-- --R",
    ]);
  });

  it("a button on the screen waits as a key does", async () => {
    const read = [
      await play(withButton, "vw.g.W.w.V.v.", closed),
      await play(withButton, "vw.g.Vv.W.V.", closed),
      await play(withButton, "vw.r.W.w.W.V.v."),
      // It waits still when its binding is loaded again, and when the menu takes A.
      await play(withButton, "r.v.2.i.a.m."),
    ];
    expect(read).toEqual([
      "--- --- --- PJ- P-- P--",
      "--- --- PJ- P-- --R",
      "PJ- --- --- PJ- --R --- PJ-",
      "--- PJ- --- --- PJ- --R",
    ]);
  });

  it("the keys wait when their `AllOf` is not met too, and its own keys never do", async () => {
    const entry = bind(jump, wasd, { interactions: [AllOf(Keys.ControlLeft)] });
    const read = [
      await play(entry, "d.g.c.w.W.", closed),
      // Ctrl is held when the context opens: D acts.
      await play(entry, "c.g.d.D.", closed),
      // The menu gives Ctrl back: D, held with it, starts nothing, and W acts.
      await play(entry, "mdc.M.w.W.D.d."),
    ];
    expect(read).toEqual(["--- --- --- PJ- --R", "--- --- PJ- --R", "--- --- PJ- --R --- PJ-"]);
  });

  it("with `false`, a scene makes no key wait, and D does not wait for A", async () => {
    const game: Game = { active: [], lock: false };
    const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });
    const read = [
      // D again: a press, though A is held all the time.
      await play(sides, "ad.1.A.a.D.", game),
      await play(sides, "ad.1.D.d.A.", game),
      // The game opens the context with the two down, then a scene the menu that has A.
      await play(sides, "ad.g.3.D.d.", game),
      await play(sides, "ad.3.", { lock: false }),
      // The same menu has S too, while Ctrl is held.
      await play(wasd, "ad.3..", {
        lock: false,
        menu: [bind(ok, Keys.A), bind(ok, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] })],
      }),
      // The same with A while Ctrl is held. Ctrl that is pressed later takes A: D waits.
      await play(sides, "cad.3..", { lock: false, menu: withCtrl }),
      await play(sides, "ad.3.c..D.d.", { lock: false, menu: withCtrl }),
      // The game opens the menu: D waits.
      await play(sides, "ad.1.m.D.d.", game),
    ];
    expect(read).toEqual([
      "--- --- PJ- --R PJ-",
      "--- --- PJ- --R PJ-",
      "--- --- --- --- PJ-",
      "--- PJ-",
      "--- PJ- P--",
      "--- PJ- P--",
      "--- --- --- --- --- PJ-",
      "--- --- --- --- PJ-",
    ]);
  });
});

describe("#163 a menu takes a key, or gives one back", () => {
  it("each key that would start the action waits, and the others act", async () => {
    const read = [
      // The menu closes: A was for it. D acts though A is down.
      await play(sides, "ma.M.d..A.D."),
      await play(wasd, "ma.M.w.W.A.a."),
      // A and D held, and the menu takes A: W acts.
      await play(wasd, "ad.m.w.W.D.d."),
      // W and S are held too: only D waits.
      await play(wasd, "adws.m.D.S.W."),
      // Another key held the action: it goes on, and D is a part of it.
      await play(wasd, "wad.m.W.D."),
      // W is let go in the frame where Ctrl takes A: D goes on in its place.
      await play(wasd, "wad.cW..D.", { menu: chorded, active: both }),
      // A is no press after `Clamp`. The menu takes W from W and S: S waits.
      await play(bind(jump, wasd, { processors: [Clamp(0, 1)] }), "aws.m.S.s.", {
        menu: bind(ok, Keys.W),
      }),
      // The same, and only D waits: W is no press, and still gives 0 with S.
      await play(bind(jump, wasd, { processors: [Clamp(0, 1)] }), "adw.m.D.s.S."),
      // The menu has D. A starts nothing after `Clamp`: it does not wait.
      await play(bind(jump, sides, { processors: [Clamp(0, 1)] }), "ad.m.DM.d.A.", {
        menu: bind(ok, Keys.D),
      }),
      // S is let go in the frame where Ctrl takes A: W starts the action, and D is a part of it.
      await play(wasd, "adws.cS..W.D.d.", { menu: chorded, active: both }),
    ];
    expect(read).toEqual([
      "--- --- PJ- P-- P-- --R",
      "--- --- PJ- --R --- PJ-",
      "--- --- PJ- --R --- PJ-",
      "--- --- --- PJ- --R",
      "PJ- P-- P-- --R",
      "PJ- P-- P-- --R",
      "--- --- --- PJ-",
      "--- --- --- --- ---",
      "--- --- --- --- PJ-",
      "--- PJ- P-- P-- --R PJ-",
    ]);
  });

  it("D, let go and pressed again as the menu takes A, is a new press", async () => {
    const read = [
      await play(sides, "ad.Ddm..D."),
      await play(sides, "ad.Ddc..D.", { menu: chorded, active: both }),
      await play(withButton, "av.Vvm..V."),
      await play(withButton, "av.Vvc..V.", { menu: chorded, active: both }),
      // Held all the time, it waits.
      await play(withButton, "av.m..V.v."),
    ];
    const acts = "--- PJ- P-- --R";
    expect(read).toEqual([acts, acts, acts, acts, "--- --- --- --- PJ-"]);
  });

  it("two menus change before a frame, or one has a key already: D waits all the same", async () => {
    const interactions = [AllOf(Keys.ControlLeft)];
    const withCtrl = bind(ok, Keys.A, { interactions });
    const read: string[] = [];
    // D is held with A all the time, and is the only one that is left.
    for (const script of ["cad.mn.A.D.d.", "cad.mnM.A.D.d."])
      read.push(await play(sides, script, { menu: withCtrl }));
    // The menu is closed again. A was for it, and D would start without A: the two wait.
    read.push(await play(sides, "cad.mM.A.D.d.", { menu: withCtrl }));
    // W acts while they wait.
    read.push(await play(wasd, "cad.mM.w.W.A.D.d.", { menu: withCtrl }));
    // The second menu has A. Ctrl takes S from W and S.
    const menu = bind(ok, Keys.S, { interactions });
    read.push(await play(wasd, "ncws.m.S.W.w.", { menu }));
    expect(read).toEqual([
      "--- --- --- --- PJ-",
      "--- --- --- --- PJ-",
      "--- --- --- --- PJ-",
      "--- --- PJ- --R --- --- PJ-",
      "--- --- --- --- PJ-",
    ]);
  });

  it("the menu closes before a frame sees that Ctrl gave it the key: the key waits", async () => {
    const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });
    const read: string[] = [];
    for (const source of [Keys.A, sides])
      for (const script of ["c.maM..A.a.", "ca.mM..A.a."])
        read.push(await play(source, script, { menu: withCtrl }));
    // With "all", Ctrl is at rest since the scene change: A is a press of the game.
    const game: Game = { menu: withCtrl, active: both, lock: "all" };
    read.push(await play(sides, "c.2aM..A.", game));
    // D acts while A waits.
    read.push(await play(sides, "c.maM.d.D.A.a.", { menu: withCtrl }));
    const [pressed, held] = ["--- --- --- --- PJ-", "PJ- --R --- --- PJ-"];
    const all = "--- PJ- P-- --R";
    expect(read).toEqual([pressed, held, pressed, held, all, "--- --- PJ- --R --- PJ-"]);
  });

  it("a menu has A, and S while Ctrl is held: what counted before the menu decides", async () => {
    const menu = [bind(ok, Keys.A), bind(ok, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] })];
    const read = [
      // W and A held the action: it goes on until W is let go.
      await play(wasd, "caws.m..W.w.", { menu }),
      await play(wasd, "caws.3..W.w.", { menu, lock: false }),
      await play(wasd, "aws.3c..W.w.", { menu, lock: false }),
      // The four keys gave 0: D waits for A, and W for S.
      await play(wasd, "cadws.m..W.w.", { menu }),
      await play(wasd, "adws.m.c..W.w.", { menu }),
      // The same between two frames, with a second menu that has S.
      await play(wasd, "adws.nm..W.w.", { menu: bind(ok, Keys.S) }),
      // Two conditions, one after the other.
      await play(wasd, "adws.c.l..W.w.", {
        menu: [chorded, bind(ok, Keys.S, { interactions: [AllOf(MouseButton.Left)] })],
        active: both,
      }),
    ];
    expect(read).toEqual([
      "PJ- P-- P-- --R PJ-",
      "PJ- P-- P-- --R PJ-",
      "PJ- P-- P-- --R PJ-",
      "--- --- --- --- PJ-",
      "--- --- --- --- --- PJ-",
      "--- --- --- --- PJ-",
      "--- --- --- --- --- PJ-",
    ]);
  });

  it("D holds the action, and A does not count in the last frame: a menu that takes A ends nothing", async () => {
    const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });
    const game: Game = { lock: false };
    const read = [
      // The scene closes a menu that has A, and the game opens one before a frame.
      await play(sides, "3da.2m..D.", game),
      await play(sides, "3cda.2n..D.", { ...game, menu: withCtrl }),
      // W held the action in the last frame that read: D goes on when W is let go.
      await play(wasd, "adw.mWtw.n..W.D.", { menu: bind(ok, Keys.S) }),
      // The menu closes, and A waits. D, that is new, acts.
      await play(sides, "ma.M.d..D."),
    ];
    expect(read).toEqual([
      "PJ- P-- P-- --R",
      "PJ- P-- P-- --R",
      "PJ- PJ- P-- P-- P-- --R",
      "--- --- PJ- P-- --R",
    ]);
  });

  it("known limit, #166: a menu opens or closes just after the frame that a capture cuts: the action waits for the next press", async () => {
    const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });
    // `t` is `captureNextInput()`: the frame where it takes a key reads no binding.
    const read = [
      // D holds the action, A is captured, and a menu takes A.
      await play(sides, "d.ta.m..D.d."),
      await play(sides, "cd.ta.m..D.d.", { menu: withCtrl }),
      // The same with W let go in the frame that is cut: it held the action with A and D down.
      await play(wasd, "awd.Wtc.m..D.d."),
      // D waits, is let go and pressed again in the frame that is cut, and the menu closes.
      await play(sides, "ad.mDtd.M..D.d."),
      // A alone is captured, and Ctrl gives it back.
      await play(Keys.A, "cm.ta.Cu..A.a.", { menu: withCtrl }),
    ];
    const [ends, waits] = ["PJ- PJ- --R --- --- PJ-", "--- --- --- --- --- PJ-"];
    expect(read).toEqual([ends, ends, ends, waits, waits]);
  });

  it("#166 a press of a button on the screen that is shorter than the frame reads as the one of a key", async () => {
    // Alone, with W pressed as short, with A held on the other side, and while it holds the action.
    const scripts = [".vV..", ".vVwW..", "a.vV..A.", "v.Vv..V.", "v.2.Vv..V."];
    const [read, wanted]: [string[], string[]] = [[], []];
    for (const script of scripts) {
      read.push(await play(withButton, script));
      wanted.push(await play(wasd, script.replaceAll("v", "d").replaceAll("V", "D")));
    }
    expect(read).toEqual(wanted);
    expect(read[0]).toBe("--- -JR ---");
  });

  it("a saved composite with a part that is nothing, or a tap, reads its key alone", async () => {
    const saved = (part: string): BindingSource =>
      JSON.parse(`{ "_type": "composite1d", "negative": ${part}, "positive": "KeyD" }`);
    const tap = saved('{ "_type": "gesture:tap", "fingers": 1 }');
    const read = [
      await play(saved("null"), ".dD.."),
      // S, that is not bound, is pressed as short as the tap.
      await play(tap, ".fsS..."),
      await play(tap, "d..fsS..D."),
    ];
    expect(read).toEqual(["--- -JR ---", "--- --- --- ---", "PJ- P-- P-- P-- --R"]);
  });

  it("a button on the screen is pressed for the menu, that closes before a frame: it waits", async () => {
    const menu = bind(ok, withButton.right);
    expect(await play(withButton, "m.vM..V.v.", { menu })).toBe("--- --- --- --- PJ-");
  });

  it("D does not wait for a menu that takes A only while Ctrl is held, and takes nothing", async () => {
    const interactions = [AllOf(Keys.ControlLeft)];
    const withCtrl = bind(ok, Keys.A, { interactions });
    const read = [
      // Ctrl is let go in the frame where the menu opens, and A too.
      await play(sides, "cad.Cm.A.D.", { menu: withCtrl }),
      await play(sides, "cad.CmA.D.", { menu: chorded }),
      // A is let go in the frame where Ctrl goes down: D is left, as with no menu.
      await play(sides, "ad.Ac.D.", { menu: withCtrl, active: both }),
      // D waits, A comes back to the game, and is pressed again: it acts.
      await play(sides, "cda.m.MAa.D.A.", { menu: withCtrl }),
      // The menu has A, and D holds the action: that Ctrl takes W too changes nothing.
      await play(wasd, "mad.c..D.", {
        menu: [bind(ok, Keys.A), bind(ok, Keys.W, { interactions })],
      }),
      // A scene opens the game again: Ctrl had A already, and D goes on.
      await play(sides, "cad.1..D.", { menu: withCtrl, active: both, lock: false }),
      // Ctrl is let go before a frame sees that it takes a key alone: it goes on.
      await play(Keys.A, "ca.mC..A.", { menu: withCtrl }),
      // A is pressed for the second menu. This one closes, and Ctrl is let go: A waits.
      await play(sides, "cmn.aNC..A.a.", { menu: withCtrl }),
    ];
    expect(read).toEqual([
      "--- --- PJ- --R",
      "--- PJ- --R",
      "--- PJ- --R",
      "--- --- PJ- P-- --R",
      "PJ- P-- P-- --R",
      "PJ- P-- P-- --R",
      "PJ- P-- P-- --R",
      "--- --- --- --- PJ-",
    ]);
  });
});

describe("#166 a context takes a key that is not held", () => {
  const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });
  const tap = bind(jump, sides, { interactions: [Tap()] });
  const release = bind(jump, sides, { interactions: [Release()] });

  it("Ctrl+A is always active: Ctrl goes down in the frame where D is let go, and D still ends its Tap or its Release", async () => {
    const shortcut: Game = { menu: withCtrl, active: both };
    const read = [
      await play(tap, "d.cD...", shortcut),
      await play(release, "d.cD...", shortcut),
      // A is held: Ctrl takes it, and it starts nothing.
      await play(tap, "a.c...", shortcut),
      await play(release, "a.c...", shortcut),
    ];
    expect(read).toEqual([
      "--- -J- --R ---",
      "--R PJ- --- ---",
      "--- --- --- ---",
      "--R --- --- ---",
    ]);
  });

  it("the same with a menu that opens and has A", async () => {
    // Then the player goes from D to A in the frame where the menu opens.
    for (const script of ["d.mD...", "d.aDm..."]) {
      expect(await play(tap, script)).toBe("--- -J- --R ---");
      expect(await play(release, script)).toBe("--R PJ- --- ---");
    }
  });

  it("a menu takes the Ctrl of the action, that is held: its end starts nothing, with D let go or not", async () => {
    const menu = bind(ok, Keys.ControlLeft);
    const chord = (each: ReturnType<typeof Tap>) =>
      bind(jump, sides, { interactions: [AllOf(Keys.ControlLeft), each] });
    for (const script of ["cd.m...", "cd.mD..."]) {
      expect(await play(chord(Tap()), script, { menu })).toBe("--- --- --- ---");
      expect(await play(chord(Release()), script, { menu })).toBe("--R --- --- ---");
    }
  });

  it("the menu takes A, that is held: W that held the action too, let go in that frame, ends its Tap", async () => {
    const tapOfFour = bind(jump, wasd, { interactions: [Tap()] });
    expect(await play(tapOfFour, "aw.mW...")).toBe("--- -J- --R ---");
    expect(await play(tapOfFour, "aw.m.W...")).toBe("--- --- -J- --R ---");
    // A was the only one: the menu ended it.
    expect(await play(tapOfFour, "a.mw.W..")).toBe("--- --- -J- --R");
  });

  it("with `Smooth`, D ends the press of A, and then a menu takes one: the action ends as with no menu", async () => {
    const processors = [Smooth(0.5), DeadZone(0.2)];
    const tap = bind(jump, sides, { interactions: [Tap()], processors });
    const read = "--- --- --- --- --- -J- --R";
    expect(await play(tap, "a...d....")).toBe(read);
    for (const key of [Keys.A, Keys.D])
      expect(await play(tap, "a...d.m...", { menu: bind(ok, key) })).toBe(read);
  });

  it("a scene opens a menu that has A, with `false`: the `Tap` of A starts nothing", async () => {
    const tapOfA = bind(jump, Keys.A, { interactions: [Tap()] });
    expect(await play(tapOfA, "a.3...", { lock: false })).toBe("--- --- --- ---");
  });

  it("with `Smooth`, the action ends at once and starts nothing, as the one of a key", async () => {
    const processors = [Smooth(0.5), DeadZone(0.2)];
    const read: string[] = [];
    for (const source of [Keys.A, sides]) {
      const tap = bind(jump, source, { interactions: [Tap()], processors });
      // The menu stays open, or closes before the frame. Then the player lets A go in that frame.
      for (const script of ["a.m.....", "a.mM.....", "a.mA....."])
        read.push(await play(tap, script));
      read.push(await play(bind(jump, source, { processors }), "a.m..."));
    }
    const nothing = "--- --- --- --- --- ---";
    const ofOne = [nothing, nothing, nothing, "PJ- --R --- ---"];
    expect(read).toEqual([...ofOne, ...ofOne]);
  });
});

describe("#166 a menu opens and closes before a frame, with A held all the time", () => {
  const sources = [Keys.A, sides];
  const shortMenus = ["a.mM..A..", "a.nmNM..A.."];

  it("a `Release` starts nothing, and starts when A is let go after its next press", async () => {
    for (const source of sources) {
      const release = bind(jump, source, { interactions: [Release()] });
      for (const script of shortMenus)
        expect(await play(release, `${script}a.A..`)).toBe("--R --- --- --- --- --R PJ- ---");
      // The player lets A go in that frame: this is a release.
      expect(await play(release, "a.mMA...")).toBe("--R PJ- --- ---");
    }
  });

  it("a `Tap` starts nothing, and starts with the next tap", async () => {
    for (const source of sources) {
      const tap = bind(jump, source, { interactions: [Tap()] });
      for (const script of shortMenus)
        expect(await play(tap, `${script}a.A..`)).toBe("--- --- --- --- --- --- -J- --R");
      expect(await play(tap, "a.mMA...")).toBe("--- -J- --R ---");
    }
  });

  it("the same when the menu has the Ctrl of the action", async () => {
    const menu = bind(ok, Keys.ControlLeft);
    const chord = (each: ReturnType<typeof Tap>) =>
      bind(jump, sides, { interactions: [AllOf(Keys.ControlLeft), each] });
    expect(await play(chord(Tap()), "ca.mM...", { menu })).toBe("--- --- --- ---");
    expect(await play(chord(Release()), "ca.mM...", { menu })).toBe("--R --- --- ---");
  });

  it("the same when the menu opens again, another one opens, or the bindings are loaded again", async () => {
    for (const script of ["a.mMm...", "a.mMn...", "a.mMi..."]) {
      expect(await play(bind(jump, sides, { interactions: [Tap()] }), script)).toBe(
        "--- --- --- ---",
      );
      expect(await play(bind(jump, sides, { interactions: [Release()] }), script)).toBe(
        "--R --- --- ---",
      );
    }
  });

  it("what the player ends starts a `Tap`: a key that still held the action, a short press, a new press", async () => {
    const ends = (source: BindingSource, script: string) =>
      play(bind(jump, source, { interactions: [Tap()] }), script);
    const read = [
      // W is let go. Then D is tapped while A waits.
      await ends(wasd, "aw.mMW..."),
      await ends(sides, "a.mMdD..."),
      // A is let go and pressed again, under the menu or before it.
      await ends(sides, "a.mAaM..."),
      await ends(sides, "a.AamM..."),
    ];
    expect(read).toEqual(read.map(() => "--- -J- --R ---"));
  });
});

describe("#166 known limits: several changes around one frame", () => {
  const withCtrl = bind(ok, Keys.A, { interactions: [AllOf(Keys.ControlLeft)] });

  it("A is pressed again and S let go in one frame: one more trigger, as with no scene change", async () => {
    // The order of the two keys is not known.
    expect(await play(wasd, "a.2.s..AaS..A.")).toBe("PJ- --- PJ- P-- PJR P-- --R");
    expect(await play(wasd, "as..AaS..A.")).toBe("PJ- P-- PJR P-- --R");
  });

  it("A is let go just before a menu takes it, and D is held: D waits for its next press", async () => {
    expect(await play(sides, "ad.Am..D.d.")).toBe("--- --- --- --- PJ-");
  });

  it("A is let go and pressed again as Ctrl gives it back: it waits for its next press", async () => {
    const read = await play(Keys.A, "ca.CAa..A.a.", { menu: withCtrl, active: both });
    expect(read).toBe("--- --- --- --- PJ-");
  });

  it("a scene opens a menu that has A with `ChordedWith`: D waits for its next press, and not with `AllOf`", async () => {
    const opens = (menu: BindingEntry) => play(sides, "cad.3...D.d.", { menu, lock: false });
    expect(await opens(chorded)).toBe("--- --- --- --- --- PJ-");
    expect(await opens(withCtrl)).toBe("--- PJ- P-- P-- --R PJ-");
  });
});

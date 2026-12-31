/**
 * Ticket #98, rule 2: `AllOf` and `ChordedWith` are conditions. A shortcut of a context takes its
 * key from the contexts of a lower priority while its condition is met. Runs in two projects of
 * vitest.config.ts: `unit`, and `scenes-off`, where the build has no scene code.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite,
  Composite2D,
  defineAction,
  GamepadButtons,
  Hold,
  Keys,
  Release,
  Tap,
} from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

type Levels = Awaited<ReturnType<typeof openLevels>>;
const jump = defineAction("CcJump", { type: "button" });
const ok = defineAction("CcOk", { type: "button" });
const save = defineAction("CcSave", { type: "button" });
const ctrl = defineAction("CcCtrl", { type: "button" });
const third = defineAction("CcThird", { type: "button" });
const move = defineAction("CcMove", { type: "axis2d" });
const turn = defineAction("CcTurn", { type: "axis1d" });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
const wasdY = Composite({ negative: Keys.W, positive: Keys.S });

const allOf = [bind(save, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] })];
const chord = [
  bind(ok, Keys.ControlLeft, { interactions: [AllOf(Keys.ControlLeft)] }),
  bind(save, Keys.S, { interactions: [ChordedWith(ok, "isPressed")] }),
];

afterEach(closeLevels);

describe("#98 AllOf and ChordedWith are conditions", () => {
  it.each([
    ["AllOf", allOf],
    ["ChordedWith", chord],
  ])("%s: with no Ctrl, S of the menu stays with the game", async (_, menu) => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
    w.down("KeyS");
    expect(await w.frame(jump, save)).toBe("PJ- ---");
  });

  it.each([
    ["AllOf", allOf],
    ["ChordedWith", chord],
  ])("%s: Ctrl+S of the menu takes S while Ctrl is held", async (_, menu) => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
    w.down("KeyS");
    expect(await w.frame(jump, save)).toBe("PJ- ---");
    w.down("ControlLeft");
    expect(await w.frame(jump, save)).toBe("--R PJ-");
    expect(await w.frame(jump, save)).toBe("--- P--");
    // S is given back while it is down: no press before its release.
    w.up("ControlLeft");
    expect(await w.frame(jump, save)).toBe("--- --R");
    w.up("KeyS");
    await w.frame();
    w.down("KeyS");
    expect(await w.frame(jump, save)).toBe("PJ- ---");
  });

  it("and it never takes Ctrl", async () => {
    const w = await openLevels({ game: [0, [bind(ctrl, Keys.ControlLeft)]], menu: [10, allOf] });
    w.down("ControlLeft");
    expect(await w.frame(ctrl)).toBe("PJ-");
    w.down("KeyS");
    expect(await w.frame(ctrl, save)).toBe("P-- PJ-");
  });

  it("the menu takes Ctrl: Ctrl+S of the game does not start", async () => {
    const w = await openLevels({ game: [0, allOf], menu: [10, [bind(ok, Keys.ControlLeft)]] });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(save, ok)).toBe("--- PJ-");
    w.up("ControlLeft", "KeyS");
    await w.frame();
    w.player.deactivateContext("menu");
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(save, ok)).toBe("PJ- ---");
  });

  it("a dialog takes Ctrl from the menu: Ctrl+S of the menu leaves S to the game", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S)]],
      menu: [10, allOf],
      dialog: [20, [bind(ok, Keys.ControlLeft)]],
    });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(jump, save, ok)).toBe("PJ- --- PJ-");
  });

  it("the menu gives Ctrl back while Ctrl+S is held: Ctrl+S of the game waits for a release", async () => {
    const w = await openLevels({ game: [0, allOf], menu: [10, [bind(ok, Keys.ControlLeft)]] });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(save, ok)).toBe("--- PJ-");
    w.player.deactivateContext("menu");
    expect([await w.frame(save), await w.frame(save)]).toEqual(["---", "---"]);
    w.up("KeyS");
    await w.frame();
    w.down("KeyS");
    expect(await w.frame(save)).toBe("PJ-");
  });

  it("S alone in the same menu takes S, with Ctrl or not", async () => {
    const menu = [...allOf, bind(ok, Keys.S)];
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
    w.down("KeyS");
    expect(await w.frame(jump, save, ok)).toBe("--- --- PJ-");
  });

  it("a dialog takes S for itself: Ctrl+S of the menu does not give it to the game", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S)]],
      menu: [10, allOf],
      dialog: [20, [bind(ok, Keys.S)]],
    });
    w.down("KeyS");
    expect(await w.frame(jump, save, ok)).toBe("--- --- PJ-");
  });

  it("two shortcuts on S: each one takes it", async () => {
    const alt = bind(ok, Keys.S, { interactions: [AllOf(Keys.AltLeft)] });
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, [...allOf, alt]] });
    const seen: string[] = [];
    for (const key of ["ControlLeft", "AltLeft"]) {
      w.down(key, "KeyS");
      seen.push(await w.frame(jump, save, ok));
      w.up(key, "KeyS");
      await w.frame();
    }
    expect(seen).toEqual(["--- PJ- ---", "--- --- PJ-"]);
  });

  it("ChordedWith on the start of an action takes S in that frame only", async () => {
    const menu = [
      bind(ok, Keys.X),
      bind(save, Keys.S, { interactions: [ChordedWith(ok, "isJustTriggered")] }),
    ];
    const w = await openLevels({ game: [0, [bind(turn, wasdY)]], menu: [10, menu] });
    w.down("KeyX", "KeyS");
    await w.frame();
    const first = w.player.action(turn).value;
    await w.frame();
    expect([first, w.player.action(turn).value]).toEqual([0, 1]);
  });

  it("another key holds the action when Ctrl gives one back: it goes on", async () => {
    const w = await openLevels({ game: [0, [bind(jump, wasd)]], menu: [10, allOf] });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(jump, save)).toBe("--- PJ-");
    w.down("KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
    w.up("ControlLeft");
    expect(await w.frame(jump)).toBe("P--");
  });

  it("another context opens as Ctrl is released: S is still no press in the game", async () => {
    const w = await openLevels(
      { game: [0, [bind(jump, Keys.S)]], hud: [0, [bind(ok, Keys.X)]], menu: [10, allOf] },
      ["game", "menu"],
    );
    w.down("ControlLeft", "KeyS");
    await w.frame();
    w.player.activateContext("hud");
    w.up("ControlLeft");
    expect(await w.frame(jump)).toBe("---");
  });

  it("an axis of the game loses S while Ctrl is held, and has it back at once", async () => {
    const w = await openLevels({ game: [0, [bind(move, wasd)]], menu: [10, allOf] });
    const seen: number[] = [];
    const read = async (): Promise<void> => {
      await w.frame();
      seen.push(Math.abs(w.player.action(move).value.y));
    };
    w.down("KeyS");
    await read();
    w.down("ControlLeft");
    await read();
    w.up("ControlLeft");
    await read();
    expect(seen).toEqual([1, 0, 1]);
  });

  it("the menu closes on Ctrl+S: S is no press in the game before its release", async () => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, allOf] });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(jump, save)).toBe("--- PJ-");
    w.player.deactivateContext("menu");
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up("KeyS");
    await w.frame();
    w.down("KeyS");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("a Release of the game does not start when Ctrl takes its key, or gives it back", async () => {
    const game = [bind(jump, Keys.S, { interactions: [Release()] })];
    const w = await openLevels({ game: [0, game], menu: [10, allOf] });
    const seen: string[] = [];
    w.down("KeyS");
    seen.push(await w.frame(jump));
    w.down("ControlLeft");
    seen.push(await w.frame(jump));
    w.up("ControlLeft");
    seen.push(await w.frame(jump));
    w.up("KeyS");
    seen.push(await w.frame(jump));
    expect(seen.filter((read) => read.includes("J"))).toEqual([]);
  });

  it("a Tap of the game on another key starts while the menu takes S", async () => {
    const game = bind(jump, wasd, { interactions: [Tap()] });
    const w = await openLevels({ game: [0, [game]], menu: [10, allOf] });
    w.down("ControlLeft", "KeyS");
    await w.frame();
    w.down("KeyD");
    await w.frame();
    w.up("KeyD");
    expect(await w.frame(jump)).toContain("J");
  });

  it("Hold is no condition: its key is taken at once", async () => {
    const held = bind(ok, Keys.Enter, { interactions: [Hold({ holdTime: 10 })] });
    const w = await openLevels({ game: [0, [bind(jump, Keys.Enter)]], menu: [10, [held]] });
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("--- ---");
  });

  it("ChordedWith on a held action takes S that goes down later", async () => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, chord] });
    w.down("ControlLeft");
    await w.frame();
    await w.frame();
    w.down("KeyS");
    expect(await w.frame(jump, save)).toBe("--- PJ-");
    expect(await w.frame(jump, save)).toBe("--- P--");
  });
});

describe("#98 the action that a ChordedWith names is read before the keys that it takes", () => {
  const withOk = bind(save, Keys.S, { interactions: [ChordedWith(ok, "isPressed")] });

  it("when a shortcut can take the key of this action", async () => {
    const alt = bind(ctrl, Keys.ControlLeft, { interactions: [AllOf(Keys.AltLeft)] });
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S)]],
      menu: [10, [bind(ok, Keys.ControlLeft), withOk]],
      dialog: [20, [alt]],
    });
    w.down("ControlLeft", "KeyS");
    expect(await w.frame(jump, save, ok)).toBe("--- PJ- PJ-");
  });

  it("when this action has a key in the game too", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S), bind(ok, Keys.X)]],
      menu: [
        10,
        [
          bind(ok, Keys.Enter),
          bind(ctrl, Keys.X, { interactions: [AllOf(Keys.ControlLeft)] }),
          withOk,
        ],
      ],
    });
    w.down("Enter", "KeyS");
    expect(await w.frame(jump, save, ok)).toBe("--- PJ- PJ-");
  });

  it("when this action has a ChordedWith too", async () => {
    const menu = [
      withOk,
      bind(ok, Keys.ControlLeft, { interactions: [ChordedWith(ctrl, "isPressed")] }),
      bind(ctrl, Keys.AltLeft),
    ];
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
    w.down("AltLeft", "ControlLeft", "KeyS");
    expect(await w.frame(jump, save, ok)).toBe("--- PJ- PJ-");
  });

  it("when this action takes Ctrl from the menu: Ctrl+S of the menu leaves S to the game", async () => {
    const dialog = [
      bind(ok, Keys.ControlLeft, { interactions: [ChordedWith(third, "isPressed")] }),
      bind(third, Keys.Z),
    ];
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S)]],
      menu: [10, allOf],
      dialog: [20, dialog],
    });
    w.down("KeyZ", "ControlLeft", "KeyS");
    expect(await w.frame(jump, save, ok)).toBe("PJ- --- PJ-");
  });

  it("for each key of an action: two shortcuts take one each", async () => {
    const other = bind(ctrl, Keys.D, { interactions: [ChordedWith(third, "isPressed")] });
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S), bind(jump, Keys.D)]],
      menu: [10, [withOk, other, bind(ok, Keys.Z), bind(third, Keys.Q)]],
    });
    w.down("KeyZ", "KeyS");
    expect(await w.frame(jump, save)).toBe("--- PJ-");
  });

  it("when two actions name each other: the frame ends, and a key alone acts in the game", async () => {
    const menu = [withOk, bind(ok, Keys.X, { interactions: [ChordedWith(save, "isPressed")] })];
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
    w.down("KeyS");
    expect(await w.frame(jump, save, ok)).toBe("PJ- --- ---");
  });
});

describe("#98 a key that goes down after its shortcut ended is a press", () => {
  it.each([
    ["a key", (w: Levels) => w.down("KeyX"), (w: Levels) => w.down("KeyS"), Keys.X, Keys.S],
    [
      "a gamepad button",
      (w: Levels) => w.press(GamepadButtons.South, true),
      (w: Levels) => w.press(GamepadButtons.West, true),
      GamepadButtons.South,
      GamepadButtons.West,
    ],
  ] as const)("%s, one frame after the start of the other", async (_, first, second, x, s) => {
    const start = bind(save, s, { interactions: [ChordedWith(ok, "isJustTriggered")] });
    const w = await openLevels({ game: [0, [bind(jump, s)]], menu: [10, [bind(ok, x), start]] });
    first(w);
    await w.frame();
    second(w);
    expect(await w.frame(jump, save)).toBe("PJ- ---");
    expect(await w.frame(jump, save)).toBe("P-- ---");
  });

  it("Ctrl goes up, then S goes down, in one frame", async () => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, allOf] });
    w.down("ControlLeft");
    await w.frame();
    w.up("ControlLeft");
    w.down("KeyS");
    expect(await w.frame(jump, save)).toBe("PJ- ---");
  });

  it("another context opens in this frame", async () => {
    const w = await openLevels(
      { game: [0, [bind(jump, Keys.S)]], hud: [0, [bind(ok, Keys.X)]], menu: [10, allOf] },
      ["game", "menu"],
    );
    w.down("ControlLeft");
    await w.frame();
    w.up("ControlLeft");
    w.down("KeyS");
    w.player.activateContext("hud");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("S is held, Ctrl is given back while it is up: Ctrl+S of the game starts with Ctrl", async () => {
    const w = await openLevels({ game: [0, allOf], menu: [10, [bind(ok, Keys.ControlLeft)]] });
    w.down("KeyS");
    await w.frame();
    w.player.deactivateContext("menu");
    await w.frame();
    w.down("ControlLeft");
    expect(await w.frame(save)).toBe("PJ-");
  });
});

describe("#98 a key that is held when two things change in one frame", () => {
  const named = (action: typeof ok, key: string, other: typeof ok) =>
    bind(action, key, { interactions: [ChordedWith(other, "isPressed")] });

  it.each<[string, (w: Levels) => void]>([
    ["a dialog that takes S closes", (w) => w.player.deactivateContext("dialog")],
    ["the dialog moves S to X", (w) => void w.player.rebind(ok, 0, Keys.X)],
  ])("%s as Ctrl goes up: S is no press in the game", async (_, change) => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.S)]],
      menu: [10, allOf],
      dialog: [20, [bind(ok, Keys.S)]],
    });
    w.down("ControlLeft", "KeyS");
    await w.frame();
    await w.frame();
    change(w);
    w.up("ControlLeft");
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("Ctrl goes down for a menu that closes before the frame: Ctrl+S of the game does not start", async () => {
    const w = await openLevels({ game: [0, allOf], menu: [10, [bind(ok, Keys.ControlLeft)]] });
    w.down("KeyS");
    await w.frame();
    w.down("ControlLeft");
    w.player.deactivateContext("menu");
    expect(await w.frame(save)).toBe("---");
  });

  it("the menu that took Ctrl closes, and the AllOf of the game is broken: nothing throws", async () => {
    const broken: BindingEntry["interactions"][number] = JSON.parse('{ "_type": "allof" }');
    const game = bind(save, Keys.S, { interactions: [AllOf(Keys.ControlLeft), broken] });
    const w = await openLevels({ game: [0, [game]], menu: [10, [bind(ok, Keys.ControlLeft)]] });
    w.down("ControlLeft", "KeyS");
    await w.frame();
    w.player.deactivateContext("menu");
    expect(await w.frame(save)).toBe("---");
  });

  it("S comes back as another shortcut takes W: S is no press in the game", async () => {
    const alt = bind(ok, Keys.W, { interactions: [AllOf(Keys.AltLeft)] });
    const w = await openLevels({ game: [0, [bind(jump, wasd)]], menu: [10, [...allOf, alt]] });
    w.down("ControlLeft", "KeyS");
    await w.frame();
    w.up("ControlLeft");
    w.down("AltLeft", "KeyW");
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("Ctrl comes back while another menu has S: D is a press in the game", async () => {
    const game = bind(jump, wasd, { interactions: [AllOf(Keys.ControlLeft)] });
    const w = await openLevels({
      game: [0, [game]],
      hud: [10, [bind(save, Keys.S)]],
      menu: [10, [bind(ok, Keys.ControlLeft)]],
    });
    w.down("ControlLeft", "KeyS");
    await w.frame();
    w.player.deactivateContext("menu");
    await w.frame();
    w.down("KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("one action has three shortcuts: each one takes its key", async () => {
    const menu = [
      bind(ok, Keys.Enter),
      bind(ctrl, Keys.Q),
      bind(third, Keys.T),
      named(save, Keys.X, ok),
      named(save, Keys.Y, ctrl),
      named(save, Keys.Z, third),
    ];
    const game = [bind(ctrl, Keys.Z), bind(ok, Keys.Y)];
    const w = await openLevels({ game: [0, game], menu: [10, menu] });
    w.down("KeyQ", "KeyY");
    expect(await w.frame(ctrl, ok, save)).toBe("PJ- --- PJ-");
  });
});

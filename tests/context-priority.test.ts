/**
 * Ticket #98, rules 1 and 4: an active context takes the inputs that it binds from the contexts of
 * a lower priority. This file runs in two projects of vitest.config.ts: `unit`, and `scenes-off`,
 * where the build has no scene code.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite,
  Composite2D,
  DeadZone,
  defineAction,
  GamepadButtons,
  GamepadStick,
  Hold,
  Keys,
  MouseButton,
  MouseDelta,
  Release,
  Smooth,
  Tap,
} from "../src/index.js";
import type { BindingSource } from "../src/index.js";
import { closeLevels, openLevels, readButton } from "./fixtures/levels-world.js";

const jump = defineAction("CpJump", { type: "button" });
const ok = defineAction("CpOk", { type: "button" });
const save = defineAction("CpSave", { type: "button" });
const ctrl = defineAction("CpCtrl", { type: "button" });
const move = defineAction("CpMove", { type: "axis2d" });
const turn = defineAction("CpTurn", { type: "axis1d" });
const look = defineAction("CpLook", { type: "axis2d" });
const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
const arrows = Composite2D({
  up: Keys.ArrowUp,
  down: Keys.ArrowDown,
  left: Keys.ArrowLeft,
  right: Keys.ArrowRight,
});

const levels = (): Parameters<typeof openLevels>[0] => ({
  game: [0, [bind(jump, Keys.Enter)]],
  menu: [10, [bind(ok, Keys.Enter)]],
});

afterEach(closeLevels);

describe("#98 a context takes what it binds from a lower one", () => {
  it.each([
    ["key", Keys.Enter],
    ["mouse button", MouseButton.Left],
  ])("a %s", async (_, source) => {
    const w = await openLevels({ game: [0, [bind(jump, source)]], menu: [10, [bind(ok, source)]] });
    w.down(source);
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    w.up(source);
    expect(await w.frame(jump, ok)).toBe("--- --R");
    w.player.deactivateContext("menu");
    w.down(source);
    expect(await w.frame(jump, ok)).toBe("PJ- ---");
  });

  it("a press shorter than a frame", async () => {
    const w = await openLevels(levels());
    w.down("Enter");
    w.up("Enter");
    expect(await w.frame(jump, ok)).toBe("--- -JR");
  });

  it("a gamepad button", async () => {
    const { South } = GamepadButtons;
    const w = await openLevels({ game: [0, [bind(jump, South)]], menu: [10, [bind(ok, South)]] });
    w.press(South, true);
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
  });

  it("a stick, for an axis and for a button", async () => {
    const { Left } = GamepadStick;
    const w = await openLevels({
      game: [0, [bind(move, Left), bind(jump, Left)]],
      menu: [10, [bind(look, Left)]],
    });
    w.pad.axes[0] = 1;
    expect(await w.frame(jump)).toBe("---");
    expect(w.player.action(move).value).toEqual({ x: 0, y: 0 });
    expect(w.player.action(move).rawValue).toEqual({ x: 0, y: 0 });
    expect(w.player.action(look).value.x).toBeGreaterThan(0);
  });

  it("one axis of a stick: the game still reads the other one", async () => {
    const { Left, LeftX } = GamepadStick;
    const w = await openLevels({ game: [0, [bind(move, Left)]], menu: [10, [bind(turn, LeftX)]] });
    w.pad.axes.splice(0, 2, 1, 1);
    await w.frame();
    const { x, y } = w.player.action(move).value;
    expect([x, y > 0]).toEqual([0, true]);
  });

  it("one key of a composite: Move still answers to A, S, D and to the arrows", async () => {
    const w = await openLevels({
      game: [0, [bind(move, wasd), bind(move, arrows)]],
      menu: [10, [bind(ok, Keys.W)]],
    });
    const seen: Record<string, { x: number; y: number }> = {};
    for (const key of ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft"]) {
      w.down(key);
      await w.frame();
      seen[key] = w.player.action(move).value;
      w.up(key);
    }
    const { KeyW: none, ArrowUp: up, KeyS: back, KeyA: left, KeyD: right, ArrowLeft: also } = seen;
    expect(none).toEqual({ x: 0, y: 0 });
    expect([Math.abs(up?.y ?? 0), Math.abs(back?.y ?? 0)]).toEqual([1, 1]);
    expect([left?.x, right?.x, also?.x]).toEqual([-1, 1, -1]);
  });

  it("one key of a two-key axis", async () => {
    const w = await openLevels({
      game: [0, [bind(turn, Composite({ negative: Keys.A, positive: Keys.D }))]],
      menu: [10, [bind(ok, Keys.D)]],
    });
    w.down("KeyD");
    await w.frame();
    expect(w.player.action(turn).value).toBe(0);
    w.down("KeyA");
    await w.frame();
    expect(w.player.action(turn).value).toBe(-1);
  });

  it("not with the same priority, and not in one context: both actions answer", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.Enter), bind(save, Keys.Enter)]],
      hud: [0, [bind(ok, Keys.Enter)]],
      menu: [10, [bind(ctrl, Keys.X)]],
    });
    w.down("Enter");
    expect(await w.frame(jump, save, ok)).toBe("PJ- PJ- PJ-");
  });

  it("and leaves it the other keys: one action with two keys in two contexts answers to both", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.Space)]],
      menu: [10, [bind(jump, Keys.Enter)]],
    });
    const seen: string[] = [];
    for (const key of ["Space", "Enter"]) {
      w.down(key);
      seen.push(await w.frame(jump));
      w.up(key);
      await w.frame();
    }
    expect(seen).toEqual(["PJ-", "PJ-"]);
  });

  it("not when it is not active", async () => {
    const w = await openLevels(levels(), ["game"]);
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("PJ- ---");
  });

  it("the highest one of three takes the key, and gives it back to the second", async () => {
    const w = await openLevels({ ...levels(), dialog: [20, [bind(save, Keys.Enter)]] });
    w.down("Enter");
    expect(await w.frame(jump, ok, save)).toBe("--- --- PJ-");
    w.up("Enter");
    await w.frame();
    w.player.deactivateContext("dialog");
    w.down("Enter");
    expect(await w.frame(jump, ok, save)).toBe("--- PJ- ---");
  });

  it("the key that rebind() gives it, and gives back the old one", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.Enter), bind(save, Keys.X)]],
      menu: [10, [bind(ok, Keys.Enter)]],
    });
    w.player.rebind(ok, 0, Keys.X);
    w.down("Enter", "KeyX");
    expect(await w.frame(jump, save, ok)).toBe("PJ- --- PJ-");
    w.up("Enter", "KeyX");
    await w.frame();
    w.player.resetBindings();
    w.down("Enter", "KeyX");
    expect(await w.frame(jump, save, ok)).toBe("--- PJ- PJ-");
  });

  it("the saved key of a player, from the first frame", async () => {
    const w = await openLevels({
      game: [0, [bind(save, Keys.X)]],
      menu: [10, [bind(ok, Keys.Enter)]],
    });
    w.player.rebind(ok, 0, Keys.X);
    const saved = w.player.exportBindings();
    w.player.resetBindings();
    w.player.importBindings(saved);
    w.down("KeyX");
    expect(await w.frame(save, ok)).toBe("--- PJ-");
  });

  it("one gamepad button of a saved composite", async () => {
    const dpad = '{ "_type": "composite2d", "up": 12, "down": 13, "left": 14, "right": 15 }';
    const saved: BindingSource = JSON.parse(dpad);
    const { DPadLeft, DPadRight } = GamepadButtons;
    const w = await openLevels({
      game: [0, [bind(move, wasd)]],
      menu: [10, [bind(ok, DPadLeft)]],
    });
    w.player.rebind(move, 0, saved);
    w.press(DPadRight, true);
    await w.frame();
    expect(w.player.action(move).value.x).toBe(1);
    w.press(DPadRight, false);
    w.press(DPadLeft, true);
    await w.frame();
    expect(w.player.action(move).value.x).toBe(0);
  });

  it("for one player only", async () => {
    const w = await openLevels(levels(), ["game"], 2);
    w.player.activateContext("menu");
    const other = w.input.player(1);
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    expect(readButton(other, jump)).toBe("PJ-");
  });
});

describe("#98 AllOf and ChordedWith are conditions", () => {
  const allOf = [bind(save, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] })];
  const chord = [
    bind(ok, Keys.ControlLeft, { interactions: [AllOf(Keys.ControlLeft)] }),
    bind(save, Keys.S, { interactions: [ChordedWith(ok, "isPressed")] }),
  ];

  it.each([
    ["AllOf", allOf],
    ["ChordedWith", chord],
  ])("%s: with no Ctrl, S of the menu stays with the game", async (_, menu) => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.S)]], menu: [10, menu] });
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

  it("Hold is no condition: its key is taken at once", async () => {
    const held = bind(ok, Keys.Enter, { interactions: [Hold({ holdTime: 10 })] });
    const w = await openLevels({ game: [0, [bind(jump, Keys.Enter)]], menu: [10, [held]] });
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("--- ---");
  });
});

describe("#98 a key that is held when a context takes it, or gives it back", () => {
  it("the menu opens: the game reads its release once, and the menu does not start", async () => {
    const w = await openLevels(levels(), ["game"]);
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("PJ- ---");
    w.player.activateContext("menu");
    expect(await w.frame(jump, ok)).toBe("--R ---");
    expect(await w.frame(jump, ok)).toBe("--- ---");
    w.up("Enter");
    expect(await w.frame(jump, ok)).toBe("--- ---");
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
  });

  it.each([
    ["Tap", Tap()],
    ["Release", Release()],
  ])("the menu opens: a %s of the game does not start", async (_, interaction) => {
    const game = [bind(jump, Keys.Enter, { interactions: [interaction] })];
    const w = await openLevels({ ...levels(), game: [0, game] }, ["game"]);
    w.down("Enter");
    await w.frame();
    w.player.activateContext("menu");
    const seen = [await w.frame(jump), await w.frame(jump)];
    w.up("Enter");
    seen.push(await w.frame(jump));
    expect(seen.filter((read) => read.includes("J"))).toEqual([]);
    w.player.deactivateContext("menu");
    w.down("Enter");
    await w.frame();
    w.up("Enter");
    expect(await w.frame(jump)).toContain("J");
  });

  it.each([
    ["Tap", Tap()],
    ["Release", Release()],
  ])("a key released as the menu opens: a %s of the game does not start", async (_, how) => {
    const game = [bind(jump, Keys.Enter, { interactions: [how] })];
    const w = await openLevels({ ...levels(), game: [0, game] }, ["game"]);
    w.down("Enter");
    await w.frame();
    w.player.activateContext("menu");
    w.up("Enter");
    expect([await w.frame(jump), await w.frame(jump)].join()).not.toContain("J");
  });

  it.each([
    ["Tap", Tap()],
    ["Release", Release()],
  ])("the menu takes the only key held of a composite: its %s does not start", async (_, how) => {
    const game = [bind(jump, wasd, { interactions: [how] })];
    const w = await openLevels({ game: [0, game], menu: [10, [bind(ok, Keys.W)]] }, ["game"]);
    w.down("KeyW");
    await w.frame();
    w.player.activateContext("menu");
    expect([await w.frame(jump), await w.frame(jump)].join()).not.toContain("J");
  });

  it("another context opens while the menu has the key: the other keys of the game still act", async () => {
    const w = await openLevels(
      {
        game: [0, [bind(jump, wasd)]],
        hud: [0, [bind(save, Keys.X)]],
        menu: [10, [bind(ok, Keys.W)]],
      },
      ["game", "menu"],
    );
    w.down("KeyW");
    await w.frame();
    w.player.activateContext("hud");
    w.down("KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("the menu closes before the frame that sees the key: it is no press in the game", async () => {
    const w = await openLevels(levels());
    await w.frame();
    w.down("Enter");
    w.player.deactivateContext("menu");
    expect(await w.frame(jump)).toBe("---");
  });

  it("the menu closes with a stick held: no press in the game before the release", async () => {
    const { Left } = GamepadStick;
    const w = await openLevels({ game: [0, [bind(jump, Left)]], menu: [10, [bind(ok, Left)]] });
    w.pad.axes[0] = 1;
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    w.player.deactivateContext("menu");
    expect(await w.frame(jump)).toBe("---");
    w.pad.axes[0] = 0;
    await w.frame();
    w.pad.axes[0] = 1;
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it.each([
    ["Tap", Tap()],
    ["Release", Release()],
  ])("the menu holds one key of a composite: a %s with another key starts", async (_, how) => {
    const game = [bind(jump, wasd, { interactions: [how] })];
    const w = await openLevels({ game: [0, game], menu: [10, [bind(ok, Keys.W)]] });
    w.down("KeyW");
    await w.frame();
    w.down("KeyD");
    await w.frame();
    w.up("KeyD");
    expect(await w.frame(jump)).toContain("J");
  });

  it("the menu takes one key in the frame where another one goes down: the action starts", async () => {
    const w = await openLevels({ game: [0, [bind(jump, wasd)]], menu: [10, [bind(ok, Keys.W)]] }, [
      "game",
    ]);
    await w.frame();
    w.player.activateContext("menu");
    w.down("KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("one of two menus closes: its key acts in the game while the key of the other is held", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, wasd)]],
      menu: [10, [bind(ok, Keys.W)]],
      shop: [10, [bind(save, Keys.D)]],
    });
    w.down("KeyW");
    await w.frame();
    w.player.deactivateContext("shop");
    w.down("KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it.each([0, 1])(
    "the menu closes while the mouse moves: no press in the game (axis %s)",
    async (axis) => {
      const by = [axis === 0 ? 5 : 0, axis === 1 ? 5 : 0] as const;
      const w = await openLevels({
        game: [0, [bind(jump, MouseDelta())]],
        menu: [10, [bind(look, MouseDelta())]],
      });
      w.moveMouse(...by);
      await w.frame();
      w.player.deactivateContext("menu");
      w.moveMouse(...by);
      expect(await w.frame(jump)).toBe("---");
    },
  );

  it("the menu closes on two opposite keys: the one left is no press in the game", async () => {
    const w = await openLevels({ game: [0, [bind(jump, wasd)]], menu: [10, [bind(look, wasd)]] });
    w.down("KeyA", "KeyD");
    await w.frame();
    w.player.deactivateContext("menu");
    await w.frame();
    w.up("KeyA");
    expect(await w.frame(jump)).toBe("---");
  });

  it("the menu closes on S, then Ctrl goes down: Ctrl+S of the game waits for S", async () => {
    const shortcut = bind(save, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] });
    const w = await openLevels({ game: [0, [shortcut]], menu: [10, [bind(ok, Keys.S)]] });
    w.down("KeyS");
    await w.frame();
    w.player.deactivateContext("menu");
    await w.frame();
    w.down("ControlLeft");
    expect(await w.frame(save)).toBe("---");
  });

  it("the menu closes: no press in the game before the release", async () => {
    const w = await openLevels(levels());
    w.down("Enter");
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    w.player.deactivateContext("menu");
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up("Enter");
    expect(await w.frame(jump)).toBe("---");
    w.down("Enter");
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("the same action on the same key in both: the menu closes, and it is no second press", async () => {
    const w = await openLevels({
      game: [0, [bind(ok, Keys.Enter)]],
      menu: [10, [bind(ok, Keys.Enter)]],
    });
    w.down("Enter");
    expect(await w.frame(ok)).toBe("PJ-");
    w.player.deactivateContext("menu");
    const seen = [await w.frame(ok), await w.frame(ok)];
    w.up("Enter");
    seen.push(await w.frame(ok));
    expect(seen.filter((read) => read.includes("J"))).toEqual([]);
    w.down("Enter");
    expect(await w.frame(ok)).toBe("PJ-");
  });

  it("another key holds the action: it goes on when the menu takes one, and gives it back", async () => {
    const pad = [bind(jump, wasd)];
    const w = await openLevels({ game: [0, pad], menu: [10, [bind(ok, Keys.W)]] }, ["game"]);
    w.down("KeyW", "KeyD");
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.activateContext("menu");
    expect(await w.frame(jump)).toBe("P--");
    w.player.deactivateContext("menu");
    expect(await w.frame(jump)).toBe("P--");
  });

  it("an axis comes back at once", async () => {
    const w = await openLevels({ game: [0, [bind(move, wasd)]], menu: [10, [bind(ok, Keys.D)]] });
    w.down("KeyD");
    await w.frame();
    expect(w.player.action(move).value.x).toBe(0);
    w.player.deactivateContext("menu");
    await w.frame();
    expect(w.player.action(move).value.x).toBe(1);
  });

  it("an axis reads a key that no frame saw when the menu closes", async () => {
    const w = await openLevels({ game: [0, [bind(move, wasd)]], menu: [10, [bind(ok, Keys.D)]] });
    await w.frame();
    w.down("KeyD");
    w.player.deactivateContext("menu");
    await w.frame();
    expect(w.player.action(move).value.x).toBe(1);
  });

  it("a key let go under the menu leaves no tail on a smooth axis when the menu closes", async () => {
    const smooth = bind(move, wasd, { processors: [Smooth(0.1)] });
    const w = await openLevels({ game: [0, [smooth]], menu: [10, [bind(look, wasd)]] }, ["game"]);
    w.down("KeyD");
    for (let i = 0; i < 20; i += 1) await w.frame();
    w.player.activateContext("menu");
    await w.frame();
    w.up("KeyD");
    await w.frame();
    w.player.deactivateContext("menu");
    await w.frame();
    expect(w.player.action(move).value.x).toBe(0);
  });

  it("a smooth button is not charged by the axis that the menu took", async () => {
    const processors = [Smooth(0.5), DeadZone(0.2)];
    const stick = bind(jump, GamepadStick.Left, { processors });
    const menu = [bind(turn, GamepadStick.LeftX)];
    const w = await openLevels({ game: [0, [stick]], menu: [10, menu] });
    w.pad.axes[0] = 1;
    const seen = new Set<string>();
    for (let i = 0; i < 6; i += 1) seen.add(await w.frame(jump));
    expect([...seen]).toEqual(["---"]);
  });

  it("a smooth axis has no tail of what was taken", async () => {
    const smooth = bind(move, wasd, { processors: [Smooth(0.5)] });
    const w = await openLevels({ game: [0, [smooth]], menu: [10, [bind(look, wasd)]] }, ["game"]);
    w.down("KeyD");
    await w.frame();
    expect(w.player.action(move).value.x).toBeGreaterThan(0);
    w.player.activateContext("menu");
    await w.frame();
    expect(w.player.action(move).value.x).toBe(0);
  });
});

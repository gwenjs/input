/**
 * Ticket #124: a key that is held while the bindings are reset or loaded is no press of the action
 * that gets it. Real engine, real input plugin, DOM events and a gamepad.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  Composite,
  DeadZone,
  defineAction,
  GamepadButtons,
  GamepadStick,
  Hold,
  Keys,
  MouseButton,
  Repeat,
  Smooth,
  Toggle,
  VirtualButton,
} from "../src/index.js";
import type { ActionRef, BindingEntry, BindingSource, BindingsSnapshot } from "../src/index.js";
import { closeLevels, type Level, openLevels, readButton } from "./fixtures/levels-world.js";
import { A, touchEvent } from "./fixtures/touch-world.js";

afterEach(closeLevels);

const jump = defineAction("Jump", { type: "button" });
const fire = defineAction("Fire", { type: "button" });
const ok = defineAction("Ok", { type: "button" });
const walk = defineAction("Walk", { type: "axis1d" });

/** The file of a player: each action on this source, in the context `game` if none is given. */
const saved = (
  ...keys: [
    action: ActionRef<"button" | "axis1d">,
    newBinding: BindingSource,
    at?: number,
    context?: string,
  ][]
) =>
  ({
    version: 2,
    player: 0,
    overrides: keys.map(([{ name }, newBinding, bindingIndex = 0, context = "game"]) => ({
      actionId: name,
      context,
      bindingIndex,
      newBinding,
    })),
  }) satisfies BindingsSnapshot;

/** A game with these bindings, and a profile `kept` that changes no key. */
const open = (...bindings: BindingEntry[]) =>
  openLevels({ game: [0, bindings] }, ["game"], 1, { accessibilityProfiles: { kept: saved() } });
type World = Awaited<ReturnType<typeof open>>;

/** Each call that puts the declared keys back in use. */
const CALLS: [name: string, call: (w: World) => void][] = [
  ["resetBinding()", (w) => w.player.resetBinding(jump, 0)],
  ["resetBindings()", (w) => w.player.resetBindings()],
  ["importBindings()", (w) => void w.player.importBindings(saved())],
  ["activateAccessibilityProfile()", (w) => w.player.activateAccessibilityProfile("kept")],
];

describe("#124 a button action that gets a held key", () => {
  it.each(CALLS)("%s: reads rest until the key is released once", async (_, call) => {
    const w = await open(bind(jump, Keys.Space));
    w.player.rebind(jump, 0, Keys.Enter);
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("---");
    call(w);
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.Space);
    expect(await w.frame(jump)).toBe("---");
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it.each<[string, BindingSource, (w: World, down: boolean) => void]>([
    ["mouse button", MouseButton.Left, (w, down) => (down ? w.down : w.up)(MouseButton.Left)],
    ["gamepad button", GamepadButtons.South, (w, down) => w.press(0, down)],
    ["stick", GamepadStick.Left, (w, down) => void (w.pad.axes[0] = down ? 1 : 0)],
    [
      "key of a composite",
      Composite({ negative: Keys.A, positive: Keys.D }),
      (w, down) => (down ? w.down : w.up)(Keys.D),
    ],
  ])("the same for a %s", async (_, source, hold) => {
    const w = await open(bind(jump, source));
    w.player.rebind(jump, 0, Keys.Enter);
    hold(w, true);
    expect(await w.frame(jump)).toBe("---");
    w.player.resetBindings();
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    hold(w, false);
    expect(await w.frame(jump)).toBe("---");
    hold(w, true);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("the same for a key of the loaded file", async () => {
    const w = await open(bind(jump, Keys.Space));
    w.down(Keys.X);
    await w.frame();
    w.player.importBindings(saved([jump, Keys.X]));
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.X);
    await w.frame();
    w.down(Keys.X);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it.each([
    ["still down", false],
    ["already up", true],
  ])("a press that no frame saw counts as held: %s", async (_, up) => {
    const w = await open(bind(jump, Keys.Space));
    w.player.rebind(jump, 0, Keys.Enter);
    await w.frame();
    w.down(Keys.Space);
    if (up) w.up(Keys.Space);
    w.player.resetBindings();
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.Space);
    await w.frame();
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("two actions exchange their keys: the held one starts neither", async () => {
    const w = await open(bind(jump, Keys.Space), bind(fire, Keys.Enter));
    w.down(Keys.Space);
    expect(await w.frame(jump, fire)).toBe("PJ- ---");
    w.player.importBindings(saved([jump, Keys.Enter], [fire, Keys.Space]));
    const [first = "", second] = [await w.frame(jump, fire), await w.frame(jump, fire)];
    expect(first.split(" ")[1]).toBe("---");
    expect(second).toBe("--- ---");
  });

  it("a menu that has the key closes: it is no press before the release", async () => {
    const w = await openLevels({
      game: [0, [bind(jump, Keys.Space)]],
      menu: [10, [bind(ok, Keys.Space)]],
    });
    w.player.rebind(jump, 0, Keys.Enter);
    w.down(Keys.Space);
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    w.player.resetBinding(jump, 0);
    expect(await w.frame(jump, ok)).toBe("--- P--");
    w.player.deactivateContext("menu");
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("the menu loses the key that the game keeps, in one file: it is no press before the release", async () => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.X)]], menu: [10, [bind(ok, Keys.X)]] });
    w.player.importBindings(saved([jump, Keys.Space], [ok, Keys.Space, 0, "menu"]));
    w.down(Keys.Space);
    expect(await w.frame(jump, ok)).toBe("--- PJ-");
    // `Jump` keeps Space, in another object.
    w.player.importBindings(saved([jump, Keys.Space]));
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.Space);
    await w.frame();
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("the key goes from a closed context to an open one", async () => {
    const w = await openLevels(
      { game: [0, [bind(jump, Keys.Space)]], menu: [10, [bind(jump, Keys.Enter)]] },
      ["menu"],
    );
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("---");
    w.player.importBindings(saved([jump, Keys.X], [jump, Keys.Space, 0, "menu"]));
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("in an open context, when a closed one still has the same binding object", async () => {
    const shared = bind(jump, Keys.Space);
    const w = await openLevels({ game: [0, [shared]], car: [0, [shared]] }, ["game"]);
    w.player.rebind(jump, 0, Keys.Enter);
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("---");
    w.player.resetBindings();
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.Space);
    expect(await w.frame(jump)).toBe("---");
  });

  it("a press of a button on the screen that no frame saw", async () => {
    const virtualButtons = [{ id: "fire", label: "Fire", position: { x: 50, y: 50 } }];
    const touch = { forceVirtualControls: true, virtualButtons };
    const levels: Record<string, Level> = { game: [0, [bind(jump, VirtualButton("fire"))]] };
    const w = await openLevels(levels, ["game"], 1, { touch });
    w.player.rebind(jump, 0, Keys.Enter);
    await w.frame();
    const button = document.getElementById("gwen-input-overlay")?.children[0];
    button?.dispatchEvent(touchEvent("touchstart", [A], [A]));
    w.player.resetBindings();
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    button?.dispatchEvent(touchEvent("touchend", [A], []));
    await w.frame();
    button?.dispatchEvent(touchEvent("touchstart", [A], [A]));
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it.each<[string, (w: World) => void]>([
    ["resetBindings()", (w) => w.player.resetBindings()],
    ["importBindings()", (w) => void w.player.importBindings(saved([ok, Keys.X, 0, "menu"]))],
    ["the menu closes", (w) => w.player.deactivateContext("menu")],
  ])("a press on the screen that no frame saw, given back by a menu: %s", async (_, call) => {
    const virtualButtons = [{ id: "fire", label: "Fire", position: { x: 50, y: 50 } }];
    const touch = { forceVirtualControls: true, virtualButtons };
    const w = await openLevels(
      {
        game: [0, [bind(jump, VirtualButton("fire"))]],
        menu: [10, [bind(ok, Keys.Enter)]],
      },
      ["game", "menu"],
      1,
      { touch },
    );
    w.player.rebind(ok, 0, VirtualButton("fire"));
    await w.frame();
    const button = document.getElementById("gwen-input-overlay")?.children[0];
    button?.dispatchEvent(touchEvent("touchstart", [A], [A]));
    call(w);
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    button?.dispatchEvent(touchEvent("touchend", [A], []));
    await w.frame();
    button?.dispatchEvent(touchEvent("touchstart", [A], [A]));
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("a stick goes to a binding with a smaller dead zone", async () => {
    const zone = (threshold: number) => ({ processors: [DeadZone(threshold)] });
    const w = await open(
      bind(jump, GamepadStick.Left, zone(0.9)),
      bind(jump, GamepadStick.Right, zone(0.2)),
    );
    w.pad.axes[0] = 0.6;
    expect(await w.frame(jump)).toBe("---");
    w.player.importBindings(saved([jump, GamepadStick.Right, 0], [jump, GamepadStick.Left, 1]));
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("the key goes from a binding with a Toggle to one with none", async () => {
    const w = await open(
      bind(jump, Keys.Space, { interactions: [Toggle()] }),
      bind(jump, Keys.Enter),
    );
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(saved([jump, Keys.Enter, 0], [jump, Keys.Space, 1]));
    await w.frame();
    expect(await w.frame(jump)).toBe("---");
  });

  it("a smooth axis has no tail of the last time its first key was used", async () => {
    const smooth = { processors: [Smooth(0.5)] };
    const w = await open(bind(walk, Composite({ negative: Keys.A, positive: Keys.D }), smooth));
    w.down(Keys.D);
    for (let i = 0; i < 5; i++) await w.frame();
    expect(w.player.action(walk).value).toBeGreaterThan(0);
    w.player.rebind(walk, 0, Composite({ negative: Keys.J, positive: Keys.L }));
    w.up(Keys.D);
    await w.frame();
    w.player.resetBindings();
    await w.frame();
    expect(w.player.action(walk).value).toBe(0);
  });

  it("a Toggle that was on before rebind() is off with its first key", async () => {
    const w = await open(bind(jump, Keys.Space, { interactions: [Toggle()] }));
    w.down(Keys.Space);
    await w.frame();
    w.up(Keys.Space);
    expect(await w.frame(jump)).toBe("P--");
    w.player.rebind(jump, 0, Keys.Enter);
    expect((await w.frame(jump)).slice(0, 2)).toBe("--");
    w.player.resetBindings();
    expect((await w.frame(jump)).slice(0, 2)).toBe("--");
  });

  it("an axis reads its value at once", async () => {
    const w = await open(bind(walk, Composite({ negative: Keys.A, positive: Keys.D })));
    w.player.rebind(walk, 0, Composite({ negative: Keys.J, positive: Keys.L }));
    w.down(Keys.D);
    await w.frame();
    expect(w.player.action(walk).value).toBe(0);
    w.player.resetBindings();
    await w.frame();
    expect(w.player.action(walk).value).toBe(1);
  });

  it("a player joins with a button, then loads its keys: nothing starts", async () => {
    const bindings = [bind(jump, GamepadButtons.South), bind(fire, GamepadButtons.East)];
    const w = await openLevels({ game: [0, bindings] }, ["game"], 2);
    const joined = w.input.player(1);
    joined.assignDevice("gamepad", 3);
    w.press(0, true);
    await w.frame();
    joined.assignDevice("gamepad", 0);
    // `Jump` keeps its button, and `Fire` gets the same one.
    joined.importBindings(saved([fire, GamepadButtons.South]));
    const read = async () => {
      await w.frame();
      return `${readButton(joined, jump)} ${readButton(joined, fire)}`;
    };
    expect([await read(), await read()]).toEqual(["--- ---", "--- ---"]);
    w.press(0, false);
    expect(await read()).toBe("--- ---");
    w.press(0, true);
    expect(await read()).toBe("PJ- PJ-");
  });
});

describe("#124 a binding that the call does not change goes on", () => {
  it.each(CALLS)("%s: its key is held, with no second press", async (_, call) => {
    const w = await open(bind(jump, Keys.Enter), bind(fire, Keys.Space));
    w.player.rebind(jump, 0, Keys.X);
    w.down(Keys.Space);
    expect(await w.frame(fire)).toBe("PJ-");
    call(w);
    expect(await w.frame(fire)).toBe("P--");
    w.up(Keys.Space);
    expect(await w.frame(fire)).toBe("--R");
  });

  it("the file that the player already has is loaded again", async () => {
    const w = await open(bind(jump, Keys.Space));
    w.player.importBindings(saved([jump, Keys.X]));
    w.down(Keys.X);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(w.player.exportBindings());
    expect(await w.frame(jump)).toBe("P--");
    w.up(Keys.X);
    expect(await w.frame(jump)).toBe("--R");
  });

  it("the key chosen with rebind() is the declared one", async () => {
    const w = await open(bind(jump, Keys.Space));
    w.player.rebind(jump, 0, Keys.Space);
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.resetBindings();
    expect(await w.frame(jump)).toBe("P--");
  });

  it("the held key goes from one binding of the action to the other", async () => {
    const w = await open(bind(jump, Keys.Space), bind(jump, Keys.Enter));
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(saved([jump, Keys.Enter, 0], [jump, Keys.Space, 1]));
    expect(await w.frame(jump)).toBe("P--");
  });

  it("a Hold keeps the time before, and a Toggle stays on", async () => {
    const w = await open(
      bind(jump, Keys.Space, { interactions: [Hold({ holdTime: 0.1 })] }),
      bind(fire, Keys.F, { interactions: [Toggle()] }),
    );
    const file = saved([jump, Keys.X], [fire, Keys.G]);
    w.player.importBindings(file);
    w.down(Keys.X, Keys.G);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) seen.push(await w.frame(jump, fire));
    w.player.importBindings(file);
    for (let i = 0; i < 4; i++) seen.push(await w.frame(jump, fire));
    expect(seen.map((read) => read.slice(4))).toEqual(["PJ-", ...Array(7).fill("P--")]);
    // 0.1 s is 6 frames.
    expect(seen.findIndex((read) => read.startsWith("P"))).toBeLessThan(7);
    expect(seen.findIndex((read) => read.startsWith("P"))).toBeGreaterThan(3);
  });

  it("a key that rebind() locked still waits for its release", async () => {
    const w = await open(bind(jump, Keys.Space));
    w.down(Keys.X);
    await w.frame();
    w.player.rebind(jump, 0, Keys.X);
    expect(await w.frame(jump)).toBe("---");
    w.player.importBindings(w.player.exportBindings());
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.up(Keys.X);
    await w.frame();
    w.down(Keys.X);
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("a stick that waits for its release still waits", async () => {
    const w = await open(bind(jump, Keys.Space));
    w.pad.axes[0] = 1;
    await w.frame();
    w.player.importBindings(saved([jump, GamepadStick.Left]));
    expect(await w.frame(jump)).toBe("---");
    w.player.importBindings(w.player.exportBindings());
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
    w.pad.axes[0] = 0;
    await w.frame();
    w.pad.axes[0] = 1;
    expect(await w.frame(jump)).toBe("PJ-");
  });

  it("a second binding gets the same key: a Hold does not count twice as fast", async () => {
    const hold = { interactions: [Hold({ holdTime: 0.2 })] };
    const w = await open(bind(jump, Keys.Space, hold), bind(jump, Keys.Enter, hold));
    w.down(Keys.Space);
    await w.frame();
    w.player.importBindings(saved([jump, Keys.Space, 1]));
    const seen: string[] = [];
    for (let i = 0; i < 15; i++) seen.push(await w.frame(jump));
    // 0.2 s is 12 frames, and one is over.
    expect(seen.findIndex((read) => read.startsWith("P"))).toBeGreaterThan(9);
    expect(seen.at(-1)).toBe("P--");
  });

  /** How many times `Jump` starts in one second. */
  const startsOf = async (w: World): Promise<number> => {
    let starts = 0;
    for (let i = 0; i < 60; i++) if ((await w.frame(jump)).includes("J")) starts += 1;
    return starts;
  };
  const repeat = { interactions: [Repeat({ interval: 0.1 })] };

  it("two bindings on one key are loaded again: a Repeat keeps its rhythm", async () => {
    const w = await open(bind(jump, Keys.Space, repeat), bind(jump, Keys.Enter, repeat));
    const file = saved([jump, Keys.X, 0], [jump, Keys.X, 1]);
    w.player.importBindings(file);
    w.down(Keys.X);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(file);
    expect(await w.frame(jump)).toBe("P--");
    expect(await startsOf(w)).toBeGreaterThan(8);
  });

  it("two bindings ignore a short press that no frame saw, loaded once or twice", async () => {
    const w = await open(bind(jump, Keys.Space), bind(jump, Keys.Enter));
    const file = saved([jump, Keys.X, 0], [jump, Keys.X, 1]);
    w.down(Keys.X);
    w.up(Keys.X);
    w.player.importBindings(file);
    w.player.importBindings(file);
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["---", "---"]);
  });

  it("the binding object of a closed context does not share its Repeat with the loaded one", async () => {
    const shared = bind(jump, Keys.Space, repeat);
    const w = await openLevels({ game: [0, [shared]], car: [0, [shared]] }, ["game"]);
    await w.frame();
    w.player.importBindings(saved([jump, Keys.Space]));
    w.player.activateContext("car");
    w.down(Keys.Space);
    expect(await startsOf(w)).toBeGreaterThan(8);
  });

  it("a second binding gets the same key: the first one goes on", async () => {
    const w = await open(bind(jump, Keys.Space), bind(jump, Keys.Enter));
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(saved([jump, Keys.Space, 1]));
    expect([await w.frame(jump), await w.frame(jump)]).toEqual(["P--", "P--"]);
  });

  it("a composite is loaded with its fields in another order", async () => {
    const w = await open(bind(jump, Keys.Space));
    const { _type, negative, positive } = Composite({ negative: Keys.A, positive: Keys.D });
    w.player.importBindings(saved([jump, { _type, negative, positive }]));
    w.down(Keys.D);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.importBindings(saved([jump, { positive, negative, _type }]));
    expect(await w.frame(jump)).toBe("P--");
  });

  it("an interaction that is no JSON does not stop the load", async () => {
    const odd = bind(jump, Keys.Space, { interactions: [Repeat({ interval: 0.1 })] });
    // From JavaScript: the types refuse it.
    for (const each of odd.interactions) Object.assign(each, { delay: 1n });
    const w = await open(odd);
    w.player.importBindings(saved([jump, Keys.X]));
    expect(w.player.importBindings(saved([jump, Keys.X]))).toEqual([]);
  });

  it("a smooth axis goes on from its value", async () => {
    const smooth = { processors: [Smooth(0.5)] };
    const w = await open(bind(walk, Composite({ negative: Keys.A, positive: Keys.D }), smooth));
    const file = saved([walk, Composite({ negative: Keys.J, positive: Keys.L })]);
    w.player.importBindings(file);
    w.down(Keys.L);
    for (let i = 0; i < 5; i++) await w.frame();
    const { value } = w.player.action(walk);
    w.player.importBindings(file);
    await w.frame();
    expect(value).toBeGreaterThan(0);
    expect(w.player.action(walk).value).toBeGreaterThanOrEqual(value);
  });

  it("one binding object in two open contexts comes back in the second", async () => {
    const shared = bind(jump, Keys.Space);
    const w = await openLevels({ game: [0, [shared]], car: [0, [shared]] });
    w.player.rebind(jump, 1, Keys.Enter);
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.player.resetBindings();
    expect(await w.frame(jump)).toBe("P--");
  });

  const space = (context: string) => saved([jump, Keys.Space, 0, context]);
  const both = saved([jump, Keys.Space, 0, "game"], [jump, Keys.Space, 0, "car"]);
  const other = saved([jump, Keys.Space, 0, "game"], [jump, Keys.X, 0, "car"]);
  it.each<[string, first: string, before: BindingsSnapshot, after: BindingsSnapshot]>([
    ["its declared key is loaded", "game", saved(), space("game")],
    ["a file with it for both is reset", "game", both, saved()],
    ["a file with another key for the closed one is reset", "game", other, saved()],
    ["the same, with the closed one declared first", "car", other, saved()],
  ])(
    "one binding object in an open context and in a closed one: %s",
    async (_, first, before, after) => {
      const shared = bind(jump, Keys.Space);
      const [one, two]: [string, string] = first === "game" ? ["game", "car"] : ["car", "game"];
      const w = await openLevels({ [one]: [0, [shared]], [two]: [0, [shared]] }, ["game"]);
      w.player.importBindings(before);
      w.down(Keys.Space);
      expect(await w.frame(jump)).toBe("PJ-");
      w.player.importBindings(after);
      expect([await w.frame(jump), await w.frame(jump)]).toEqual(["P--", "P--"]);
      w.up(Keys.Space);
      expect(await w.frame(jump)).toBe("--R");
    },
  );

  it("the other player keeps its press", async () => {
    const w = await openLevels({ game: [0, [bind(jump, Keys.Space)]] }, ["game"], 2);
    w.down(Keys.Space);
    expect(await w.frame(jump)).toBe("PJ-");
    w.input.player(1).importBindings(saved([jump, Keys.X]));
    w.input.player(1).resetBindings();
    expect(await w.frame(jump)).toBe("P--");
  });
});

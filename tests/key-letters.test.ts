/**
 * Ticket #144: `getRemappableActions()` shows the letter that is on the key of the player, where the
 * browser can say it. Real engine and real input plugin. jsdom has no `navigator.keyboard`: each
 * test gives the one of a browser.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { bind, Composite2D, defineAction, Keys } from "../src/index.js";
import type { BindingSource } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

const act = defineAction("Act", { type: "button" });

/** Read in Chrome 159, on a Mac set to the French layout. */
const FRENCH = {
  KeyW: "z",
  KeyA: "q",
  KeyS: "s",
  KeyD: "d",
  KeyM: ",",
  Semicolon: "m",
  BracketLeft: "^",
  Digit1: "&",
  IntlBackslash: "@",
};

/** The browser has this `navigator.keyboard`. */
function giveKeyboard(value: unknown): void {
  Object.defineProperty(navigator, "keyboard", { value, configurable: true });
}
/** The keyboard of the player has these characters. */
const giveLayout = (layout: Readonly<Record<string, unknown>>): void =>
  giveKeyboard({ getLayoutMap: () => Promise.resolve(new Map(Object.entries(layout))) });

afterEach(async () => {
  Reflect.deleteProperty(navigator, "keyboard");
  await closeLevels();
});

/** Every promise that is settled has run what waits for it. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** A game with these sources. `names()` reads what its menu shows now. */
async function openGame(sources: readonly BindingSource[]) {
  const w = await openLevels({ game: [0, sources.map((source) => bind(act, source))] });
  const names = () =>
    w.player.getRemappableActions()[0]?.bindings.map((shown) => shown.displayName);
  return { engine: w.engine, names };
}
const openMenu = async (sources: readonly BindingSource[]) => (await openGame(sources)).names;

/** The browser answers each game when the test says so, in the order of the games. */
function giveSlowKeyboard() {
  type Layout = Map<string, string>;
  const asked: { resolve: (layout: Layout) => void; reject: (error: Error) => void }[] = [];
  giveKeyboard({
    getLayoutMap: () =>
      new Promise<Layout>((resolve, reject) => void asked.push({ resolve, reject })),
  });
  return asked;
}

describe("#144 the letter that is on the key of the player", () => {
  it("a French keyboard: the characters of its keys", async () => {
    giveLayout(FRENCH);
    const names = await openMenu([Keys.W, Keys.A, Keys.M, Keys.Semicolon, Keys.BracketLeft]);
    await settle();
    expect(names()).toEqual(["Z", "Q", ",", "M", "^"]);
  });

  it("each key of a composite", async () => {
    giveLayout(FRENCH);
    const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D });
    const names = await openMenu([wasd]);
    await settle();
    expect(names()).toEqual(["Z / S / Q / D"]);
  });

  it("a digit stays a digit, where the map says what it writes with no Shift", async () => {
    giveLayout(FRENCH);
    const names = await openMenu([Keys.Digit1, Keys.W]);
    await settle();
    // The player says "the key 1", not "the key &".
    expect(names()).toEqual(["1", "Z"]);
  });

  it("a key that is not in Keys, and one that the map does not have", async () => {
    giveLayout(FRENCH);
    const names = await openMenu(["IntlBackslash", "IntlRo", Keys.Space, Keys.ShiftLeft]);
    await settle();
    expect(names()).toEqual(["@", "IntlRo", "Space", "Left Shift"]);
  });

  it("a German keyboard: a letter whose capital is two letters stays as it is", async () => {
    giveLayout({ Minus: "ß", KeyI: "i", Semicolon: "ö" });
    const names = await openMenu([Keys.Minus, Keys.I, Keys.Semicolon]);
    await settle();
    expect(names()).toEqual(["ß", "I", "Ö"]);
  });

  it("a Belgian keyboard: the sign µ does not become a Greek letter that looks like M", async () => {
    giveLayout({ Backslash: "\u00b5", Semicolon: "m" });
    const names = await openMenu([Keys.Backslash, Keys.Semicolon]);
    await settle();
    expect(names()).toEqual(["\u00b5", "M"]);
  });

  it("a Turkish keyboard: its two letters I are not the same key", async () => {
    giveLayout({ KeyI: "ı", Quote: "i", Semicolon: "ş" });
    const names = await openMenu([Keys.I, Keys.Quote, Keys.Semicolon]);
    await settle();
    expect(names()).toEqual(["I", "İ", "Ş"]);
  });

  it("a menu opened before the browser answers: the names of a US keyboard, then the letters", async () => {
    const asked = giveSlowKeyboard();
    const names = await openMenu([Keys.W]);
    await settle();
    expect(names()).toEqual(["W"]);
    asked[0]?.resolve(new Map([["KeyW", "z"]]));
    await settle();
    expect(names()).toEqual(["Z"]);
  });

  it("a game stopped before the browser answers: the other game has its letters", async () => {
    const asked = giveSlowKeyboard();
    const stopped = await openGame([Keys.W]);
    const other = await openGame([Keys.W]);
    const told: unknown[] = [];
    for (const { engine } of [stopped, other]) engine.errors.on((error) => told.push(error));
    await stopped.engine.stop();
    asked[0]?.reject(new DOMException("not allowed", "SecurityError"));
    asked[1]?.resolve(new Map([["KeyW", "z"]]));
    await settle();
    expect(other.names()).toEqual(["Z"]);
    expect(told).toEqual([]);
  });

  it("two games on one page: each has the letters", async () => {
    giveLayout(FRENCH);
    const first = await openMenu([Keys.W]);
    const second = await openMenu([Keys.A]);
    await settle();
    expect([first(), second()]).toEqual([["Z"], ["Q"]]);
  });

  it("the browser is asked on its own keyboard object", async () => {
    giveKeyboard({
      layout: new Map([["KeyW", "z"]]),
      getLayoutMap(this: { layout: Map<string, string> }) {
        return Promise.resolve(this.layout);
      },
    });
    const names = await openMenu([Keys.W]);
    await settle();
    expect(names()).toEqual(["Z"]);
  });
});

describe("#144 a browser that does not say it: the names of a US keyboard, and no error", () => {
  const refuse = (): never => {
    throw new DOMException("not allowed", "SecurityError");
  };
  it.each<[string, unknown]>([
    ["no navigator.keyboard", undefined],
    ["null", null],
    ["no getLayoutMap()", {}],
    ["a promise that is rejected", { getLayoutMap: async () => refuse() }],
    ["a call that throws", { getLayoutMap: refuse }],
    ["an answer that is no map", { getLayoutMap: async () => null }],
    ["an answer with no get()", { getLayoutMap: async () => ({}) }],
    ["an answer with no values()", { getLayoutMap: async () => ({ get: () => "z" }) }],
    ["an empty map", { getLayoutMap: async () => new Map() }],
    [
      "values that are no text",
      {
        getLayoutMap: async () =>
          new Map<string, unknown>([
            ["KeyW", ""],
            ["Semicolon", 3],
          ]),
      },
    ],
  ])("%s", async (_case, keyboard) => {
    // An unhandled rejection fails the run.
    if (keyboard !== undefined) giveKeyboard(keyboard);
    const names = await openMenu([Keys.W, Keys.Semicolon]);
    await settle();
    expect(names()).toEqual(["W", ";"]);
  });

  it("a navigator.keyboard that throws when it is read", async () => {
    Object.defineProperty(navigator, "keyboard", { get: refuse, configurable: true });
    const names = await openMenu([Keys.W]);
    await settle();
    expect(names()).toEqual(["W"]);
  });

  it("an answer that is refused says nothing in the console nor in engine.errors", async () => {
    const said = [vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    try {
      const asked = giveSlowKeyboard();
      const { engine, names } = await openGame([Keys.W]);
      const told: unknown[] = [];
      engine.errors.on((error) => told.push(error));
      asked[0]?.reject(new DOMException("not allowed", "SecurityError"));
      await settle();
      expect(names()).toEqual(["W"]);
      expect([told, ...said.map((spy) => spy.mock.calls)]).toEqual([[], [], []]);
    } finally {
      for (const spy of said) spy.mockRestore();
    }
  });
});

/**
 * The key a player chose stays on the binding they changed (#99): when a context opens or closes,
 * and after an update of the game. Real engine, real plugin, DOM events.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { bind, defineAction, defineInputContext, GamepadStick, Keys } from "../src/index.js";
import type { BindingsSnapshot, InputContextDef } from "../src/index.js";
import { closeWorlds, frame, openWorld, read, type World } from "./fixtures/touch-world.js";

const Jump = defineAction("BnJump", { type: "button" });
const Run = defineAction("BnRun", { type: "button" });
const Move = defineAction("BnMove", { type: "axis1d" });

const context = (name: string, priority: number, bindings: InputContextDef["bindings"]) =>
  defineInputContext(name, { priority, bindings });
const game = context("game", 0, [bind(Run, Keys.R), bind(Jump, Keys.Space)]);
const menu = context("menu", 10, [bind(Jump, Keys.Enter)]);

const ALL = [Keys.Space, Keys.Enter, Keys.J, Keys.K];

afterEach(async () => {
  vi.restoreAllMocks();
  await closeWorlds();
});

/** A game of these contexts. Those of `closed` are not active. */
async function start(contexts: InputContextDef[], closed: string[] = [], config = {}) {
  const w = await openWorld({ target: window, contexts, config });
  const player = w.handle.engine.inject("input").player(0);
  for (const name of closed) player.deactivateContext(name);
  return { w, player };
}
const key = (type: string, code: string) =>
  window.dispatchEvent(Object.assign(new Event(type), { code }));
/** The keys that press `Jump`. */
async function jumps(w: World): Promise<string[]> {
  const seen: string[] = [];
  for (const code of ALL) {
    key("keydown", code);
    await frame(w);
    if (read(w, Jump).startsWith("P")) seen.push(code);
    key("keyup", code);
    await frame(w);
  }
  return seen;
}
const saved = (...overrides: BindingsSnapshot["overrides"]): BindingsSnapshot => ({
  version: 2,
  player: 0,
  overrides,
});
const inGame = { actionId: "BnJump", context: "game", bindingIndex: 0, newBinding: Keys.J };

describe("the key a player chose, when a context opens or closes", () => {
  it("chosen in the game: it answers with the menu open, and Enter keeps its place", async () => {
    const { w, player } = await start([game, menu], ["menu"]);
    expect(player.rebind(Jump, 0, Keys.J)).toBe(true);
    expect(await jumps(w)).toEqual([Keys.J]);
    player.activateContext("menu");
    expect(await jumps(w)).toEqual([Keys.Enter, Keys.J]);
  });

  it("chosen with the menu open: it answers with the menu closed", async () => {
    const { w, player } = await start([game, menu]);
    expect(player.rebind(Jump, 0, Keys.J)).toBe(true);
    expect(await jumps(w)).toEqual([Keys.Enter, Keys.J]);
    player.deactivateContext("menu");
    expect(await jumps(w)).toEqual([Keys.J]);
  });

  it("chosen for a context that is closed: it answers when the context opens", async () => {
    const { w, player } = await start([game, menu], ["menu"]);
    expect(player.rebind(Jump, 1, Keys.K)).toBe(true);
    expect(await jumps(w)).toEqual([Keys.Space]);
    player.activateContext("menu");
    expect(await jumps(w)).toEqual([Keys.Space, Keys.K]);
  });

  it("resetBinding() gives back the binding of its number, whatever contexts are active", async () => {
    const { w, player } = await start([game, menu]);
    player.rebind(Jump, 0, Keys.J);
    player.rebind(Jump, 1, Keys.K);
    player.deactivateContext("menu");
    player.resetBinding(Jump, 0);
    expect(await jumps(w)).toEqual([Keys.Space]);
    player.activateContext("menu");
    expect(await jumps(w)).toEqual([Keys.Space, Keys.K]);
  });

  it("one binding object in two contexts: only the one that was changed changes", async () => {
    const shared = bind(Jump, Keys.Space);
    const contexts = [context("one", 0, [shared]), context("two", 10, [shared])];
    const { w, player } = await start(contexts);
    player.rebind(Jump, 1, Keys.J);
    expect(await jumps(w)).toEqual([Keys.Space, Keys.J]);
    player.deactivateContext("two");
    expect(await jumps(w)).toEqual([Keys.Space]);
  });

  it("the number after the last one is refused", async () => {
    const { player } = await start([game, menu], ["menu"]);
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    expect([player.rebind(Jump, 1, Keys.J), player.rebind(Jump, 2, Keys.J)]).toEqual([true, false]);
    expect(warn.mock.calls.flat().join()).toContain(
      'bindingIndex 2 out of range for action "BnJump" (2 binding(s))',
    );
  });
});

describe("getRemappableActions()", () => {
  it("lists every binding with its number and its context, active or not", async () => {
    const { player } = await start([game, menu]);
    player.rebind(Jump, 1, Keys.K);
    const list = () => player.getRemappableActions().find(({ name }) => name === "BnJump");
    const both = [
      { index: 0, context: "game", source: "Space", isOverridden: false },
      { index: 1, context: "menu", source: "KeyK", isOverridden: true },
    ];
    expect(list()?.bindings).toMatchObject(both);
    player.deactivateContext("menu");
    expect(list()?.bindings).toMatchObject(both);
    player.deactivateContext("game");
    expect(list()?.bindings).toMatchObject(both);
  });
});

describe("a saved file", () => {
  it("holds the context and the place in it, and no other number", async () => {
    const { player } = await start([game, menu], ["menu"]);
    player.rebind(Jump, 0, Keys.J);
    player.rebind(Jump, 1, Keys.K);
    expect(player.exportBindings()).toEqual(
      saved(inGame, { ...inGame, context: "menu", newBinding: Keys.K }),
    );
  });

  it("made with the menu open is read with the menu closed", async () => {
    const first = await start([game, menu]);
    first.player.rebind(Jump, 0, Keys.J);
    const file = JSON.stringify(first.player.exportBindings());
    const { w, player } = await start([game, menu], ["menu"]);
    player.importBindings(JSON.parse(file));
    expect(await jumps(w)).toEqual([Keys.J]);
    player.activateContext("menu");
    expect(await jumps(w)).toEqual([Keys.Enter, Keys.J]);
  });

  it("keeps a key chosen for the second binding of a context on the second one", async () => {
    const two = context("two", 0, [
      bind(Jump, Keys.Space),
      bind(Run, Keys.R),
      bind(Jump, Keys.Enter),
    ]);
    const first = await start([menu, two], ["menu"]);
    first.player.rebind(Jump, 2, Keys.K);
    const file = JSON.stringify(first.player.exportBindings());
    const { w, player } = await start([two]);
    player.importBindings(JSON.parse(file));
    expect(await jumps(w)).toEqual([Keys.Space, Keys.K]);
  });

  it("names the context and the place of a source that cannot drive its action", async () => {
    const steer = context("car", 0, [bind(Move, Keys.D)]);
    const { player } = await start([context("boat", 0, [bind(Move, Keys.A)]), steer]);
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const change = { actionId: "BnMove", context: "car", bindingIndex: 0 };
    player.importBindings(saved({ ...change, newBinding: GamepadStick.Left }));
    expect(warn.mock.calls.flat().join()).toContain(
      'importBindings — binding 0 of action "BnMove" in context "car" not changed',
    );
  });

  it("keeps its keys after an update that adds a context before, and a binding of another action", async () => {
    const intro = context("intro", 5, [bind(Jump, Keys.Enter)]);
    const updated = context("game", 0, [bind(Move, Keys.D), ...game.bindings]);
    const { w, player } = await start([intro, updated]);
    player.importBindings(saved(inGame));
    expect(await jumps(w)).toEqual([Keys.Enter, Keys.J]);
  });

  it.each([
    ["a context", { context: "gone" }, 'no context "gone" with a binding 0 of "BnJump"'],
    ["a place", { bindingIndex: 1 }, 'no context "game" with a binding 1 of "BnJump"'],
    ["a place below 0", { bindingIndex: -1 }, 'no context "game" with a binding -1 of "BnJump"'],
  ])("that names %s the game does not have: the rest applies", async (_, change, why) => {
    const { w, player } = await start([game, menu]);
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const bad = { ...inGame, newBinding: Keys.K, ...change };
    player.importBindings(saved(bad, { ...inGame, context: "menu" }));
    expect(await jumps(w)).toEqual([Keys.Space, Keys.J]);
    expect(warn.mock.calls.flat().join()).toContain(why);
  });

  it("that does not say the context of a key: the rest applies", async () => {
    const { w, player } = await start([game, menu]);
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const file = JSON.stringify(saved({ ...inGame, newBinding: Keys.K }, inGame));
    player.importBindings(JSON.parse(file.replace('"context":"game",', "")));
    expect(await jumps(w)).toEqual([Keys.Enter, Keys.J]);
    expect(warn.mock.calls.flat().join()).toContain(
      'malformed override entry 0 of action "BnJump"',
    );
  });

  it("of version 1 changes nothing, and the warning says why", async () => {
    const { w, player } = await start([game, menu], ["menu"]);
    player.rebind(Jump, 0, Keys.K);
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const old = { ...saved(), version: 1, overrides: [{ ...inGame, context: undefined }] };
    player.importBindings(JSON.parse(JSON.stringify(old)));
    expect(await jumps(w)).toEqual([Keys.K]);
    expect(warn.mock.calls.flat().join()).toContain(
      "version 1 does not say the context of a binding",
    );
  });

  it("of version 1 at the start: the menu still takes its key from the game (#98)", async () => {
    vi.spyOn(console, "warn").mockReturnValue();
    const below = context("game", 0, [bind(Run, Keys.Enter)]);
    const { w } = await start([below, menu], [], { initialBindings: [{ ...saved(), version: 1 }] });
    key("keydown", Keys.Enter);
    await frame(w);
    expect([read(w, Run), read(w, Jump)]).toEqual(["---", "PT-"]);
  });

  it("is the form of `initialBindings` and of an accessibility profile", async () => {
    const config = {
      initialBindings: [saved(inGame)],
      accessibilityProfiles: { k: saved({ ...inGame, newBinding: Keys.K }) },
    };
    const { w, player } = await start([menu, game], ["menu"], config);
    expect(await jumps(w)).toEqual([Keys.J]);
    player.activateAccessibilityProfile("k");
    expect(await jumps(w)).toEqual([Keys.K]);
  });
});

it("an action of one context keeps the numbers of its list", async () => {
  const one = context("one", 0, [
    bind(Jump, Keys.Space),
    bind(Run, Keys.R),
    bind(Jump, Keys.Enter),
  ]);
  const { w, player } = await start([one, context("two", 10, [bind(Run, Keys.K)])]);
  player.rebind(Jump, 1, Keys.J);
  expect(await jumps(w)).toEqual([Keys.Space, Keys.J]);
});

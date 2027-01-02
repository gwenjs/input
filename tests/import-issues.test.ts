/**
 * Ticket #120: `importBindings()` returns what it left out of a file, and why. The same in a dev
 * build (project `unit`) and in a production build (`dev-off`). Real engine.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  Composite,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
} from "../src/index.js";
import type { BindingsSnapshot, InputPluginConfig, PlayerInput } from "../src/index.js";

const opened: RealEngineHandle[] = [];
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});
const warnings = (): number => vi.mocked(console.warn).mock.calls.length;

const jump = defineAction("Jump", { type: "button" });
const steer = defineAction("Steer", { type: "axis1d" });

async function start(given: Partial<InputPluginConfig> = {}): Promise<PlayerInput> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const bindings = [
    bind(jump, Keys.Space),
    bind(steer, Composite({ negative: Keys.A, positive: Keys.D })),
  ];
  const contexts = { play: defineInputContext("play", { priority: 0, bindings }) };
  await handle.engine.use(InputPlugin({ eventTarget: new EventTarget(), contexts, ...given }));
  return handle.engine.inject("input").player(0);
}

const at = { actionId: "Jump", context: "play", bindingIndex: 0 };
const good = { ...at, newBinding: Keys.K };
/** What the game reads from a file: `JSON.parse()` says nothing of its type. */
const read = (file: unknown): BindingsSnapshot => JSON.parse(JSON.stringify(file));
const file = (...overrides: unknown[]) => read({ version: 2, player: 0, overrides });

describe("#120 what importBindings() leaves out", () => {
  it("is nothing when all applies, and for a file with no entry", async () => {
    const player = await start();
    expect(player.importBindings(file(good))).toEqual([]);
    expect(player.importBindings(file())).toEqual([]);
    expect(player.importBindings(player.exportBindings())).toEqual([]);
    expect(warnings()).toBe(0);
  });

  const steering = { ...at, actionId: "Steer" };
  const none = { actionId: undefined, context: undefined, bindingIndex: undefined };
  it.each([
    [
      "an action",
      { ...good, actionId: "Gone" },
      { ...at, reason: "unknown-action", actionId: "Gone" },
    ],
    [
      "a context",
      { ...good, context: "gone" },
      { ...at, reason: "unknown-binding", context: "gone" },
    ],
    [
      "a place",
      { ...good, bindingIndex: 1 },
      { ...at, reason: "unknown-binding", bindingIndex: 1 },
    ],
    ["null for a source", { ...at, newBinding: null }, { ...at, reason: "unreadable-source" }],
    ["no source", at, { ...at, reason: "unreadable-source" }],
    [
      "null for the source of an axis",
      { ...steering, newBinding: null },
      { ...steering, reason: "unreadable-source" },
    ],
    [
      "a source of two axes",
      { ...steering, newBinding: GamepadStick.Left },
      { ...steering, reason: "wrong-axes" },
    ],
    [
      "no context",
      { ...good, context: undefined },
      { ...at, reason: "incomplete-entry", context: undefined },
    ],
    [
      "a place that is a text",
      { ...good, bindingIndex: "0" },
      { ...at, reason: "incomplete-entry", bindingIndex: undefined },
    ],
    [
      "an action that is a number",
      { ...good, actionId: 5 },
      { ...at, reason: "incomplete-entry", actionId: undefined },
    ],
    [
      "a context that is a number",
      { ...good, context: 5 },
      { ...at, reason: "incomplete-entry", context: undefined },
    ],
    ["null", null, { ...none, reason: "incomplete-entry" }],
    ["a text", "Jump", { ...none, reason: "incomplete-entry" }],
  ])("says the entry and the reason, and the rest applies: %s", async (_, entry, issue) => {
    const player = await start();
    const other = entry !== null && Object(entry).actionId === "Steer" ? good : undefined;
    const rest = other ?? {
      ...steering,
      newBinding: Composite({ negative: Keys.Q, positive: Keys.E }),
    };
    expect(player.importBindings(file(entry, rest))).toEqual([issue]);
    expect(player.exportBindings().overrides).toEqual([rest]);
    expect(warnings()).toBe(1);
  });

  it("is in the order of the file", async () => {
    const player = await start();
    const issues = player.importBindings(
      file({ ...good, bindingIndex: 7 }, good, null, { ...good, actionId: "Gone" }),
    );
    expect(issues).toMatchObject([
      { reason: "unknown-binding" },
      { reason: "incomplete-entry" },
      { reason: "unknown-action" },
    ]);
  });

  it.each([
    ["an older version", { version: 1, player: 0, overrides: [good] }, "unsupported-version"],
    ["a newer version", { version: 3, player: 0, overrides: [good] }, "unsupported-version"],
    ["a newer version of another form", { version: 3, keys: {} }, "unsupported-version"],
    ["null", null, "not-a-snapshot"],
    ["a text", "keys", "not-a-snapshot"],
    ["a list", [good], "not-a-snapshot"],
    ["no version", { player: 0, overrides: [good] }, "not-a-snapshot"],
    ["a version that is a text", { version: "2", player: 0, overrides: [] }, "not-a-snapshot"],
    ["no entries", { version: 2, player: 0 }, "not-a-snapshot"],
  ])(
    "is one item for a file refused as a whole, and no key changes: %s",
    async (_, given, reason) => {
      const player = await start();
      player.rebind(jump, 0, Keys.J);
      expect(player.importBindings(read(given))).toEqual([{ reason }]);
      expect(player.exportBindings().overrides).toEqual([{ ...at, newBinding: Keys.J }]);
      expect(warnings()).toBe(1);
    },
  );

  it.each([{}, { button: null }, { button: "2" }])(
    "refuses a place of a click with a damaged button, and the other actions go on: %j",
    async (button) => {
      const player = await start();
      const newBinding = { _type: "mouse:press-position", ...button };
      const issues = player.importBindings(file({ ...at, newBinding }));
      expect(issues.map(({ reason }) => reason)).toEqual(["unreadable-source"]);
      expect(player.exportBindings().overrides).toEqual([]);
    },
  );

  it("is not a snapshot for `undefined`, what the guide passes for a text that is no JSON", async () => {
    const player = await start();
    expect(player.importBindings(JSON.parse("{}").file)).toEqual([{ reason: "not-a-snapshot" }]);
  });

  it("gives with `initialBindings` the same keys and the same warnings", async () => {
    const damaged = file(null, { ...at, newBinding: null }, { ...good, actionId: "Gone" }, good);
    const calls = () => vi.mocked(console.warn).mock.calls.splice(0).map(String);
    const first = (await start({ initialBindings: [damaged] })).exportBindings();
    const told = calls();
    const player = await start();
    expect(player.importBindings(damaged)).toHaveLength(3);
    expect(player.exportBindings()).toEqual(first);
    expect(calls()).toEqual(told);
    expect(told).toHaveLength(3);
  });

  it("says the version that it cannot read", async () => {
    const player = await start();
    player.importBindings(read({ version: 3, player: 0, overrides: [] }));
    expect(vi.mocked(console.warn).mock.calls.flat().join()).toContain("version 3");
  });
});

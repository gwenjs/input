/**
 * Ticket #113: a source that no frame can read is refused, by each way in, and the other bindings go
 * on. In a dev build (project `unit`) and in a production build (`dev-off`). Real engine, real keys.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  InputPlugin,
  Keys,
  VirtualButton,
  VirtualJoystick,
} from "../src/index.js";
import type { BindingsSnapshot, InputPluginConfig } from "../src/index.js";

const opened: RealEngineHandle[] = [];
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});
const warned = (): string => vi.mocked(console.warn).mock.calls.flat().map(String).join("\n");

const jump = defineAction("Jump", { type: "button" });
const fire = defineAction("Fire", { type: "button" });
const steer = defineAction("Steer", { type: "axis1d" });
const joystick = { _type: "virtual:joystick", id: "s", axis: "z" };
const source = "a source, such as Keys.Space";
const axis = 'an axis "x" or "y" for VirtualJoystick()';

/** What JavaScript or a file can give for a source, what is expected, what was received. */
const wrong: [string, unknown, string, string][] = [
  ["null", null, source, "null"],
  ["undefined", undefined, source, "undefined"],
  ["true", true, source, "boolean"],
  ["a function", VirtualJoystick, source, "function"],
  ["an object with no type", {}, source, "object"],
  ["a type that is no text", { _type: 5 }, source, "object"],
  ["a joystick of an unknown axis", joystick, axis, '"z"'],
  ["a joystick of an axis that is no text", { ...joystick, axis: 1 }, axis, "number"],
  ["a joystick of a null axis", { ...joystick, axis: null }, axis, "null"],
];

async function use(given: object): Promise<{ handle: RealEngineHandle; target: EventTarget }> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const target = new EventTarget();
  // From JavaScript: the types refuse these values.
  const options: InputPluginConfig = { eventTarget: target };
  Object.assign(options, given);
  await handle.engine.use(InputPlugin(options));
  return { handle, target };
}

/** A game where the action of the wrong source is declared first, and what each action reads. */
async function game(given: object = {}) {
  const bindings = [
    bind(jump, Keys.Space),
    bind(fire, Keys.F),
    bind(steer, Composite({ negative: Keys.A, positive: Keys.D })),
  ];
  const { handle, target } = await use({
    contexts: { play: defineInputContext("play", { priority: 0, bindings }) },
    ...given,
  });
  await handle.engine.startExternal();
  const player = handle.engine.inject("input").player(0);
  /** `[Jump, Fire, Steer]` with these keys down. */
  const read = async (...codes: string[]) => {
    const send = (type: string) => {
      for (const code of codes) target.dispatchEvent(new KeyboardEvent(type, { code }));
    };
    send("keydown");
    await handle.engine.advance(1 / 60);
    const { isPressed } = player.action(jump);
    const seen = [isPressed, player.action(fire).isPressed, player.action(steer).value];
    send("keyup");
    await handle.engine.advance(1 / 60);
    return seen;
  };
  return { player, read };
}

describe("#113 a source that no frame can read", () => {
  it.each(wrong)(
    "in the options, is refused with its place: %s",
    async (_, given, expected, received) => {
      const bindings = [{ ...bind(jump, Keys.Space), source: given }, bind(fire, Keys.F)];
      const contexts = { play: { name: "play", priority: 0, bindings } };
      const message = await use({ contexts, players: 9 }).then(
        () => "used",
        (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
      );
      expect(message).toContain(
        `"contexts.play.bindings.0" expected ${expected}, received ${received}`,
      );
      expect(message).toContain('"players" expected an integer from 1 to 4');
    },
  );

  it.each(wrong)("by rebind(), changes nothing: %s", async (_, given, expected, received) => {
    const { player, read } = await game();
    // From JavaScript: the types refuse this source.
    const changed: unknown = Reflect.apply(player.rebind, player, [jump, 0, given]);
    expect(changed).toBe(false);
    expect(warned()).toContain(
      `rebind — binding 0 of action "Jump" not changed: expected ${expected}, received ${received}`,
    );
    expect(await read(Keys.Space, Keys.F, Keys.D)).toEqual([true, true, 1]);
  });

  // What a file can hold: no function. An `undefined` is an entry that has no `newBinding`.
  const saved = wrong.filter(([, given]) => typeof given !== "function");
  it.each(saved)("in one entry of a file, leaves the others alive: %s", async (_, given) => {
    const { player, read } = await game();
    const entry = (action: string, newBinding: unknown) => ({
      actionId: action,
      context: "play",
      bindingIndex: 0,
      newBinding,
    });
    const overrides = [entry("Jump", given), entry("Fire", Keys.Q)];
    const file: BindingsSnapshot = JSON.parse(JSON.stringify({ version: 2, player: 0, overrides }));
    player.importBindings(file);
    // Jump keeps its key, Fire has the key of the file, Steer is not in the file.
    expect(await read(Keys.Space, Keys.Q, Keys.D)).toEqual([true, true, 1]);
    expect(await read(Keys.F)).toEqual([false, false, 0]);
    expect(player.exportBindings().overrides).toEqual([entry("Fire", Keys.Q)]);
    // The console of the player says which key was left out.
    expect(warned()).toMatch(/importBindings — .*"Jump" in context "play"/);
  });
});

it("#113 an entry of an action that the game does not have is named with its place", async () => {
  const { player } = await game();
  const entry = { context: "play", bindingIndex: 0, newBinding: Keys.Q };
  const overrides = [
    { ...entry, actionId: "Fire" },
    { ...entry, actionId: "" },
  ];
  player.importBindings({ version: 2, player: 0, overrides });
  expect(warned()).toContain('entry 1: unknown action "" in context "play", skipping');
});

it("#113 a file with a wrong entry, given at the start: the rest applies", async () => {
  const at = { context: "play", bindingIndex: 0 };
  const overrides = [
    { ...at, actionId: "Jump", newBinding: null },
    { ...at, actionId: "Steer", newBinding: joystick },
    { ...at, actionId: "Fire", newBinding: Keys.Q },
  ];
  const { read } = await game({ initialBindings: [{ version: 2, player: 0, overrides }] });
  expect(await read(Keys.Space, Keys.Q, Keys.D)).toEqual([true, true, 1]);
  expect(warned()).toMatch(/"Jump" in context "play"[^]*"Steer" in context "play"/);
});

const [negative, positive, up, down] = [Keys.A, Keys.D, Keys.W, Keys.S];
it.each([
  ["Composite", Composite({ negative, positive })],
  ["Composite2D", Composite2D({ up, down, left: negative, right: positive })],
])("#113 a %s that holds itself reads 0, and the others work", async (_, loop) => {
  const { player, read } = await game();
  // From JavaScript: the types take a key only.
  Object.assign(loop, { positive: loop, right: loop });
  const entry = { actionId: "Jump", context: "play", bindingIndex: 0, newBinding: loop };
  player.importBindings({ version: 2, player: 0, overrides: [entry] });
  expect(await read(Keys.F, Keys.D)).toEqual([false, true, 1]);
});

it("#113 a button takes each kind of source that a frame can read", async () => {
  const { player, read } = await game();
  const stick = (axis: "x" | "y") => VirtualJoystick("s", { axis });
  const whole = VirtualJoystick("s");
  for (const good of [Keys.Q, 0, "MyKey", stick("x"), stick("y"), whole, VirtualButton("b")]) {
    expect(player.rebind(jump, 0, good)).toBe(true);
    expect(await read(Keys.F)).toEqual([false, true, 0]);
  }
});

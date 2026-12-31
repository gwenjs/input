/**
 * Tickets #107 and #112: an entry of `interactions` or `processors` that is not one is named, beside
 * the other mistakes, and a binding with no list too. In a dev build (project `unit`) and in a
 * production build (`dev-off`). Real engine.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  ChordedWith,
  Clamp,
  DeadZone,
  defineAction,
  DoubleTap,
  Hold,
  InputPlugin,
  Invert,
  InvertX,
  InvertY,
  Keys,
  Normalize,
  Press,
  Release,
  Repeat,
  Scale,
  Smooth,
  SwizzleXY,
  Tap,
  Toggle,
} from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

const jump = defineAction("Jump", { type: "button" });

/** The message of `engine.use()` for one binding with these lists, `"used"` when it is accepted. */
async function useError(lists: object, others: object = {}): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const bindings = [
    { action: jump, source: Keys.Space, interactions: [], processors: [], ...lists },
  ];
  // From JavaScript: the types refuse these values.
  const options: InputPluginConfig = { eventTarget: new EventTarget() };
  Object.assign(options, { contexts: { kit: { name: "kit", priority: 0, bindings } } }, others);
  return handle.engine.use(InputPlugin(options)).then(
    () => "used",
    (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
  );
}

const interaction = "an interaction, such as Hold({ holdTime: 0.3 })";
const processor = "a processor, such as DeadZone(0.15)";

describe.each([
  { list: "interactions", expected: interaction, good: Press(), other: DeadZone(0.1) },
  { list: "processors", expected: processor, good: DeadZone(0.1), other: Press() },
])("#107 an entry of $list that is not one", ({ list, expected, good, other }) => {
  it.each([
    ["null", null, "null"],
    ["undefined", undefined, "undefined"],
    ["a name", "press", "string"],
    ["a function that is not called", Press, "function"],
    ["an object with no type", {}, "object"],
    ["an object of an unknown type", { _type: "toString" }, '"toString"'],
    ["an entry of the other list", other, JSON.stringify(other._type)],
  ])("is refused with its place: %s", async (_, entry, received) => {
    const message = await useError({ [list]: [good, entry] });
    expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
    expect(message).toContain(
      `"contexts.kit.bindings.0.${list}.1" expected ${expected}, received ${received}`,
    );
    expect(message).not.toContain(`${list}.0`);
  });

  it("is named beside the other mistakes, and each one has its line", async () => {
    const others = { players: 9, defaultActiveContexts: ["kti"] };
    const message = await useError({ [list]: [null, good, null] }, others);
    for (const place of [`bindings.0.${list}.0`, `bindings.0.${list}.2`, "defaultActiveContexts.0"])
      expect(message).toContain(place);
    expect(message).toContain('"players" expected an integer from 1 to 4');
  });

  it("is a hole of the list", async () => {
    const holed = [good];
    holed[2] = good;
    expect(await useError({ [list]: holed })).toContain(
      `bindings.0.${list}.1" expected ${expected}`,
    );
  });

  it.each([
    ["no list (#112)", undefined, "undefined"],
    ["null (#112)", null, "null"],
    ["an object", {}, "object"],
    ["a number", 5, "number"],
    ["a text", "press", "string"],
  ])("a value that is no list is refused too: %s", async (_, value, received) => {
    expect(await useError({ [list]: value })).toContain(
      `"contexts.kit.bindings.0.${list}" expected a list of ${list}, [] for none, received ${received}`,
    );
  });
});

it("#107 a hole in the keys of AllOf does not hide the other mistakes", async () => {
  const keys = ["KeyA"];
  keys[2] = "KeyB";
  const message = await useError({ interactions: [{ _type: "allof", keys }] }, { players: 9 });
  expect(message).toContain('"players" expected an integer from 1 to 4');
});

it("#107 each interaction and each processor of the package is accepted", async () => {
  const lists = {
    interactions: [
      Press(),
      Release(),
      Toggle(),
      Tap(),
      Hold({ holdTime: 0.3 }),
      DoubleTap(),
      Repeat({ interval: 0.1 }),
      AllOf(Keys.ControlLeft),
      ChordedWith(jump, "isPressed"),
    ],
    processors: [
      DeadZone(0.1),
      Scale(2),
      Smooth(0.1),
      Clamp(0, 1),
      Invert(),
      InvertX(),
      InvertY(),
      Normalize(),
      SwizzleXY(),
    ],
  };
  expect(await useError(lists)).toBe("used");
  expect(await useError({ interactions: [], processors: [] })).toBe("used");
});

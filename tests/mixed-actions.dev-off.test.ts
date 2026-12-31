/**
 * Ticket #95 in a production build (`__GWEN_DEV__` false): the checks of the bindings stay, and an
 * entry that is no binding does not hide the other mistakes. Real engine.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, expect, it } from "vitest";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { InputPluginConfig } from "../src/index.js";

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

const button = defineAction("Jump", { type: "button" });
const axis = defineAction("Jump", { type: "axis1d" });
const context = (name: string, bindings: unknown) => ({ name, priority: 0, bindings });

/** The message of `engine.use(InputPlugin(options))`, `"used"` when it is accepted. */
async function useError(given: object): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  // From JavaScript: the types refuse these values.
  const options: InputPluginConfig = { eventTarget: new EventTarget() };
  Object.assign(options, given);
  return handle.engine.use(InputPlugin(options)).then(
    () => "used",
    (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
  );
}

it("two actions of the same name and of different types are refused", async () => {
  const contexts = {
    walk: defineInputContext("walk", { priority: 0, bindings: [bind(button, Keys.Space)] }),
    fly: defineInputContext("fly", { priority: 0, bindings: [bind(axis, Keys.W)] }),
  };
  const message = await useError({ contexts });
  expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
  expect(message).toContain(
    'contexts.fly.bindings.0" expected one type for the action "Jump", "button" in contexts.walk',
  );
});

it.each([
  ["null", null, "null"],
  ["undefined", undefined, "undefined"],
  ["a source alone", "Space", "string"],
  ["an object with no action", { source: "Space" }, "object"],
  ["an action that is null", { action: null, source: "Space" }, "object"],
  ["an action with no id", { action: { type: "button" }, source: "Space" }, "object"],
])("%s in `bindings` is named, beside the other mistakes", async (_, entry, received) => {
  const contexts = { broken: context("broken", [bind(button, Keys.Space), entry]) };
  const message = await useError({ contexts, players: 9, defaultActiveContexts: ["brokn"] });
  expect(message).toContain(
    `contexts.broken.bindings.1" expected a binding, from bind(), with an action from defineAction(), received ${received}`,
  );
  expect(message).toContain('"players" expected an integer from 1 to 4');
  expect(message).toContain("defaultActiveContexts.0");
});

it("a hole in `bindings` is named too", async () => {
  const bindings = [bind(button, Keys.Space)];
  bindings[2] = bind(button, Keys.W);
  const message = await useError({ contexts: { broken: context("broken", bindings) } });
  expect(message).toContain('contexts.broken.bindings.1" expected a binding, from bind(),');
});

// Ticket #126: `exportBindings()` saves the name. With none, the key that the player chose was lost.
it("an action written by hand with an `id` and no name is refused, each with its place", async () => {
  const lists = { interactions: [], processors: [] };
  const binding = (id: string, type: string) => ({
    action: { id, type },
    source: "Space",
    ...lists,
  });
  const bindings = [binding("Up", "button"), binding("Down", "axis1d")];
  const message = await useError({ contexts: { hand: context("hand", bindings) } });
  const why = "expected an action whose name is a text, received undefined";
  expect(message).toContain(`"contexts.hand.bindings.0" ${why}`);
  expect(message).toContain(`"contexts.hand.bindings.1" ${why}`);
});

it("a menu that takes a key of the game at the start is not refused: the config load did it (#98)", async () => {
  const game = context("game", [bind(button, Keys.Enter)]);
  const menu = context("menu", [bind(defineAction("Ok", { type: "button" }), Keys.Enter)]);
  expect(await useError({ contexts: { game, menu: { ...menu, priority: 10 } } })).toBe("used");
});

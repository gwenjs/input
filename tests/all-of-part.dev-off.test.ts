/**
 * Ticket #121: in a production build nothing refuses an `AllOf` with a part that is no key. Its
 * action never starts: the other keys do not stand in for the part. A hole asks for nothing. Real
 * engine and DOM events.
 */
import { createRealEngine } from "@gwenjs/core/testing";
import { expect, it } from "vitest";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import type { BindingEntry } from "../src/index.js";

const withHole = ["KeyB"];
withHole[2] = "KeyC";

it.each<[string, string[], boolean]>([
  ["two keys", ["KeyB", "KeyC"], true],
  ["two keys and a hole", withHole, true],
  ["a part that is null", JSON.parse('["KeyB", null]'), false],
  ["a part that is a list", JSON.parse('["KeyB", ["KeyC"]]'), false],
])("AllOf of %s, all down", async (_name, keys, starts) => {
  const jump = defineAction("AopJump", { type: "button" });
  const interactions: BindingEntry["interactions"] = [{ _type: "allof", keys }];
  const bindings = [bind(jump, Keys.A, { interactions })];
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  try {
    const eventTarget = new EventTarget();
    const contexts = { game: defineInputContext("game", { priority: 0, bindings }) };
    await handle.engine.use(InputPlugin({ contexts, eventTarget }));
    await handle.engine.startExternal();
    for (const code of [Keys.A, Keys.B, Keys.C])
      eventTarget.dispatchEvent(new KeyboardEvent("keydown", { code }));
    await handle.engine.advance(16);
    expect(handle.engine.inject("input").player(0).action(jump).isPressed).toBe(starts);
  } finally {
    await handle.dispose();
  }
});

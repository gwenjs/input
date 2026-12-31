/**
 * Ticket #148: in development, `input.debug` makes no copy of the actions in a frame where nobody
 * asks for it. Real engine and real input plugin, in development. Two measures of the same run, as
 * in `frame-memory.test.ts`.
 */
import { createRealEngine } from "@gwenjs/core/testing";
import { expect, it } from "vitest";
import { bind, defineAction, defineInputContext, InputPlugin, Keys } from "../src/index.js";
import { bytesOf } from "./fixtures/bytes-of.js";

/** What a frame costs with `count` buttons, each one with a key that the player chose. */
async function frameWith(count: number): Promise<number> {
  const actions = Array.from({ length: count }, (_, i) =>
    defineAction(`Dm${i}`, { type: "button" }),
  );
  const bindings = actions.map((action) => bind(action, Keys.A));
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  try {
    const contexts = { game: defineInputContext("game", { priority: 0, bindings }) };
    await handle.engine.use(InputPlugin({ contexts, eventTarget: new EventTarget() }));
    await handle.engine.startExternal();
    await handle.engine.advance(16);
    const input = handle.engine.inject("input");
    expect(input.debug).not.toBeNull();
    for (const action of actions) input.player(0).rebind(action, 0, Keys.B);
    return await bytesOf(() => handle.engine.advance(16));
  } finally {
    await handle.dispose();
  }
}

it("nobody listens: 90 more actions make no 90 more objects", async () => {
  const growth = (await frameWith(100)) - (await frameWith(10));
  const kept: object[] = [];
  const objects = await bytesOf(() => {
    for (let i = 0; i < 90; i += 1) kept[i] = { a: i, b: false, c: false, d: false };
  });
  expect(growth).toBeLessThan(objects);
}, 30_000);

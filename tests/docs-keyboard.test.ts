/**
 * The recipe of the multiplayer guide for two people on one keyboard (#123), run: the three files
 * that the page shows, in a real engine with the real input plugin and DOM key events.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { InputPlugin } from "../src/index.js";
import type { ActionRef } from "../src/index.js";
import type { SceneFactory } from "#gwen/scene";

const root = path.resolve(import.meta.dirname, "..");
const opened: RealEngineHandle[] = [];
let dir = "";
afterEach(async () => {
  if (dir !== "") fs.rmSync(dir, { recursive: true, force: true });
  dir = "";
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

it.each(["docs", "docs/fr"])("%s: each player moves with its own keys only", async (docs) => {
  const page = fs.readFileSync(path.join(root, docs, "guide/multiplayer.md"), "utf8");
  // A dot directory at the root, as in `docs-config.build.test.ts`.
  dir = fs.mkdtempSync(path.join(root, ".docs-"));
  const names = ["src/keyboard.ts", "gwen.config.ts", "src/scenes/duel.ts"];
  const blocks = [...page.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, code = ""]) => code);
  const files = names.map((name) => {
    // The page has several `gwen.config.ts`: the one that comes after the keys.
    const from = blocks.findIndex((code) => code.startsWith("// src/keyboard.ts"));
    const code = from < 0 ? "" : blocks.slice(from).find((c) => c.startsWith(`// ${name}\n`));
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      (code ?? "").replaceAll(/'@gwenjs\/input(\/module)?'/g, (_, sub) =>
        JSON.stringify(path.join(root, "src", sub === undefined ? "index.ts" : "module.ts")),
      ),
    );
    return code ?? "";
  });
  expect(files.map((code) => code !== "")).toEqual([true, true, true]);

  const { Move }: { Move: ActionRef<"axis2d"> } = await import(path.join(dir, "src/keyboard.ts"));
  const { Duel }: { Duel: SceneFactory } = await import(path.join(dir, "src/scenes/duel.ts"));
  const { default: config } = await import(path.join(dir, "gwen.config.ts"));
  const target = new EventTarget();
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  await handle.engine.use(InputPlugin({ ...config.modules[0].options, eventTarget: target }));
  await handle.engine.startExternal();
  await startScenes(handle.engine, (registry) => registry.register(Duel), Duel.sceneName);
  const { players } = handle.engine.inject("input");
  const moves = async (code: string): Promise<number[]> => {
    target.dispatchEvent(new KeyboardEvent("keydown", { code }));
    await handle.engine.advance(1 / 60);
    const read = players.map((player) => player.action(Move).value.x);
    target.dispatchEvent(new KeyboardEvent("keyup", { code }));
    return read;
  };
  expect([await moves("KeyD"), await moves("ArrowLeft")]).toEqual([
    [1, 0],
    [0, -1],
  ]);
});

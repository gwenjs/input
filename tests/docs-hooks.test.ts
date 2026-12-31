/**
 * The page of the hooks (#122): it names each hook of the package, and its pause is run, in a real
 * engine with the real input plugin and the events of the browser.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { InputHooks, InputPlugin } from "../src/index.js";
import { useScenes, type SceneFactory } from "#gwen/scene";
import { makePad } from "./fixtures/pad.js";

const root = path.resolve(import.meta.dirname, "..");
const opened: RealEngineHandle[] = [];
let dir = "";
afterEach(async () => {
  if (dir !== "") fs.rmSync(dir, { recursive: true, force: true });
  dir = "";
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

describe.each(["docs", "docs/fr"])("%s/guide/hooks.md", (docs) => {
  const file = path.join(root, docs, "guide/hooks.md");
  const read = (): string => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

  it("has one line for each hook of the package, with all its arguments", () => {
    const rows = [...read().matchAll(/^\| `(input:\w+)` \| (.+?) \|/gm)].map(
      ([, name, cell = ""]) => [name, cell.split(", ").length],
    );
    const hooks = Object.entries(InputHooks).map(([name, hook]) => [name, hook.length]);
    expect(rows.sort()).toEqual(hooks.sort());
  });

  it("pauses while a player has lost their gamepad", async () => {
    const code = [...read().matchAll(/```ts\n([\s\S]*?)```/g)].map(([, text = ""]) => text);
    const names = ["src/scenes/level.ts", "src/scenes/pause.ts"];
    dir = fs.mkdtempSync(path.join(root, ".docs-"));
    fs.mkdirSync(path.join(dir, "src/scenes"), { recursive: true });
    const found = names.map((name) => code.find((text) => text.startsWith(`// ${name}\n`)));
    names.forEach((name, i) => fs.writeFileSync(path.join(dir, name), found[i] ?? ""));
    expect(found.map((text) => text !== undefined)).toEqual([true, true]);

    const { Level }: { Level: SceneFactory } = await import(path.join(dir, "src/scenes/level.ts"));
    const { Pause }: { Pause: SceneFactory } = await import(path.join(dir, "src/scenes/pause.ts"));
    const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
    opened.push(handle);
    await handle.engine.use(InputPlugin({ players: 3, eventTarget: new EventTarget() }));
    await handle.engine.startExternal();
    await startScenes(
      handle.engine,
      (registry) => [Level, Pause].forEach((scene) => registry.register(scene)),
      Level.sceneName,
    );
    const scenes = handle.engine.run(() => useScenes());
    const after = async (...events: ["connected" | "disconnected", number][]) => {
      for (const [event, slot] of events) {
        const told = Object.assign(new Event(`gamepad${event}`), { gamepad: makePad(slot) });
        window.dispatchEvent(told);
      }
      // A move of the navigator ends in a later task than its request.
      for (let turn = 0; turn < 5; turn += 1) {
        await handle.engine.advance(1 / 60);
        await new Promise((next) => setTimeout(next, 0));
      }
      return scenes.stack.join(" ");
    };
    // Players 1 and 2 have the slots 0 and 1. Slot 3 is of no player.
    expect({
      nobody: await after(["disconnected", 3]),
      first: await after(["disconnected", 0]),
      second: await after(["disconnected", 1]),
      firstBack: await after(["connected", 0]),
      nobodyBack: await after(["connected", 3]),
      secondBack: await after(["connected", 1]),
      bothInOneFrame: await after(["disconnected", 0], ["disconnected", 1]),
      oneBack: await after(["connected", 1]),
      otherBack: await after(["connected", 0]),
      lostAndBackInOneFrame: await after(["disconnected", 0], ["connected", 0]),
      lostAgain: await after(["disconnected", 0]),
      // Player 1 leaves the gamepad: slot 0 is of another player when it comes back.
      backForAnother: await (() => {
        handle.engine.inject("input").player(1).assignDevice("keyboard+mouse");
        return after(["connected", 0]);
      })(),
    }).toEqual({
      nobody: "Level",
      first: "Level Pause",
      second: "Level Pause",
      firstBack: "Level Pause",
      nobodyBack: "Level Pause",
      secondBack: "Level",
      bothInOneFrame: "Level Pause",
      oneBack: "Level Pause",
      otherBack: "Level",
      lostAndBackInOneFrame: "Level",
      lostAgain: "Level Pause",
      backForAnother: "Level",
    });
  });
});

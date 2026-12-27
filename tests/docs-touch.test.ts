/// <reference types="vite/client" />
/**
 * The touch example of the devices guide (#47), run: a tap anywhere and a tap on the virtual button
 * `jump` each start the action once, in English and in French.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  TouchGesture,
  VirtualButton,
} from "../src/index.js";
import type { ActionRef, InputPluginConfig } from "../src/index.js";
import { A, closeWorlds, frame, openWorld, read, touchEvent } from "./fixtures/touch-world.js";

type Context = NonNullable<InputPluginConfig["contexts"]>[number];

const pages: Record<string, string> = import.meta.glob(
  ["../docs/guide/devices.md", "../docs/fr/guide/devices.md"],
  { query: "?raw", import: "default", eager: true },
);

/** The example of a page: the code block that binds `VirtualButton('jump')`. */
const exampleOf = (page: string): string | undefined =>
  (pages[page] ?? "").split("```").find((block) => block.includes("VirtualButton('jump')"));

/** Runs an example with the real functions, and keeps what it defines. */
function run(example: string): { jump: ActionRef<"button">; context: Context } {
  const body = example.replace(/^ts\n/, "").replace(/^import .*$/gm, "");
  let jump: ActionRef<"button"> | undefined;
  let context: Context | undefined;
  const define = (name: string, options: { type: "button" }): ActionRef<"button"> =>
    (jump = defineAction(name, options));
  const defineContext = (...args: Parameters<typeof defineInputContext>): Context =>
    (context = defineInputContext(...args));
  new Function("bind", "defineAction", "defineInputContext", "TouchGesture", "VirtualButton", body)(
    bind,
    define,
    defineContext,
    TouchGesture,
    VirtualButton,
  );
  if (jump === undefined || context === undefined) throw new Error("the example defines no action");
  return { jump, context };
}

afterEach(closeWorlds);

describe("the touch example of the devices guide runs (#47)", () => {
  for (const page of Object.keys(pages)) {
    it(`${page}: a tap beside the button and a tap on it start the action once each`, async () => {
      const example = exampleOf(page);
      expect(example, `a touch example in ${page}`).toBeDefined();
      const { jump, context } = run(example ?? "");
      const w = await openWorld({ contexts: [context], buttons: ["jump"], target: window });
      const button = document.getElementById("gwen-input-overlay")?.children[0];
      if (button === undefined) throw new Error("no virtual button");
      window.dispatchEvent(touchEvent("touchstart", [A], [A]));
      window.dispatchEvent(touchEvent("touchend", [A], []));
      await frame(w);
      const beside = read(w, jump);
      await frame(w);
      button.dispatchEvent(touchEvent("touchstart", [A], [A]));
      button.dispatchEvent(touchEvent("touchend", [A], []));
      await frame(w);
      // A tap gesture reads pressed for its frame; a button tapped between two frames ends released.
      expect([beside, read(w, jump)]).toEqual(["PT-", "-TR"]);
    });
  }
});

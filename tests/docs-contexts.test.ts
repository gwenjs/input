/// <reference types="vite/client" />
/**
 * The drawing of the contexts guide (#98), run: each cell is a key that a context binds, and the game
 * reads what the cell says, in English and in French.
 */
import { afterEach, describe, expect, it } from "vitest";
import { bind, defineAction } from "../src/index.js";
import type { ActionRef, BindingEntry } from "../src/index.js";
import { closeLevels, openLevels, readButton, type Level } from "./fixtures/levels-world.js";

const pages: Record<string, string> = import.meta.glob(
  ["../docs/guide/contexts.md", "../docs/fr/guide/contexts.md"],
  { query: "?raw", import: "default", eager: true },
);
/** What a page calls the keys, and `true` for the cells whose context reads the key. */
const codes: Record<string, string[]> = {
  Enter: ["Enter"],
  Entrée: ["Enter"],
  Escape: ["Escape"],
  Échap: ["Escape"],
  "W A S D": ["KeyW", "KeyA", "KeyS", "KeyD"],
  Space: ["Space"],
  Espace: ["Space"],
};
const reads: Record<string, boolean> = {
  takes: true,
  prend: true,
  reads: true,
  lit: true,
  rest: false,
  repos: false,
};

interface Cell {
  readonly action: ActionRef<"button">;
  readonly code: string;
  readonly pressed: boolean;
}

afterEach(closeLevels);

describe("the drawing of the contexts guide (#98)", () => {
  it.each(Object.keys(pages))("%s says what the game reads", async (page) => {
    const drawing = (pages[page] ?? "").split("```").find((block) => block.includes("dialog (20)"));
    const [head = "", , ...rows] = (drawing ?? "").trim().split("\n");
    // The columns start where their title does.
    const titles = [...head.matchAll(/\S+(?: \S+)*/g)].slice(1);
    const cells: Cell[] = [];
    const levels: Record<string, Level> = {};
    for (const row of rows) {
      const [, name = "", priority] = /^(\w+) \((\d+)\)/.exec(row) ?? [];
      const bindings: BindingEntry[] = [];
      for (const { 0: title, index } of titles) {
        const pressed = reads[/^\S*/.exec(row.slice(index))?.[0] ?? ""];
        if (pressed === undefined) continue;
        for (const code of codes[title] ?? []) {
          const action = defineAction(`Dc ${page} ${name} ${code}`, { type: "button" });
          bindings.push(bind(action, code));
          cells.push({ action, code, pressed });
        }
      }
      levels[name] = [Number(priority), bindings];
    }
    // Three contexts, four columns: 1 + 2 + 2 + 4 + 1 keys.
    expect([Object.keys(levels), cells.length]).toEqual([["dialog", "menu", "gameplay"], 10]);
    const w = await openLevels(levels);
    for (const { action, code, pressed } of cells) {
      w.down(code);
      await w.frame();
      const seen = readButton(w.player, action);
      expect(`${page} ${action.name}: ${seen}`).toBe(
        `${page} ${action.name}: ${pressed ? "PJ-" : "---"}`,
      );
      w.up(code);
      await w.frame();
    }
  });
});

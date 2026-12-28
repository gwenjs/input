/// <reference types="vite/client" />
/** The code of the docs (#46): the key names exist, an action is read inside the update. */
import { describe, expect, it } from "vitest";
import { Keys, MouseButton } from "../src/index.js";

const pages: Record<string, string> = import.meta.glob(
  ["../README.md", "../docs/{guide,api,fr}/**/*.md"],
  { query: "?raw", import: "default", eager: true },
);

/** The fenced code blocks of every page, as `page#n`: its lines. */
function blocks(): Array<[string, string[]]> {
  const found: Array<[string, string[]]> = [];
  for (const [page, text] of Object.entries(pages)) {
    let n = 0;
    for (const match of text.matchAll(/```(?:ts|typescript)\n([\s\S]*?)```/g)) {
      n += 1;
      found.push([`${page}#${n}`, (match[1] ?? "").split("\n")]);
    }
  }
  return found;
}

/** For each line: is it inside the callback of an `onUpdate(...)`? */
function insideUpdate(lines: string[]): boolean[] {
  const opened: number[] = [];
  let depth = 0;
  return lines.map((line) => {
    if (/\bonUpdate\(/.test(line)) opened.push(depth);
    const inside = opened.length > 0;
    for (const char of line) {
      if (char === "{") depth += 1;
      if (char === "}") {
        depth -= 1;
        while (opened.length > 0 && depth <= (opened.at(-1) ?? 0)) opened.pop();
      }
    }
    return inside;
  });
}

describe("the examples of the docs (#46)", () => {
  it("reads the pages", () => {
    expect(Object.keys(pages).length).toBeGreaterThan(20);
  });

  it("every Keys.X of a page is a key that exists", () => {
    const missing: string[] = [];
    for (const [page, text] of Object.entries(pages)) {
      for (const match of text.matchAll(/\bKeys\.(\w+)/g)) {
        const name = match[1] ?? "";
        if (!(name in Keys)) missing.push(`${page}: Keys.${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("the guide says that a plain number is a gamepad button, and names the mouse buttons (#64)", () => {
    const rows = ["../docs/guide/actions.md", "../docs/fr/guide/actions.md"].map((page) =>
      (pages[page] ?? "").split("\n").filter((line) => /^\| .*\| `number` \|/.test(line)),
    );
    expect(rows.map((found) => found.length)).toEqual([1, 1]);
    expect(rows.flat().every((row) => row.includes("GamepadButtons.South"))).toBe(true);
    expect(rows.flat().every((row) => !row.includes("MouseButton"))).toBe(true);
    const names = Object.entries(pages).flatMap(([page, text]) =>
      [...text.matchAll(/\bMouseButton\.(\w+)/g)].map((match) => `${page} ${match[1] ?? ""}`),
    );
    expect(names).toContain("../docs/guide/actions.md Left");
    expect(names).toContain("../docs/fr/guide/actions.md Left");
    expect(names.filter((name) => !((name.split(" ")[1] ?? "") in MouseButton))).toEqual([]);
  });

  it("an action state is read inside onUpdate, not once outside it", () => {
    const outside: string[] = [];
    for (const [id, lines] of blocks()) {
      const inside = insideUpdate(lines);
      lines.forEach((line, at) => {
        if (inside[at] || /^\s*(\/\/|\*|import)/.test(line)) return;
        if (/\buseAction\(|\.action\(/.test(line)) outside.push(`${id}: ${line.trim()}`);
      });
    }
    expect(outside).toEqual([]);
  });
});

/**
 * Ticket #122: each file of a game that the docs show, such as `gwen.config.ts`, compiles with the
 * types of this package. One run of `tsc` for all of them.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const pages = ["README.md", "docs", "src"].flatMap((entry) =>
  entry === "README.md"
    ? [entry]
    : fs
        .readdirSync(path.join(root, entry), { recursive: true, encoding: "utf8" })
        .filter((file) => /\.(md|ts)$/.test(file) && !file.includes("node_modules"))
        .map((file) => path.join(entry, file)),
);

/** The files of the game that the examples import. */
const actions = `import { defineInputSchema, GamepadStick, Keys } from "@gwenjs/input";
export const { actions, context: GameplayContext } = defineInputSchema("gameplay", {
  priority: 0,
  actions: {
    Jump: { type: "button", bindings: [Keys.Space] },
    Move: { type: "axis2d", bindings: [GamepadStick.Left] },
  },
});\n`;
const context = (key: string, name: string) =>
  `export const ${key} = defineInputContext("${name}", { priority: 0, bindings: [] });\n`;
const keyboard = `import { defineInputContext } from "@gwenjs/input";
${context("LeftKeys", "left-keys")}${context("RightKeys", "right-keys")}`;
const system = (name: string) =>
  `export const ${name} = defineSystem("${name}", (playerIndex: number) => void playerIndex);\n`;
const contexts = `import { defineInputContext } from "@gwenjs/input";
export { GameplayContext } from "./actions";\n${context("MenuContext", "menu")}${context("CutsceneContext", "cutscene")}`;
const systems = `import { defineSystem } from "@gwenjs/core/system";\n${system("MovementSystem")}${system("CameraSystem")}`;

/** Each example that is a file of a game: its page, its number in the page and its text. */
function readExamples() {
  return pages.flatMap((page) => {
    const text = fs.readFileSync(path.join(root, page), "utf8");
    // The examples of `src` are in comments: the star of each line goes.
    const plain = page.endsWith(".ts") ? text.replaceAll(/^ *\* ?/gm, "") : text;
    return [...plain.matchAll(/```[^\n]*\n([\s\S]*?)```/g)]
      .map(([, code = ""], at) => ({ page, name: `${page} example ${at + 1}`, code }))
      .filter(({ code }) =>
        /\bdefineConfig\(|\bforPlayers\(\d|^\/\/ (src\/|gwen\.config)/.test(code),
      );
  });
}

/** Writes an example at the path that its first line gives, in a game of its own. */
function writeExample(game: string, code: string): string | undefined {
  const file = /^\/\/ ((?:src\/|gwen\.config)[\w./-]*\.ts)\b/.exec(code)?.[1];
  if (file === undefined) return undefined;
  fs.mkdirSync(path.join(game, "src/scenes"), { recursive: true });
  fs.writeFileSync(path.join(game, "src/actions.ts"), actions);
  fs.writeFileSync(path.join(game, "src/contexts.ts"), contexts);
  fs.writeFileSync(path.join(game, "src/keyboard.ts"), keyboard);
  fs.writeFileSync(path.join(game, "src/systems.ts"), systems);
  fs.writeFileSync(path.join(game, file), code);
  return path.join(game, file);
}

let dir = "";
afterAll(() => {
  if (dir !== "") fs.rmSync(dir, { recursive: true, force: true });
});

it("each file of a game that the docs show compiles", { timeout: 120_000 }, () => {
  // A dot directory at the root: the repo scans of `src` and `tests` do not read it.
  dir = fs.mkdtempSync(path.join(root, ".docs-"));
  const examples = readExamples();
  const of = (folder: string) =>
    examples.filter(({ page }) => page.startsWith(folder)).map(({ name }) => name);
  // No group may be empty: an example that is not found is not compiled.
  expect([of("README.md"), of("docs"), of("src")]).not.toContainEqual([]);
  const french = of(path.join("docs", "fr"));
  const english = of("docs").filter((name) => !french.includes(name));
  expect(french.map((name) => name.replace(`${path.sep}fr${path.sep}`, path.sep))).toEqual(english);

  // The package itself: it declares its services and its features to the framework.
  const files = [path.join(root, "src/index.ts")];
  const mistakes: string[] = [];
  examples.forEach(({ name, code }, at) => {
    const file = writeExample(path.join(dir, `${at}_${name.replaceAll(/\W/g, "_")}`), code);
    if (file === undefined) mistakes.push(`${name}: its first line is not the path of the file`);
    else files.push(file);
  });
  const paths = {
    "@gwenjs/input": ["../src/index.ts"],
    "@gwenjs/input/constants": ["../src/constants/index.ts"],
    "@gwenjs/input/module": ["../src/module.ts"],
  };
  const types = ["@gwenjs/vite/virtual", "node", "vite/client"];
  const compilerOptions = { noEmit: true, rootDir: "..", types, paths };
  const config = { extends: "../tsconfig.test.json", compilerOptions, include: [], files };
  fs.writeFileSync(path.join(dir, "tsconfig.json"), JSON.stringify(config));
  const tsc = path.join(root, "node_modules/typescript/bin/tsc");
  const { stdout, status } = spawnSync(process.execPath, [tsc, "-p", dir, "--pretty", "false"], {
    encoding: "utf8",
  });
  mistakes.push(...stdout.split("\n").filter((line) => line.includes("error TS")));
  expect({ mistakes, status }).toEqual({ mistakes: [], status: 0 });
});

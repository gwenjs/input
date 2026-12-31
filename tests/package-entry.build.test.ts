// Ticket #59: what a package that builds on `@gwenjs/input` meets: the bundler and the declarations
// TypeScript writes for it. Each test runs the real tool on `dist`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp, removeFolders, root, writeApp, writeFolder } from "./fixtures/app.js";

const TIMEOUT = 120_000;
afterAll(removeFolders);

/** Runs a tool of the machine in `dir`: its exit code, and what it printed. */
function run(command: string, args: string[], dir: string): { code: number | null; text: string } {
  const result = spawnSync(command, args, { cwd: dir, encoding: "utf8" });
  if (result.error) throw result.error;
  return { code: result.status, text: `${result.stdout}${result.stderr}` };
}

/** What `tsc` prints and writes for a package whose `src/index.ts` is `source`. */
function declarations(source: string): { tsc: ReturnType<typeof run>; written: string } {
  const compilerOptions = {
    target: "ES2022",
    module: "ESNext",
    moduleResolution: "bundler",
    strict: true,
    declaration: true,
    emitDeclarationOnly: true,
    skipLibCheck: true,
    types: [],
    rootDir: "src",
    outDir: "types",
  };
  const dir = writeFolder({
    "package.json": `{ "name": "my-kit", "type": "module", "exports": { ".": "./src/index.ts" } }\n`,
    "tsconfig.json": JSON.stringify({ compilerOptions, include: ["src"] }),
    "src/index.ts": source,
  });
  // A copy, as an install gives: through a link TypeScript names the files of this checkout.
  const installed = path.join(dir, "node_modules/@gwenjs/input");
  fs.cpSync(path.join(root, "dist"), path.join(installed, "dist"), { recursive: true });
  fs.copyFileSync(path.join(root, "package.json"), path.join(installed, "package.json"));
  const tsc = run(path.join(root, "node_modules/.bin/tsc"), ["-p", "."], dir);
  const file = path.join(dir, "types/index.d.ts");
  return { tsc, written: fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "" };
}

describe("a package that builds on @gwenjs/input (#59)", { timeout: TIMEOUT }, () => {
  it("a package that imports one constant and does not use it brings no code of input to a game", async () => {
    // The import is in a package, not in the game: a game that imports input lists its module, and
    // then it has the code of input, with or without this import.
    const gameWith = (code: string): Promise<string> => {
      const files = {
        "node_modules/my-kit/package.json": `{ "name": "my-kit", "type": "module", "exports": "./index.js" }\n`,
        "node_modules/my-kit/index.js": code,
      };
      return buildApp(writeApp({ imports: `import "my-kit";`, files }));
    };
    const without = await gameWith("");
    const unused = await gameWith(`import { Keys } from "@gwenjs/input";\n`);
    expect(unused.length - without.length).toBe(0);
  });

  it("a kit that returns input({...}) and exports its contexts writes its declarations, with no TS2883", () => {
    const { tsc, written } =
      declarations(`import { bind, defineAction, defineInputContext } from "@gwenjs/input";
import input from "@gwenjs/input/module";

const Jump = defineAction("Jump", { type: "button" });
export const platformer = defineInputContext("platformer", { priority: 0, bindings: [bind(Jump, "Space")] });
export const controls = (players: number) => input({ players, contexts: { platformer } });
`);
    expect(tsc).toEqual({ code: 0, text: "" });
    expect(written).toContain("InputModuleConfig");
    expect(written).toContain('InputContextDef<"platformer">');
  });

  it("a kit that exports the actions and the context of defineInputSchema does too", () => {
    const { tsc, written } = declarations(`import { defineInputSchema } from "@gwenjs/input";

export const { actions, context } = defineInputSchema("platformer", {
  priority: 0,
  actions: { Jump: { type: "button", bindings: ["Space"] } },
});
`);
    expect(tsc).toEqual({ code: 0, text: "" });
    expect(written).toContain('InputContextDef<"platformer">');
  });

  it("#65 A4 a kit that exports InputPlugin({...}) writes its declarations, with no TS2883", () => {
    const { tsc, written } = declarations(`import { InputPlugin } from "@gwenjs/input";

export const plugin = InputPlugin({ players: 1 });
`);
    expect(tsc).toEqual({ code: 0, text: "" });
    expect(written).toContain("InputServiceKey");
  });

  it.each([
    ["TouchGesture.Tap()", "GestureSource"],
    ['TouchGesture.Swipe({ direction: "left" })', "GestureSource"],
    ["TouchGesture.Pinch()", "GestureSource"],
    ["TouchGesture.Rotate()", "GestureSource"],
    ["MotionGesture.Shake()", "GestureSource"],
    ['MotionGesture.Tilt({ axis: "roll", degrees: 30 })', "GestureSource"],
    ['VirtualButton("fire")', "VirtualSource"],
  ])("#86 a kit that exports %s writes its declarations, with no TS2883", (source, type) => {
    const { tsc, written } = declarations(`import * as input from "@gwenjs/input";

export const source = input.${source};
`);
    expect(tsc).toEqual({ code: 0, text: "" });
    expect(written).toContain(type);
  });

  it("InputModuleConfig is imported from @gwenjs/input/module", () => {
    const { tsc } =
      declarations(`import input, { type InputModuleConfig } from "@gwenjs/input/module";

export const controls = (options: Pick<InputModuleConfig, "players">) => input(options);
`);
    expect(tsc).toEqual({ code: 0, text: "" });
  });
});

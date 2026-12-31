// Ticket #86: the lint applies the rules of the other GWEN repositories, to every file.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "gwen-input-lint-"));
afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

interface Config {
  readonly rules?: Readonly<Record<string, unknown>>;
}

const config: Config = JSON.parse(fs.readFileSync(path.join(root, "oxlint.json"), "utf8"));

/** The folders that `pnpm lint` reads. */
const LINTED = ["src", "tests", "fixtures", "scripts"];

/** The rules of renderer-canvas. Neither removed nor lowered. */
const RULES = {
  "no-unused-vars": "error",
  "no-var": "error",
  "prefer-const": "error",
  eqeqeq: "error",
  "no-console": "warn",
  "typescript/no-explicit-any": "error",
  "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
  "typescript/no-non-null-assertion": "error",
  "typescript/ban-ts-comment": [
    "error",
    { "ts-ignore": true, "ts-expect-error": "allow-with-description" },
  ],
};

interface Finding {
  readonly code: string;
  readonly severity: string;
  readonly filename: string;
}

/** The errors of oxlint on `paths`, how many files it read, and its exit code. `typescript(x)` reads `typescript/x`. */
function lint(configFile: string, paths: readonly string[]) {
  const bin = path.join(root, "node_modules/oxlint/bin/oxlint");
  const args = [bin, "--config", configFile, "--format", "json", ...paths];
  const run = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
  expect(run.stdout, "oxlint reads its configuration").toMatch(/^\{/);
  const report: { diagnostics: Finding[]; number_of_files: number } = JSON.parse(run.stdout);
  const { diagnostics, number_of_files: count } = report;
  const errors = diagnostics.filter(({ severity }) => severity === "error");
  return {
    exit: run.status,
    count,
    errors: errors.map(({ code, filename }) => ({
      rule: code.replace(/^eslint\((.*)\)$/, "$1").replace(/^(\w+)\((.*)\)$/, "$1/$2"),
      file: filename,
    })),
  };
}

describe("the rules of the lint (#86)", () => {
  it("are the only settings: no file is left out of a rule", () => {
    expect(Object.keys(config)).toEqual(["$schema", "rules", "env"]);
  });

  it("read every file of the folders, and no file fails one", () => {
    const args = ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...LINTED];
    const { stdout } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    const names = stdout.split("\n").filter((name) => /\.[cm]?[jt]sx?$/.test(name));
    const files = names.filter((name) => fs.existsSync(path.join(root, name)));
    expect(files).toContain("src/index.ts");
    expect(lint("oxlint.json", LINTED)).toEqual({ exit: 0, count: files.length, errors: [] });
  });

  it("are those of renderer-canvas, at the same level", () => {
    expect(config.rules).toEqual(RULES);
  });

  it("no comment turns a rule off", () => {
    const names = LINTED.flatMap((folder) =>
      fs
        .readdirSync(path.join(root, folder), { recursive: true, encoding: "utf8" })
        .map((name) => path.join(folder, name)),
    ).filter((name) => /\.[cm]?[jt]sx?$/.test(name));
    expect(names).toContain("src/index.ts");
    const off = names.filter((name) =>
      /(ox|es)lint-disable/.test(fs.readFileSync(path.join(root, name), "utf8")),
    );
    expect(off).toEqual([]);
  });

  it.each([
    ["typescript/no-explicit-any", "export const a: any = 1;"],
    ["typescript/consistent-type-assertions", "export const a = JSON.parse('1') as number;"],
    ["typescript/no-non-null-assertion", "export const a = (list: number[]) => list[0]!;"],
    ["no-unused-vars", "const a = 1;\nexport {};"],
  ])("a file that breaks %s stops the command", (rule, code) => {
    const file = path.join(temp, "new.ts");
    fs.writeFileSync(file, `${code}\n`);
    const { exit, errors } = lint("oxlint.json", [file]);
    expect({ exit, rules: errors.map((error) => error.rule) }).toEqual({ exit: 1, rules: [rule] });
  });

  it("`as const` is allowed", () => {
    const file = path.join(temp, "new.ts");
    fs.writeFileSync(file, 'export const a = ["b"] as const;\n');
    expect(lint("oxlint.json", [file])).toEqual({ exit: 0, count: 1, errors: [] });
  });
});

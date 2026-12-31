// Ticket #86: the lint applies the rules of the other GWEN repositories. The files that still fail
// one are named in the `overrides` of `oxlint.json`, one entry for each rule.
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
  readonly overrides?: readonly {
    readonly files: readonly string[];
    readonly rules: Readonly<Record<string, string>>;
  }[];
}

const config: Config = JSON.parse(fs.readFileSync(path.join(root, "oxlint.json"), "utf8"));
const overrides = config.overrides ?? [];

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

/**
 * The files that failed each rule when the lint took these rules. Nothing is added here: a file that
 * is fixed leaves `oxlint.json`, and no other file takes its place.
 */
const FIRST: Readonly<Record<string, readonly string[]>> = {
  eqeqeq: ["src/devices/gamepad.ts"],
  "typescript/no-explicit-any": [
    "tests/debug.test.ts",
    "tests/players.test.ts",
    "tests/sources.test.ts",
    "tests/touch.test.ts",
  ],
  "typescript/consistent-type-assertions": [
    "src/actions/define-input-schema.ts",
    "src/debug/debug-api.ts",
    "src/devices/gamepad.ts",
    "src/devices/gyro.ts",
    "src/devices/keyboard.ts",
    "src/devices/mouse.ts",
    "src/devices/touch.ts",
    "src/interactions/pipeline.ts",
    "src/players/binding-resolver.ts",
    "src/players/input-service.ts",
    "src/players/player-input.ts",
    "src/plugin/index.ts",
    "src/processors/pipeline.ts",
    "src/recording/playback.ts",
    "src/recording/recorder.ts",
    "src/recording/types.ts",
    "tests/conformance-composables.test.ts",
    "tests/conformance-module.test.ts",
    "tests/debug.test.ts",
    "tests/dev-overlay.test.ts",
    "tests/devices.test.ts",
    "tests/players.test.ts",
    "tests/processors.test.ts",
    "tests/sources.test.ts",
    "tests/touch.test.ts",
    "tests/virtual.test.ts",
  ],
  "typescript/no-non-null-assertion": [
    "src/plugin/index.ts",
    "tests/dev-overlay.test.ts",
    "tests/integration.test.ts",
    "tests/recording.test.ts",
    "tests/touch.test.ts",
    "tests/virtual.test.ts",
  ],
};

/** How many files still fail each rule. A number only goes down. */
const LEFT = {
  eqeqeq: 1,
  "typescript/no-explicit-any": 4,
  "typescript/consistent-type-assertions": 25,
  "typescript/no-non-null-assertion": 6,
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

const listed = overrides.flatMap(({ files, rules }) =>
  Object.keys(rules).flatMap((rule) => files.map((file) => `${rule} ${file}`)),
);

describe("the rules of the lint (#86)", () => {
  it("are the only settings, besides the list of the files left", () => {
    expect(Object.keys(config)).toEqual(["$schema", "rules", "env", "overrides"]);
    expect(new Set(overrides.flatMap(Object.keys))).toEqual(new Set(["files", "rules"]));
  });

  it("read every file of the folders", () => {
    const args = ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...LINTED];
    const { stdout } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    const names = stdout.split("\n").filter((name) => /\.[cm]?[jt]sx?$/.test(name));
    const files = names.filter((name) => fs.existsSync(path.join(root, name)));
    expect(files).toContain("src/index.ts");
    expect(lint("oxlint.json", LINTED).count).toBe(files.length);
  });

  it("are those of renderer-canvas, at the same level", () => {
    expect(config.rules).toEqual(RULES);
  });

  it("the list of the files left has the number written here, for each rule", () => {
    const left = overrides.map(({ files, rules }) => [Object.keys(rules), files.length]);
    expect(left).toEqual(Object.entries(LEFT).map(([rule, count]) => [[rule], count]));
  });

  it("no file takes the place of a fixed one", () => {
    const first = Object.entries(FIRST).flatMap(([rule, files]) =>
      files.map((file) => `${rule} ${file}`),
    );
    expect(listed.filter((entry) => !first.includes(entry))).toEqual([]);
  });

  it("each file of the list still fails its rule, and no other file fails one", () => {
    const strict = { ...config, overrides: [] };
    const file = path.join(temp, "strict.json");
    fs.writeFileSync(file, JSON.stringify(strict));
    const { errors } = lint(file, LINTED);
    const failing = new Set(errors.map(({ rule, file: name }) => `${rule} ${name}`));
    expect([...failing].sort()).toEqual([...listed].sort());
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
  ])("a file that is not in the list and breaks %s stops the command", (rule, code) => {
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

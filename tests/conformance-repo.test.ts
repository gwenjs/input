/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import ci from "../.github/workflows/ci.yml?raw";
import docs from "../.github/workflows/deploy-docs.yml?raw";
import releaseFile from "../.github/workflows/release.yml?raw";
import manifest from "../package.json";
import tsconfig from "../tsconfig.json";
import tsconfigTest from "../tsconfig.test.json";

const snapshots = import.meta.glob<string>("../public-api.snap.json", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** What can take a file away from oxfmt or oxlint. */
const ignores = import.meta.glob<string>(
  ["../.oxfmtrc*", "../.oxlintrc*", "../oxlint.json", "../.prettierignore", "../.eslintignore"],
  { query: "?raw", import: "default", eager: true },
);

const WORKFLOW =
  /uses: gwenjs\/gwen\/\.github\/workflows\/plugin-conformance\.yml@[0-9a-f]{40}\s*$/m;

describe("the repository runs the gwen conformance workflow", () => {
  it("calls the reusable workflow pinned by a full commit sha", () => {
    expect(ci).toMatch(WORKFLOW);
  });

  it("finds the gwen stack by commit with latest-run.mjs, never with gh run list", () => {
    const lookups = ci.match(
      /^ +run: node \.gwen-stack\/scripts\/stack\/latest-run\.mjs --branch "\$GWEN_REF" >> "\$GITHUB_OUTPUT"$/gm,
    );
    expect(ci).not.toContain("gh run list");
    expect(lookups).toHaveLength(2);
    expect(ci.match(/^ +run-id: \$\{\{ steps\.stack-run\.outputs\.run-id \}\}$/gm)).toHaveLength(2);
  });

  it("makes CI Status wait for the conformance job and fail on it", () => {
    expect(ci).toMatch(/needs: \[[^\]]*\bconformance\b[^\]]*\]/);
    expect(ci).toMatch(/needs\.conformance\.result/);
  });

  it("holds public-api.snap.json with the plugin, its hooks and the module entry", () => {
    expect(Object.keys(snapshots), "public-api.snap.json").toHaveLength(1);
    const snapshot: Record<string, { values: string[]; types: string[] }> = JSON.parse(
      Object.values(snapshots)[0] ?? "{}",
    );
    expect(snapshot["."]?.values).toEqual(expect.arrayContaining(["InputPlugin", "InputHooks"]));
    expect(Object.keys(snapshot)).toContain("./module");
  });
});

// A list of names leaves out the next file, and nobody is told (#80).
describe("the gates read the whole tests folder", () => {
  it("lint, format and format:check name the folder, and no file", () => {
    const { lint, format, "format:check": check } = manifest.scripts;
    expect([lint, format, check]).toEqual([
      "oxlint --config oxlint.json src tests fixtures scripts",
      "oxfmt src tests fixtures",
      "oxfmt --check src tests fixtures",
    ]);
  });

  it("the CI runs the lint, the format check and the types", () => {
    for (const gate of ["format:check", "lint", "typecheck"])
      expect(ci).toMatch(new RegExp(`^[^#\\n]*--cmd "pnpm ${gate}"`, "m"));
  });

  it("no configuration takes a file away from oxfmt or oxlint", () => {
    const taken = Object.entries(ignores).filter(
      ([file, text]) => file.endsWith("ignore") || text.includes("ignorePatterns"),
    );
    expect(Object.keys(ignores)).toContain("../oxlint.json");
    expect(taken.map(([file]) => file)).toEqual([]);
  });

  it("typecheck reads the folder, and src alone without the types of Node", () => {
    expect(manifest.scripts.typecheck).toBe("tsc --noEmit && tsc -p tsconfig.test.json");
    expect(tsconfigTest.include).toEqual(["src", "tests"]);
    // The second inherits the lists of the first.
    for (const config of [tsconfig, tsconfigTest]) {
      expect(config).not.toHaveProperty("exclude");
      expect(config).not.toHaveProperty("files");
    }
    expect(tsconfig.include).toEqual(["src"]);
    expect(tsconfig.compilerOptions.types).not.toContain("node");
  });
});

// These tests read the workflow text. They do not prove the GitHub run.
describe("the docs workflow", () => {
  it("the docs workflow installs without the @gwenjs stack pins", () => {
    expect(docs).not.toContain("setup-node-pnpm");
    expect(docs).toContain('startswith("@gwenjs/")');
    expect(docs).toContain(
      '("dependencies","devDependencies","peerDependencies","peerDependenciesMeta")',
    );
    expect(docs).toContain("pnpm install --no-frozen-lockfile --ignore-scripts");
    const strip = docs.indexOf('startswith("@gwenjs/")');
    const install = docs.indexOf("pnpm install --no-frozen-lockfile --ignore-scripts");
    expect(strip).toBeLessThan(install);
    expect(install).toBeLessThan(docs.indexOf("pnpm docs:build"));
  });

  it("the docs workflow builds on pull requests to main and deploys from main only", () => {
    expect(docs).toMatch(/pull_request:\s*\n\s*branches:\s*\[main\]/);
    expect(docs).toMatch(/^ {2}deploy:\n {4}if: github\.ref == 'refs\/heads\/main'$/m);
    const build = docs.slice(docs.indexOf("  build:\n"), docs.indexOf("  deploy:\n"));
    expect(build).toContain("run: pnpm docs:build");
    expect(build).not.toMatch(/^ {4}if:/m);
  });

  it("the docs workflow keeps pull request runs out of the pages concurrency group", () => {
    expect(docs).toContain(
      "group: ${{ github.event_name == 'pull_request' && format('pages-pr-{0}', github.event.number) || 'pages' }}",
    );
  });
});

// It reads the workflow text. It does not prove the GitHub run.
describe("the release workflow", () => {
  it("only a push on main of this repository starts a release", () => {
    const release = releaseFile.replace(/\s+/g, " ");
    expect(release).toContain("on: workflow_run:");
    expect(release).toContain("branches: [main]");
    // `branches` reads the name of the head: a branch of a fork can be named main too.
    expect(release).toContain(
      "release-please: name: Release Please runs-on: ubuntu-latest if: >- " +
        "github.event.workflow_run.conclusion == 'success' && " +
        "github.event.workflow_run.event == 'push' && " +
        "github.event.workflow_run.head_repository.full_name == github.repository permissions:",
    );
    // A skipped release job skips the job that needs it.
    expect(release).toContain(
      "publish: name: Publish to npm runs-on: ubuntu-latest needs: [release-please] if: needs.release-please.outputs.releases_created == 'true' permissions:",
    );
  });
});

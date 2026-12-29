/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import ci from "../.github/workflows/ci.yml?raw";
import docs from "../.github/workflows/deploy-docs.yml?raw";

const snapshots = import.meta.glob<string>("../public-api.snap.json", {
  query: "?raw",
  import: "default",
  eager: true,
});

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

  it("the docs workflow builds on pull requests to main and deploys only off them", () => {
    expect(docs).toMatch(/pull_request:\s*\n\s*branches:\s*\[main\]/);
    expect(docs).toMatch(/\n {2}deploy:\n {4}if: github\.event_name != 'pull_request'\n/);
  });

  it("the docs workflow keeps pull request runs out of the pages concurrency group", () => {
    expect(docs).toContain(
      "group: ${{ github.event_name == 'pull_request' && format('pages-pr-{0}', github.event.number) || 'pages' }}",
    );
  });
});

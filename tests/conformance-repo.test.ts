/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import ci from "../.github/workflows/ci.yml?raw";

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

import { describe, expect, it } from "vitest";
import packageJson from "../package.json";

interface Manifest {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const manifest: Manifest = packageJson;

describe("package.json", () => {
  it("peers @gwenjs/core and @gwenjs/kit on the hook-only range, which excludes 0.2.x", () => {
    expect(manifest.peerDependencies?.["@gwenjs/core"]).toBe("^1.0.0-alpha.0");
    expect(manifest.peerDependencies?.["@gwenjs/kit"]).toBe("^1.0.0-alpha.0");
  });

  it("peers @gwenjs/schema, which the augmentation targets", () => {
    expect(manifest.peerDependencies?.["@gwenjs/schema"]).toBe("^0.1.1");
  });

  it("lists no @gwenjs package in dependencies", () => {
    const names = Object.keys(manifest.dependencies ?? {}).filter((name) =>
      name.startsWith("@gwenjs/"),
    );
    expect(names).toEqual([]);
  });
});

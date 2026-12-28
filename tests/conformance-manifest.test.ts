import { describe, expect, it } from "vitest";
import packageJson from "../package.json";
import { InputPlugin } from "../src/index.js";

interface Manifest {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  gwen?: { type?: string; hookNamespace?: string; provides?: string[] };
}

const manifest: Manifest = packageJson;

describe("package.json", () => {
  it("peers @gwenjs/core and @gwenjs/kit on the hook-only range, which excludes 0.2.x", () => {
    expect(manifest.peerDependencies?.["@gwenjs/core"]).toBe("^1.0.0-alpha.0");
    expect(manifest.peerDependencies?.["@gwenjs/kit"]).toBe("^1.0.0-alpha.0");
  });

  it("peers @gwenjs/schema, which the augmentation targets", () => {
    expect(manifest.peerDependencies?.["@gwenjs/schema"]).toBe("^1.0.0-alpha.0");
  });

  it("lists no @gwenjs package in dependencies", () => {
    const names = Object.keys(manifest.dependencies ?? {}).filter((name) =>
      name.startsWith("@gwenjs/"),
    );
    expect(names).toEqual([]);
  });

  it("declares itself a plugin that owns the input hook namespace", () => {
    expect(manifest.gwen?.type).toBe("plugin");
    expect(manifest.gwen?.hookNamespace).toBe("input");
  });

  it("lists in gwen.provides the keys of the plugin built for 4 players", () => {
    expect(manifest.gwen?.provides).toEqual([...InputPlugin({ players: 4 }).provides]);
  });
});

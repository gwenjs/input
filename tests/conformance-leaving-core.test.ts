/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import packageJson from "../package.json";
import tsconfig from "../tsconfig.json";
import tsconfigTest from "../tsconfig.test.json";
import viteConfig from "../vite.config.ts?raw";
import vitestConfig from "../vitest.config.ts?raw";

// Rules of docs/kit/leaving-core.md (gwenjs/gwen v1-alpha).

const sources: Record<string, string> = {
  ...prefixed(
    "src/",
    import.meta.glob<string>("../src/**/*.ts", { query: "?raw", import: "default", eager: true }),
    "../src/",
  ),
  ...prefixed(
    "tests/",
    import.meta.glob<string>("./**/*.ts", { query: "?raw", import: "default", eager: true }),
    "./",
  ),
};

/** Keys the glob results by their path from the repository root. */
function prefixed(
  dir: string,
  files: Record<string, string>,
  from: string,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [dir + file.slice(from.length), text]),
  );
}

/** Test-only core entries: a file under tests/ may keep them. */
const TEST_ENTRIES = new Set(["@gwenjs/core/testing", "@gwenjs/core/node"]);

/** `import` / `export` statements that start a line (comments do not) and name the core. */
const CORE_IMPORT = /^(?:import|export)\b[^;]*?\bfrom\s+["'](@gwenjs\/core(?:\/[^"']*)?)["']/gm;

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  imports?: unknown;
}

interface TsConfig {
  compilerOptions?: { types?: string[]; [option: string]: unknown };
}

const manifest: Manifest = packageJson;

describe("leaving the code of @gwenjs/core", () => {
  it("imports the core in src and tests only through #gwen entries, the schema, core/testing and core/node", () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining(["src/plugin/hooks.ts", "tests/conformance-hooks.test.ts"]),
    );
    const offenders: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      for (const match of text.matchAll(CORE_IMPORT)) {
        const specifier = match[1] ?? "";
        if (file.startsWith("tests/") && TEST_ENTRIES.has(specifier)) continue;
        offenders.push(`${file}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("pins @gwenjs/core and @gwenjs/vite as the same exact dev dependency, outside dependencies, with no imports field", () => {
    const core = manifest.devDependencies?.["@gwenjs/core"];
    expect(core).toMatch(/^\d+\.\d+\.\d+-integration\.\d+\.g[0-9a-f]+$/);
    expect(manifest.devDependencies?.["@gwenjs/vite"]).toBe(core);
    expect(manifest.dependencies?.["@gwenjs/core"]).toBeUndefined();
    expect(manifest).not.toHaveProperty("imports");
  });

  it("resolves the #gwen entries with engineEntryAliases in the library build and in every test project", () => {
    for (const config of [viteConfig, vitestConfig]) {
      expect(config).toMatch(/import \{ engineEntryAliases \} from ["']@gwenjs\/vite["']/);
      expect(config).toMatch(/alias:\s*engineEntryAliases\(\)/);
    }
  });

  it("takes the editor types of the #gwen entries from @gwenjs/vite/virtual in every tsconfig", () => {
    const configs: TsConfig[] = [tsconfig, tsconfigTest];
    const types = configs.map((config) => config.compilerOptions?.types);
    expect(types[0] ?? []).toContain("@gwenjs/vite/virtual");
    // tsconfig.test.json inherits the list unless it redefines it.
    if (types[1] !== undefined) expect(types[1]).toContain("@gwenjs/vite/virtual");
  });
});

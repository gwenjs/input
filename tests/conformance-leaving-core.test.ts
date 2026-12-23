/// <reference types="vite/client" />
import ts from "@typescript/typescript6";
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

/** The types `text` takes from a `#gwen/*` entry. A type imported without the `type` keyword is not seen. */
function engineTypeImports(file: string, text: string): string[] {
  const found: string[] = [];
  const add = (name: string, from: ts.Node | undefined): void => {
    if (from === undefined || !ts.isStringLiteralLike(from)) return;
    if (from.text.startsWith("#gwen/")) found.push(`${file}: ${name} from ${from.text}`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const names = clause?.namedBindings;
      if (clause?.isTypeOnly) add(clause.getText(), node.moduleSpecifier);
      else if (names !== undefined && ts.isNamedImports(names)) {
        for (const name of names.elements)
          if (name.isTypeOnly) add(name.getText(), node.moduleSpecifier);
      }
    } else if (ts.isExportDeclaration(node)) {
      const names = node.exportClause;
      if (node.isTypeOnly) add(node.getText(), node.moduleSpecifier);
      else if (names !== undefined && ts.isNamedExports(names)) {
        for (const name of names.elements)
          if (name.isTypeOnly) add(name.getText(), node.moduleSpecifier);
      }
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.getText(), node.argument.literal);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return found;
}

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

  it("src takes no type from a #gwen entry: the engine type is GwenPluginEngine of @gwenjs/schema", () => {
    const files = Object.keys(sources).filter((file) => file.startsWith("src/"));
    expect(files.length, "src files").toBeGreaterThan(0);

    expect(files.flatMap((file) => engineTypeImports(file, sources[file] ?? ""))).toEqual([]);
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

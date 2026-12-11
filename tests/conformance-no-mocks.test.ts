/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import config from "../vitest.config.ts?raw";

const sources = import.meta.glob<string>("./*.test.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const mocks = import.meta.glob("./mocks/**");

describe("the suite runs on the real core", () => {
  it("vitest.config.ts aliases only the #gwen engine entries and tests/mocks does not exist", () => {
    const entries = /resolve:\s*\{\s*alias:\s*engineEntryAliases\(\)\s*\}/g;
    expect(config.replace(entries, ""), "vitest.config.ts").not.toMatch(/alias|resolve\s*:/);
    expect(Object.keys(mocks), "tests/mocks").toEqual([]);
  });

  it("no test file imports a mocks directory or mocks a @gwenjs package", () => {
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.endsWith("conformance-no-mocks.test.ts"))
      .filter(([, text]) => /\/mocks\/|vi\.(do)?[mM]ock\(\s*["']@gwenjs/.test(text))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });
});

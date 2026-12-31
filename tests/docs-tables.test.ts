/// <reference types="vite/client" />
// The tables of the processors and of the interactions named functions and options that do not exist.
import { expect, it } from "vitest";
import * as interactions from "../src/interactions/index.js";
import * as processors from "../src/processors/index.js";

const pages = import.meta.glob<string>("../docs/{api,fr/api}/define-action.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
const factories = { ...processors, ...interactions };
const names = Object.keys(factories).filter((name) => !name.endsWith("Pipeline"));

it.each(["../docs/api/define-action.md", "../docs/fr/api/define-action.md"])(
  "%s names each processor and interaction, with its options",
  (page) => {
    // A row starts with a call: | `Tap({ maxDuration })` |
    const rows = [...(pages[page] ?? "").matchAll(/^\| `([A-Z]\w+)\(([^`]*)\)` \|/gm)];
    expect(rows.map(([, name]) => name).sort()).toEqual([...names].sort());
    for (const [, name = "", params = ""] of rows) {
      const options = params.match(/\w+/g) ?? [];
      const values = Object.fromEntries(options.map((option) => [option, 1]));
      const args = params.startsWith("{") ? [values] : options.map(() => 1);
      const made: object = Reflect.apply(Reflect.get(factories, name), undefined, args);
      // What the factory makes holds each option, in this order. Only `action` has another name.
      const held = options.map((option) => (option === "action" ? "actionId" : option));
      expect([name, "_type", ...held]).toEqual([name, ...Object.keys(made)]);
    }
  },
);

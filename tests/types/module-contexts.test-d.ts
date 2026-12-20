import { defineConfig } from "@gwenjs/app";
import { expectTypeOf, test } from "vitest";
import { defineAction } from "../../src/actions/define-action.js";
import { Keys } from "../../src/constants/keys.js";
import { bind, type BindingEntry } from "../../src/contexts/binding.js";
import { defineInputContext } from "../../src/contexts/define-input-context.js";
import input from "../../src/module.js";

const Jump = defineAction("Jump", { type: "button" });
const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space)],
});
const menu = defineInputContext("menu", { priority: 10, bindings: [] });

type Call = NonNullable<Parameters<typeof input>[0]>;

test("input({ contexts, defaultActiveContexts }) is typed", () => {
  defineConfig({
    modules: [input({ contexts: [gameplay, menu], defaultActiveContexts: ["menu", "gameplay"] })],
  });
  expectTypeOf<
    NonNullable<Call["contexts"]>[number]["bindings"][number]
  >().toEqualTypeOf<BindingEntry>();
});

test("a typo in a context name of defaultActiveContexts is an error", () => {
  // @ts-expect-error "gamplay" is not the name of a context of `contexts`.
  input({ contexts: [gameplay, menu], defaultActiveContexts: ["gamplay"] });
});

test("a typo in a binding is an error", () => {
  const typo = defineInputContext("typo", {
    priority: 0,
    // @ts-expect-error `Keys.Spcae` does not exist.
    bindings: [bind(Jump, Keys.Spcae)],
  });
  input({ contexts: [typo] });
  const raw = { action: Jump, processors: [], interactions: [] };
  // @ts-expect-error a binding of `contexts` has a source.
  input({ contexts: [{ name: "raw", priority: 0, bindings: [raw] }] });
});

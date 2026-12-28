import { defineConfig } from "@gwenjs/app";
import { expectTypeOf, test } from "vitest";
import { defineAction } from "../../src/actions/define-action.js";
import { defineInputSchema } from "../../src/actions/define-input-schema.js";
import { Keys } from "../../src/constants/keys.js";
import { bind, type BindingEntry } from "../../src/contexts/binding.js";
import { defineInputContext } from "../../src/contexts/define-input-context.js";
import input from "../../src/module.js";
import { InputPlugin } from "../../src/plugin/index.js";

const Jump = defineAction("Jump", { type: "button" });
const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space)],
});
const menu = defineInputContext("menu", { priority: 10, bindings: [] });

type Call = NonNullable<Parameters<typeof input>[0]>;

test("input({ contexts, defaultActiveContexts }) is typed", () => {
  defineConfig({
    modules: [input({ contexts: { gameplay, menu }, defaultActiveContexts: ["menu", "gameplay"] })],
  });
  expectTypeOf<
    NonNullable<Call["contexts"]>[string]["bindings"][number]
  >().toEqualTypeOf<BindingEntry>();
});

test("a typo in a context name of defaultActiveContexts is an error", () => {
  // @ts-expect-error "gamplay" is not the name of a context of `contexts`.
  input({ contexts: { gameplay, menu }, defaultActiveContexts: ["gamplay"] });
});

test("a typo in a binding is an error", () => {
  const typo = defineInputContext("typo", {
    priority: 0,
    // @ts-expect-error `Keys.Spcae` does not exist.
    bindings: [bind(Jump, Keys.Spcae)],
  });
  input({ contexts: { typo } });
  const raw = { action: Jump, processors: [], interactions: [] };
  // @ts-expect-error a binding of `contexts` has a source.
  input({ contexts: { raw: { name: "raw", priority: 0, bindings: [raw] } } });
});

test("a key that is not the name of its context is an error, and so is a list", () => {
  // @ts-expect-error the context under `pause` is named "menu".
  input({ contexts: { gameplay, pause: menu } });
  // @ts-expect-error contexts are a record by name.
  input({ contexts: [gameplay, menu] });
});

test("InputPlugin({ contexts }) takes the same record, and a list is an error", () => {
  InputPlugin({ contexts: { gameplay, menu } });
  // @ts-expect-error contexts are a record by name.
  InputPlugin({ contexts: [gameplay, menu] });
});

test("a kit can spread its contexts beside those of the game", () => {
  const controls = { gameplay };
  input({ contexts: { ...controls, menu }, defaultActiveContexts: ["gameplay", "menu"] });
  const loose: NonNullable<Call["contexts"]> = { gameplay, menu };
  input({ contexts: loose, defaultActiveContexts: ["gameplay"] });
});

test("a context written before a spread that has the same name is an error", () => {
  const controls = { menu };
  // @ts-expect-error the spread overwrites `menu`.
  input({ contexts: { menu, ...controls } });
});

test("the context of defineInputSchema goes in under its name, with its bindings checked", () => {
  const { context: vehicle } = defineInputSchema("vehicle", {
    priority: 0,
    actions: { Horn: { type: "button", bindings: [Keys.H, { source: Keys.J }] } },
  });
  input({ contexts: { gameplay, vehicle }, defaultActiveContexts: ["vehicle"] });
  // @ts-expect-error the context under `car` is named "vehicle".
  input({ contexts: { car: vehicle } });
  // @ts-expect-error a binding is a source, or an object with a source.
  defineInputSchema("typo", { priority: 0, actions: { Horn: { type: "button", bindings: [{}] } } });
});

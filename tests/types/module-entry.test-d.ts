import { defineConfig } from "@gwenjs/app";
import { expectTypeOf, test } from "vitest";
import input from "../../src/module.js";

type Call = Parameters<typeof input>[0];

test("input options are the argument of the imported module value", () => {
  defineConfig({ modules: [input({ players: 2, devOverlay: true })] });
  expectTypeOf<{ players: number }>().toExtend<Call>();
  // @ts-expect-error `player` is not an input option.
  defineConfig({ modules: [input({ player: 2 })] });
  // @ts-expect-error `players` is a number.
  defineConfig({ modules: [input({ players: "2" })] });
});

test("a config has no top-level input section", () => {
  // @ts-expect-error the options reach the config through `input({ ... })` only.
  defineConfig({ modules: [input()], input: { players: 2 } });
});

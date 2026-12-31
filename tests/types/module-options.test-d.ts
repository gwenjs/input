// Ticket #122: `input({ ... })` takes each option of the plugin that JSON keeps, and no other.
import { expectTypeOf } from "vitest";
import type { InputPluginConfig } from "../../src/index.js";
import type { InputModuleConfig } from "../../src/module.js";

/** What JSON loses: a function, and so an object with a method. `unknown` can hold one. */
type Lost = ((...args: never[]) => unknown) | bigint | symbol;
type Kept<T> = T extends Lost ? never : T extends object ? { [K in keyof T]: Kept<T[K]> } : T;
type KeptKeys<T> = {
  [K in keyof T]-?: unknown extends T[K]
    ? never
    : NonNullable<T[K]> extends Kept<NonNullable<T[K]>>
      ? K
      : never;
}[keyof T];

expectTypeOf<keyof InputModuleConfig>().toEqualTypeOf<KeptKeys<InputPluginConfig>>();

// The rule itself: it tells a method, a callback, and plain data apart.
expectTypeOf<
  KeptKeys<{
    a?: number;
    b?: () => void;
    c: EventTarget;
    d?: { e: string[] } | null;
    f?: bigint;
    g?: symbol;
    h?: unknown;
    i?: { j: () => void };
  }>
>().toEqualTypeOf<"a" | "d">();

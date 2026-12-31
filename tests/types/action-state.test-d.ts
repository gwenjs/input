// The state that a game reads for an action it knows only in part (#86).
import { expectTypeOf, test } from "vitest";
import type { ActionRef, ActionState, ActionType } from "../../src/types.js";
import { useAction } from "../../src/index.js";

/** What `JSON.parse()` gives: a value of any type. */
type Parsed = ReturnType<typeof JSON.parse>;

test("an action of any type has one of the three states", () => {
  const read = (ref: ActionRef<Parsed>) => useAction(ref);
  expectTypeOf<ReturnType<typeof read>>().toEqualTypeOf<ActionState<ActionType>>();
  // @ts-expect-error a wrong name is refused.
  const typo = (ref: ActionRef<Parsed>) => useAction(ref).isPresed;
  void typo;
});

test("an action of two types has one of their two states", () => {
  const read = (ref: ActionRef<"button" | "axis1d">) => useAction(ref);
  expectTypeOf<ReturnType<typeof read>["type"]>().toEqualTypeOf<"button" | "axis1d">();
});

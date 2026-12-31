// Ticket #120: a `switch` on `reason` covers each item, and a file refused as a whole has no action.
import { expectTypeOf } from "vitest";
import type { BindingImportIssue, PlayerInput } from "../../src/index.js";

expectTypeOf<ReturnType<PlayerInput["importBindings"]>>().toEqualTypeOf<
  readonly BindingImportIssue[]
>();

/** No `default`: a reason that is not here makes the function return `undefined`, an error. */
export function text(issue: BindingImportIssue): string {
  switch (issue.reason) {
    case "unsupported-version":
    case "not-a-snapshot":
      // @ts-expect-error -- the file is refused: there is no action
      return issue.actionId;
    case "incomplete-entry":
      expectTypeOf(issue.actionId).toEqualTypeOf<string | undefined>();
      return issue.context ?? "";
    case "unknown-action":
    case "unknown-binding":
    case "unreadable-source":
    case "wrong-axes":
      expectTypeOf(issue.bindingIndex).toEqualTypeOf<number>();
      return issue.actionId;
  }
}

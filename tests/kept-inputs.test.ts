/** Ticket #121: a list of inputs that is kept between two frames is never an old one. */
import { expect, it } from "vitest";
import { KeptInputs } from "../src/players/kept-inputs.js";

it("the list is the same object until an answer changes", () => {
  const down = new Set(["b"]);
  const inputs = new KeptInputs(
    ["a"],
    ["b", "c"].map((input) => [input, () => down.has(input)]),
  );
  const first = inputs.now();
  expect(first).toEqual(["a", "b"]);
  expect(inputs.now()).toBe(first);
  down.add("c");
  expect(inputs.now()).toEqual(["a", "b", "c"]);
  expect(first).toEqual(["a", "b"]);
});

it("a test that throws leaves no old list for the next frame", () => {
  let broken = false;
  let down = false;
  const inputs = new KeptInputs(
    [],
    [
      ["a", () => down],
      [
        "b",
        () => {
          if (broken) throw new Error("a broken device");
          return false;
        },
      ],
    ],
  );
  expect(inputs.now()).toEqual([]);
  broken = down = true;
  expect(() => inputs.now()).toThrow("a broken device");
  broken = false;
  expect(inputs.now()).toEqual(["a"]);
});

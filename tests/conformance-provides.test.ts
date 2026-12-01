import { describe, expect, it } from "vitest";
import { InputPlugin } from "../src/index.js";

function provided(players?: number): string[] {
  const config = players === undefined ? {} : { players };
  return [...InputPlugin({ ...config, eventTarget: new EventTarget() }).provides];
}

describe("InputPlugin provides", () => {
  it("input and player:0 when no player count is set", () => {
    expect(provided()).toEqual(["input", "player:0"]);
  });

  it("input and one player key per player up to 4", () => {
    expect(provided(4)).toEqual(["input", "player:0", "player:1", "player:2", "player:3"]);
  });

  it("only input for 0, 5 and a fractional player count", () => {
    for (const players of [0, 5, 1.5]) {
      expect(provided(players), `${players} players`).toEqual(["input"]);
    }
  });
});

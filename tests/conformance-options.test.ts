import { afterEach, describe, expect, it } from "vitest";
import type { GwenEngine } from "@gwenjs/core";
import { createEngine } from "@gwenjs/core/node";
import { InputPlugin } from "../src/index.js";

const engines: GwenEngine[] = [];

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

function issues(players: number | undefined): readonly { path: string }[] {
  const config = players === undefined ? {} : { players };
  return InputPlugin({ ...config, eventTarget: new EventTarget() }).validateOptions();
}

describe("InputPlugin options", () => {
  it("validateOptions lists one issue on players for 0, 5, 1.5 and NaN and none for 1, 4 or unset", () => {
    for (const players of [0, 5, 1.5, Number.NaN]) {
      expect(
        issues(players).map((issue) => issue.path),
        `players ${players}`,
      ).toEqual(["players"]);
    }
    for (const players of [undefined, 1, 4]) {
      expect(issues(players), `players ${players}`).toEqual([]);
    }
  });

  it("an issue says what was expected and what was received", () => {
    const [issue] = InputPlugin({ players: 5, eventTarget: new EventTarget() }).validateOptions();
    expect(issue).toEqual({
      path: "players",
      expected: "an integer from 1 to 4",
      received: "5",
      owner: "@gwenjs/input",
    });
  });

  it("use() rejects CORE:PLUGIN_OPTIONS_INVALID naming players and installs nothing", async () => {
    const engine = await createEngine({ variant: "light", maxEntities: 64 });
    engines.push(engine);
    const outcome = await engine
      .use(InputPlugin({ players: 5, eventTarget: new EventTarget() }))
      .then(
        () => ({ rejected: false as const }),
        (error: unknown) => ({ rejected: true as const, error }),
      );
    expect(outcome.rejected, "use() rejects").toBe(true);
    const error = outcome.rejected ? outcome.error : undefined;
    expect(Reflect.get(Object(error), "code")).toBe("CORE:PLUGIN_OPTIONS_INVALID");
    expect(Reflect.get(Object(error), "plugin")).toBe("@gwenjs/input");
    expect(String(Reflect.get(Object(error), "message"))).toContain(
      '"players" expected an integer from 1 to 4, received 5',
    );
    expect(engine.tryInject("input"), "nothing provided").toBeUndefined();
  });
});

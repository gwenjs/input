// Ticket #57: the check of two-axis sources is a dev check. Real builds: a game that lists input and
// calls its plugin in code too, built for production and for development.
import { afterAll, describe, expect, it } from "vitest";
import { buildApp, removeFolders, writeApp } from "./fixtures/app.js";

afterAll(removeFolders);

describe("the check of the sources in a build (#57, #65)", { timeout: 120_000 }, () => {
  it("is in a development build and not in a production build", async () => {
    const dir = writeApp({
      modules: "input()",
      imports: `import { InputPlugin } from "@gwenjs/input";`,
      body: `console.log(InputPlugin({ contexts: {} }));`,
    });
    // The axes of a source (#57, #65), the name of a key in place of its code (#65), and a code that
    // only the tables of this check hold: they must go with it.
    const holds = async (mode: string): Promise<boolean[]> => {
      const code = await buildApp(dir, mode);
      return ["one-axis source", "a key code for the action", "ScrollLock"].map((text) =>
        code.includes(text),
      );
    };
    expect([await holds("development"), await holds("production")]).toEqual([
      [true, true, true],
      [false, false, false],
    ]);
  });
});

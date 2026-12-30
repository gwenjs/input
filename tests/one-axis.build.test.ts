// Ticket #57: the check of two-axis sources is a dev check. Real builds: a game that lists input and
// calls its plugin in code too, built for production and for development.
import { afterAll, describe, expect, it } from "vitest";
import { buildApp, removeFolders, writeApp } from "./fixtures/app.js";

afterAll(removeFolders);

describe("the check of two-axis sources in a build (#57)", { timeout: 120_000 }, () => {
  it("is in a development build and not in a production build", async () => {
    const dir = writeApp({
      modules: "input()",
      imports: `import { InputPlugin } from "@gwenjs/input";`,
      body: `console.log(InputPlugin({ contexts: {} }));`,
    });
    const holds = async (mode: string): Promise<boolean> =>
      (await buildApp(dir, mode)).includes("one-axis source");
    expect([await holds("development"), await holds("production")]).toEqual([true, false]);
  });
});

import { describe, expect, it } from "vitest";
import type { GwenKit, PluginDeclaration } from "@gwenjs/kit/module";
import { InputPlugin } from "../src/index.js";
import inputModule from "../src/module.js";

const PLAYER_KEYS = ["player:0", "player:1", "player:2", "player:3"];

/** What the input module never calls. */
const refused = (): never => {
  throw new Error("the input module declares its plugin and its auto-imports, nothing else");
};

/** A kit that keeps what the module declares. `module-contexts.build.test.ts` has the one of a build. */
function recordingKit() {
  const added: PluginDeclaration[] = [];
  const kit: GwenKit = {
    addPlugin: (declaration) => void added.push(declaration),
    addAutoImports: () => {},
    addVitePlugin: refused,
    addSourceTransform: refused,
    useFeature: refused,
    extendViteConfig: refused,
    hook: refused,
    options: {},
  };
  return { added, kit };
}

describe("the input module", () => {
  it("declares the plugin by path, name and provides, never as an instance", async () => {
    const { added, kit } = recordingKit();
    await inputModule.setup({ players: 2 }, kit);
    expect(added).toEqual([
      {
        src: "@gwenjs/input",
        export: "InputPlugin",
        name: "@gwenjs/input",
        provides: ["input", "player:0", "player:1"],
        options: { players: 2 },
      },
    ]);
  });

  it("declares the same provides as the plugin instance for 1, 2 and 4 players", async () => {
    for (const players of [1, 2, 4]) {
      const { added, kit } = recordingKit();
      await inputModule.setup({ players }, kit);
      const expected = ["input", ...PLAYER_KEYS.slice(0, players)];
      expect(
        added.map(({ provides }) => provides),
        `${players} players: declaration`,
      ).toEqual([expected]);
      expect([...InputPlugin({ players }).provides], `${players} players: instance`).toEqual(
        expected,
      );
    }
  });

  it("owns the key input and takes its options as the argument of the module value", () => {
    const call = inputModule({ players: 2, devOverlay: true });
    expect(inputModule.meta.configKey).toBe("input");
    expect(call.options).toEqual({ players: 2, devOverlay: true });
  });

  it("validates the options of the module section with the issues of the plugin", () => {
    expect(inputModule.validate?.({ players: 5 }), "players 5").toEqual([
      {
        path: "players",
        expected: "an integer from 1 to 4",
        received: "5",
        owner: "@gwenjs/input",
      },
    ]);
    expect(inputModule.validate?.({ players: 4 }), "players 4").toEqual([]);
  });
});

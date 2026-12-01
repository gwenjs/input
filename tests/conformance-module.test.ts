import { describe, expect, it } from "vitest";
import type { GwenKit } from "@gwenjs/kit/module";
import type { GwenModuleOptions } from "@gwenjs/schema";
import { InputPlugin } from "../src/index.js";
import inputModule from "../src/module.js";

const PLAYER_KEYS = ["player:0", "player:1", "player:2", "player:3"];

interface Recording {
  readonly added: unknown[];
  readonly kit: GwenKit;
}

function recordingKit(): Recording {
  const added: unknown[] = [];
  const kit = {
    addPlugin: (declaration: unknown) => {
      added.push(declaration);
    },
    addAutoImports: () => {},
    addTypeTemplate: () => {},
  } as unknown as GwenKit;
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
      const declared = (added[0] as { provides: readonly string[] }).provides;
      const expected = ["input", ...PLAYER_KEYS.slice(0, players)];
      expect(declared, `${players} players: declaration`).toEqual(expected);
      expect([...InputPlugin({ players }).provides], `${players} players: instance`).toEqual(
        expected,
      );
    }
  });

  it("owns the top-level key input and types its options through GwenModuleOptions", () => {
    const options: GwenModuleOptions = { input: { players: 2, devOverlay: true } };
    expect(inputModule.meta.configKey).toBe("input");
    expect(options.input?.players).toBe(2);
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

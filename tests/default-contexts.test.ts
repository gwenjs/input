/// <reference types="vite/client" />
/**
 * Ticket #98, rule 5: with no `defaultActiveContexts` every context is active. When one would take
 * an input of another from the first frame, the options are refused, and the error gives the line
 * to write. Real engine, real plugin.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  ChordedWith,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadStick,
  InputPlugin,
  Keys,
} from "../src/index.js";
import type { BindingEntry, InputPluginConfig } from "../src/index.js";

const pages: Record<string, string> = import.meta.glob(
  ["../docs/guide/contexts.md", "../docs/fr/guide/contexts.md"],
  { query: "?raw", import: "default", eager: true },
);

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

/** The message of `engine.use()` for these options, `"used"` when they are accepted. */
async function use(options: InputPluginConfig): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  return handle.engine.use(InputPlugin({ eventTarget: new EventTarget(), ...options })).then(
    () => "used",
    (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
  );
}
type Levels = Record<string, readonly [priority: number, ...bindings: BindingEntry[]]>;
const contexts = (levels: Levels) =>
  Object.fromEntries(
    Object.entries(levels).map(([name, [priority, ...bindings]]) => [
      name,
      defineInputContext(name, { priority, bindings }),
    ]),
  );

const jump = defineAction("Jump", { type: "button" });
const ok = defineAction("Ok", { type: "button" });
const back = defineAction("Back", { type: "button" });
const pause = defineAction("Pause", { type: "button" });
const climb = defineAction("Climb", { type: "axis2d" });
const enter = bind(ok, Keys.Enter);
const game = [0, bind(jump, Keys.Enter)] as const;
const ctrl = { interactions: [AllOf(Keys.ControlLeft)] };
const arrows = bind(
  climb,
  Composite2D({
    up: Keys.ArrowUp,
    down: Keys.ArrowDown,
    left: Keys.ArrowLeft,
    right: Keys.ArrowRight,
  }),
);

describe("#98 a context that would take keys at the start", () => {
  it("is refused, and the error names the key, the action, the contexts and the line", async () => {
    const message = await use({ contexts: contexts({ game, menu: [10, enter] }) });
    expect(message).toContain('contexts.menu takes Enter from the action "Jump" of contexts.game');
    expect(message).toContain('write defaultActiveContexts: ["game"]');
  });

  it.each(Object.keys(pages))("%s shows this error", async (page) => {
    const gameplay = [0, bind(jump, Keys.Enter)] as const;
    const message = await use({ contexts: contexts({ gameplay, menu: [10, enter] }) });
    const lines = (pages[page] ?? "").split("```").find((block) => block.includes(" takes Enter"));
    expect(lines?.trim().split("\n")).toHaveLength(2);
    for (const line of lines?.trim().split("\n") ?? []) expect(message).toContain(line);
  });

  it.each<[string, readonly string[]]>([
    ["the game alone", ["game"]],
    ["both", ["game", "menu"]],
    ["none", []],
  ])("is accepted when the list is written: %s", async (_, active) => {
    const defaultActiveContexts = [...active];
    const levels = contexts({ game, menu: [10, enter] });
    expect(await use({ contexts: levels, defaultActiveContexts })).toBe("used");
  });

  it.each<[string, Levels]>([
    ["with the same priority", { game, menu: [0, enter] }],
    ["with other keys", { game, menu: [10, bind(ok, Keys.Escape)] }],
    ["with a shortcut", { game, menu: [10, bind(ok, Keys.Enter, ctrl)] }],
    [
      "with a key that is taken while another action is pressed",
      {
        game,
        menu: [
          10,
          bind(ok, Keys.Escape),
          bind(ok, Keys.Enter, { interactions: [ChordedWith(ok, "isPressed")] }),
        ],
      },
    ],
    ["with one context", { game }],
  ])("is accepted %s", async (_, levels) => {
    expect(await use({ contexts: contexts(levels) })).toBe("used");
  });

  it("is refused for one axis of a stick, and for a key of an AllOf", async () => {
    const { Left, LeftX } = GamepadStick;
    const stick = await use({
      contexts: contexts({
        game: [0, bind(climb, Left)],
        menu: [10, bind(defineAction("Turn", { type: "axis1d" }), LeftX)],
      }),
    });
    expect(stick).toContain('from the action "Climb" of contexts.game');
    const allOf = await use({
      contexts: contexts({
        game: [0, bind(jump, Keys.S, ctrl)],
        menu: [10, bind(ok, Keys.ControlLeft)],
      }),
    });
    expect(allOf).toContain('contexts.menu takes ControlLeft from the action "Jump"');
  });

  it("keeps every context that takes nothing, with those of a kit", async () => {
    const kit = contexts({ "platformer:controls": [0, arrows] });
    const message = await use({
      contexts: { ...contexts({ game: [0, bind(jump, Keys.X)], menu: [10, arrows] }), ...kit },
    });
    expect(message).toContain("of contexts.platformer:controls");
    expect(message).toContain('write defaultActiveContexts: ["game", "platformer:controls"]');
    expect(await use({ contexts: kit })).toBe("used");
  });

  it("writes each name as it is, with its comma", async () => {
    const levels = contexts({ "walk,run": game, swim: [0], menu: [10, enter] });
    const message = await use({ contexts: levels });
    expect(message).toContain('write defaultActiveContexts: ["walk,run", "swim"]');
  });

  it("names each one of two, and keeps neither", async () => {
    const dialog = [20, enter] as const;
    const message = await use({ contexts: contexts({ dialog, game, menu: [10, enter] }) });
    expect(message).toContain("contexts.dialog takes Enter");
    expect(message).toContain("contexts.menu takes Enter");
    expect(message).toContain('write defaultActiveContexts: ["game"]');
  });

  it("keeps a context that takes from a menu only: the menu is not in the line", async () => {
    const menu = [10, enter, bind(back, Keys.Escape)] as const;
    const levels = contexts({ game, menu, "kit:pause": [20, bind(pause, Keys.Escape)] });
    const message = await use({ contexts: levels });
    expect(message).toContain('write defaultActiveContexts: ["game", "kit:pause"]');
    expect(message).not.toContain("contexts.kit:pause takes");
    const defaultActiveContexts = ["game", "kit:pause"];
    expect(await use({ contexts: levels, defaultActiveContexts })).toBe("used");
  });

  it("is refused when the list is null, as with no list", async () => {
    const options: InputPluginConfig = { contexts: contexts({ game, menu: [10, enter] }) };
    // From JavaScript or JSON: the types refuse it.
    Object.assign(options, { defaultActiveContexts: null });
    expect(await use(options)).toContain("contexts.menu takes Enter");
  });

  it.each<[string, unknown, string]>([
    ["no value", undefined, "undefined"],
    ["null", null, "null"],
    ["NaN", Number.NaN, "NaN"],
    ["a text", "high", '"high"'],
    ["a symbol", Symbol("p"), "Symbol(p)"],
    ["an object with no prototype", Object.create(null), "object"],
  ])("is refused for a priority that is no number: %s", async (_, priority, received) => {
    const levels = contexts({ game, menu: [10, enter] });
    // From JavaScript, but for NaN: the types refuse it.
    Object.assign(levels, { menu: { ...levels["menu"], priority } });
    const message = await use({ contexts: levels });
    expect(message).toContain(`contexts.menu.priority" expected a number, received ${received}`);
    expect(message).not.toContain("takes Enter");
  });

  // From JavaScript, all of them: the types refuse them.
  it.each<[string, object, string]>([
    ["a value that is no context", { kit: null }, "contexts.kit"],
    [
      "a name that is not the key",
      { kit: { name: "hud", priority: 0, bindings: [] } },
      "contexts.kit",
    ],
    ["a priority", { kit: { name: "kit", priority: "20", bindings: [] } }, "contexts.kit.priority"],
    [
      "a binding",
      { kit: { name: "kit", priority: 0, bindings: [null] } },
      "contexts.kit.bindings.0",
    ],
    [
      "a list of a binding",
      { kit: { name: "kit", priority: 20, bindings: [{ ...enter, interactions: null }] } },
      "contexts.kit.bindings.0.interactions",
    ],
  ])("waits while the contexts have another mistake: %s", async (_, kit, path) => {
    const levels = contexts({ game, menu: [10, enter] });
    Object.assign(levels, kit);
    const message = await use({ contexts: levels });
    expect(message).toContain(`${path}" expected`);
    expect(message).not.toContain("defaultActiveContexts");
  });

  it("is told beside a mistake that is not in the contexts", async () => {
    const message = await use({ contexts: contexts({ game, menu: [10, enter] }), players: 9 });
    expect(message).toContain('"players" expected an integer from 1 to 4');
    expect(message).toContain('write defaultActiveContexts: ["game"]');
  });
});

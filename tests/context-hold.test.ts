/**
 * Ticket #98, rule 3: a key that is held when a context opens or closes is no press of another
 * context. Real engine, real input plugin, DOM events and a connected gamepad, in a game with no
 * scene. This file runs in two projects of vitest.config.ts: `unit`, and `scenes-off`, where the
 * build has no scene code.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  AllOf,
  bind,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  Hold,
  InputPlugin,
  Keys,
  MouseButton,
  Tap,
  Toggle,
} from "../src/index.js";
import type { ActionRef, BindingEntry } from "../src/index.js";

const jump = defineAction("ChJump", { type: "button" });
const ok = defineAction("ChOk", { type: "button" });
const other = defineAction("ChOther", { type: "button" });
const move = defineAction("ChMove", { type: "axis2d" });
const wasd = { up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D };

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
const axes = [0, 0, 0, 0];
const connect = (pads: readonly object[]): void => {
  Object.defineProperty(navigator, "getGamepads", { value: () => pads, configurable: true });
};
const south = (down: boolean): void => {
  buttons[GamepadButtons.South] = { pressed: down, touched: down, value: down ? 1 : 0 };
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  south(false);
  axes.fill(0);
  connect([]);
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

/** `game` and `menu` with these bindings, `active` at the start. */
async function boot(game: BindingEntry[], menu: BindingEntry[], active: string[], players = 1) {
  connect([{ index: 0, connected: true, axes, buttons }]);
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const target = new EventTarget();
  const contexts = {
    game: defineInputContext("game", { priority: 0, bindings: game }),
    menu: defineInputContext("menu", { priority: 10, bindings: menu }),
  };
  await handle.engine.use(
    InputPlugin({ contexts, defaultActiveContexts: active, eventTarget: target, players }),
  );
  await handle.engine.startExternal();
  const player = handle.engine.inject("input").player(0);
  const send = (type: string, code: string) =>
    target.dispatchEvent(
      code.startsWith("Key") || !/^\d$/.test(code)
        ? new KeyboardEvent(type === "down" ? "keydown" : "keyup", { code })
        : new MouseEvent(type === "down" ? "mousedown" : "mouseup", { button: Number(code) }),
    );
  return {
    player,
    input: handle.engine.inject("input"),
    down: (code: string) => send("down", code),
    up: (code: string) => send("up", code),
    /** One `<P|-><J|-><R|->` (pressed, just triggered, just released) for each frame. */
    async frames(ref: ActionRef<"button">, count: number): Promise<string[]> {
      const seen: string[] = [];
      for (let i = 0; i < count; i += 1) {
        await handle.engine.advance(1 / 60);
        const { isPressed, isJustTriggered, isJustReleased } = player.action(ref);
        seen.push(
          `${isPressed ? "P" : "-"}${isJustTriggered ? "J" : "-"}${isJustReleased ? "R" : "-"}`,
        );
      }
      return seen;
    },
  };
}

type World = Awaited<ReturnType<typeof boot>>;
/** The game closes the menu, as the guide shows. */
const closeMenu = ({ player }: World) => {
  player.deactivateContext("menu");
  player.activateContext("game");
};
const openMenu = ({ player }: World) => {
  player.deactivateContext("game");
  player.activateContext("menu");
};
const rest = ["---", "---"];

describe("#98 a source that is held when a context opens", () => {
  it.each([
    ["key", Keys.Enter, "Enter"],
    ["mouse button", MouseButton.Left, "0"],
    ["composite", Composite2D(wasd), "KeyW"],
  ])("a %s is no press before it is released once", async (_, source, code) => {
    const w = await boot([bind(jump, source)], [bind(ok, Keys.X)], ["menu"]);
    w.down(code);
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.up(code);
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.down(code);
    expect(await w.frames(jump, 2)).toEqual(["PJ-", "P--"]);
  });

  it("a gamepad button and a stick are no press either", async () => {
    const game = [bind(jump, GamepadButtons.South), bind(other, GamepadStick.Left)];
    const w = await boot(game, [], ["menu"]);
    south(true);
    axes[0] = 1;
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 2)).toEqual(rest);
    expect(await w.frames(other, 2)).toEqual(rest);
    south(false);
    axes[0] = 0;
    await w.frames(jump, 2);
    south(true);
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
    axes[0] = 1;
    expect(await w.frames(other, 1)).toEqual(["PJ-"]);
  });

  it("the menu that opens over the game is not validated, and the game keeps its press", async () => {
    const w = await boot([bind(jump, Keys.Enter)], [bind(ok, Keys.Enter)], ["game"]);
    w.down("Enter");
    await w.frames(jump, 2);
    w.player.activateContext("menu");
    expect(await w.frames(ok, 2)).toEqual(rest);
    expect(await w.frames(jump, 1)).toEqual(["P--"]);
    w.up("Enter");
    await w.frames(ok, 1);
    w.down("Enter");
    expect(await w.frames(ok, 1)).toEqual(["PJ-"]);
  });

  it("a press that no frame saw is no press: the menu opens in the listener of the key", async () => {
    const w = await boot([], [bind(ok, Keys.Enter), bind(other, Keys.X)], ["game"]);
    await w.frames(ok, 1);
    w.down("Enter");
    w.down("KeyX");
    w.up("KeyX");
    w.player.activateContext("menu");
    expect(await w.frames(ok, 1)).toEqual(["---"]);
    expect(await w.frames(other, 1)).toEqual(["---"]);
    w.up("Enter");
    await w.frames(ok, 1);
    w.down("Enter");
    expect(await w.frames(ok, 1)).toEqual(["PJ-"]);
  });

  it("a press after the menu opened is a press, in the same frame too", async () => {
    const w = await boot([], [bind(ok, Keys.Enter)], ["game"]);
    await w.frames(ok, 1);
    w.player.activateContext("menu");
    w.down("Enter");
    expect(await w.frames(ok, 2)).toEqual(["PJ-", "P--"]);
  });

  it("a key chosen with rebind() is the one that counts", async () => {
    const w = await boot([bind(jump, Keys.Space)], [], ["menu"]);
    w.player.rebind(jump, 0, Keys.F);
    w.down("KeyF");
    w.down("Space");
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.up("KeyF");
    await w.frames(jump, 1);
    w.down("KeyF");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });

  it("of two bindings of the action in two contexts, each one reads its own chosen key", async () => {
    const w = await boot([bind(jump, Keys.Space), bind(jump, Keys.Q)], [bind(jump, Keys.E)], []);
    w.player.rebind(jump, 1, Keys.F);
    w.player.rebind(jump, 2, Keys.G);
    for (const code of ["KeyF", "KeyG"]) w.down(code);
    await w.frames(jump, 1);
    w.player.activateContext("game");
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.up("KeyF");
    w.player.activateContext("menu");
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.up("KeyG");
    await w.frames(jump, 1);
    w.down("KeyG");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });

  it("Ctrl+S held asks for the release, S held alone too", async () => {
    const save = bind(jump, Keys.S, { interactions: [AllOf(Keys.ControlLeft)] });
    const w = await boot([save], [], ["menu"]);
    w.down("KeyS");
    await w.frames(jump, 1);
    closeMenu(w);
    w.down("ControlLeft");
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.up("KeyS");
    await w.frames(jump, 1);
    w.down("KeyS");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });

  it("Hold does not count the time before", async () => {
    const held = bind(jump, Keys.Enter, { interactions: [Hold({ holdTime: 0.03 })] });
    const w = await boot([held], [], ["menu"]);
    w.down("Enter");
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 6)).toEqual([...rest, ...rest, ...rest]);
  });

  it("the axis comes back at once", async () => {
    const w = await boot([bind(move, Composite2D(wasd))], [], ["game"]);
    w.down("KeyD");
    await w.frames(jump, 1);
    openMenu(w);
    await w.frames(jump, 1);
    const inMenu = w.player.action(move).value;
    closeMenu(w);
    await w.frames(jump, 1);
    expect([inMenu, w.player.action(move).value]).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
  });

  it("a context that is already active is not opened: its press goes on", async () => {
    const w = await boot([bind(jump, Keys.Enter)], [], ["game"]);
    w.down("Enter");
    await w.frames(jump, 2);
    w.player.activateContext("game");
    expect(await w.frames(jump, 2)).toEqual(["P--", "P--"]);
  });

  it("the other player keeps the press", async () => {
    const w = await boot([bind(jump, Keys.Enter)], [], ["menu"], 2);
    const second = w.input.player(1);
    second.activateContext("game");
    w.down("Enter");
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 1)).toEqual(["---"]);
    expect(second.action(jump).isPressed).toBe(true);
  });
});

describe("#98 a source that is held when a context closes", () => {
  it("its action has no later edge: released in the menu, nothing in the game", async () => {
    const w = await boot([bind(jump, Keys.Enter)], [], ["game"]);
    w.down("Enter");
    await w.frames(jump, 2);
    openMenu(w);
    expect(await w.frames(jump, 1)).toEqual(["---"]);
    w.up("Enter");
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 2)).toEqual(rest);
    w.down("Enter");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });

  it("a Tap that was going on has no later edge", async () => {
    const tap = bind(jump, Keys.Enter, { interactions: [Tap({ maxDuration: 1 })] });
    const w = await boot([tap], [], ["game"]);
    w.down("Enter");
    await w.frames(jump, 2);
    openMenu(w);
    w.up("Enter");
    await w.frames(jump, 2);
    closeMenu(w);
    expect(await w.frames(jump, 3)).toEqual(["---", "---", "---"]);
  });

  it("a Toggle that was on is still on", async () => {
    const crouch = bind(jump, Keys.C, { interactions: [Toggle()] });
    const w = await boot([crouch], [], ["game"]);
    w.down("KeyC");
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
    openMenu(w);
    w.up("KeyC");
    expect(await w.frames(jump, 1)).toEqual(["---"]);
    closeMenu(w);
    expect(await w.frames(jump, 2)).toEqual(["P--", "P--"]);
    w.down("KeyC");
    expect(await w.frames(jump, 1)).toEqual(["--R"]);
  });

  it("a Toggle that was held when its context closed takes the next press at once", async () => {
    const crouch = bind(jump, Keys.C, { interactions: [Toggle()] });
    const w = await boot([crouch], [], ["game"]);
    w.down("KeyC");
    await w.frames(jump, 1);
    openMenu(w);
    w.up("KeyC");
    await w.frames(jump, 1);
    closeMenu(w);
    w.down("KeyC");
    expect(await w.frames(jump, 1)).toEqual(["--R"]);
  });

  it("a stick released while its context is closed is not locked when it opens again", async () => {
    const w = await boot([bind(jump, GamepadStick.Left)], [], ["menu"]);
    axes[0] = 1;
    await w.frames(jump, 1);
    closeMenu(w);
    await w.frames(jump, 1);
    openMenu(w);
    axes[0] = 0;
    await w.frames(jump, 2);
    closeMenu(w);
    axes[0] = 1;
    expect(await w.frames(jump, 1)).toEqual(["PJ-"]);
  });

  it("one action on one key in both contexts: closing the menu is no second press", async () => {
    const w = await boot([bind(ok, Keys.Enter)], [bind(ok, Keys.Enter)], ["menu"]);
    w.down("Enter");
    expect(await w.frames(ok, 1)).toEqual(["PJ-"]);
    closeMenu(w);
    expect(await w.frames(ok, 3)).toEqual(["---", "---", "---"]);
  });

  it("one binding object in both contexts keeps its press when one of them opens or closes", async () => {
    const shared = bind(jump, Keys.Enter);
    const w = await boot([shared], [shared], ["game"]);
    w.down("Enter");
    await w.frames(jump, 1);
    w.player.activateContext("menu");
    expect(await w.frames(jump, 2)).toEqual(["P--", "P--"]);
    w.player.deactivateContext("menu");
    expect(await w.frames(jump, 2)).toEqual(["P--", "P--"]);
    w.up("Enter");
    expect(await w.frames(jump, 1)).toEqual(["--R"]);
  });
});

/**
 * Ticket #67: the press that chooses a control is not a press of its action. Real engine, real
 * input plugin, DOM events and a connected gamepad, in a game with no scene. This file runs in two
 * projects of vitest.config.ts: `unit`, and `scenes-off`, where the build has no scene code.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import {
  AllOf,
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadButtons,
  GamepadStick,
  InputPlugin,
  Keys,
  MouseButton,
  Press,
  VirtualButton,
} from "../src/index.js";
import type { ActionRef, BindingSource, InputPluginConfig } from "../src/index.js";
import { A, touchEvent } from "./fixtures/touch-world.js";

const attack = defineAction("RpAttack", { type: "button" });
const guard = defineAction("RpGuard", { type: "button" });
const save = defineAction("RpSave", { type: "button" });
const move = defineAction("RpMove", { type: "axis2d" });
const throttle = defineAction("RpThrottle", { type: "axis1d" });
const context = defineInputContext("rp", {
  priority: 0,
  bindings: [
    bind(attack, Keys.E),
    bind(guard, Keys.Q),
    bind(save, Keys.S, { interactions: [AllOf(Keys.ControlLeft), Press()] }),
    bind(throttle, Keys.W),
    bind(move, GamepadStick.Left),
  ],
});

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
const pad = (index: number, down: boolean): void => {
  buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
};
const connect = (pads: readonly object[]): void => {
  Object.defineProperty(navigator, "getGamepads", { value: () => pads, configurable: true });
};

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  buttons.forEach((_, index) => pad(index, false));
  connect([]);
  for (const handle of opened.splice(0).reverse()) await handle.dispose();
});

async function boot(options: InputPluginConfig = {}) {
  connect([{ index: 0, connected: true, axes: [0, 0, 0, 0], buttons }]);
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { rp: context },
      defaultActiveContexts: ["rp"],
      eventTarget: target,
      ...options,
    }),
  );
  await engine.startExternal();
  const { players } = engine.inject("input");
  const player = engine.inject("input").player(0);
  const key = (type: "keydown" | "keyup", code: string): boolean =>
    target.dispatchEvent(new KeyboardEvent(type, { code }));
  const mouse = (type: "mousedown" | "mouseup", button: number): boolean =>
    target.dispatchEvent(new MouseEvent(type, { button }));
  const frame = (): Promise<void> => engine.advance(1 / 60);
  /** `<P|-><T|-><R|->`: pressed, triggered, released, after one more frame. */
  const next = async (action: ActionRef<"button"> = attack): Promise<string> => {
    await frame();
    const s = player.action(action);
    return `${s.isPressed ? "P" : "-"}${s.isJustTriggered ? "T" : "-"}${s.isJustReleased ? "R" : "-"}`;
  };
  /** What a controls menu does: waits for a control, the player presses it with `down`. */
  const choose = async (down: () => void): Promise<BindingSource> => {
    const captured = player.captureNextInput();
    down();
    await frame();
    const source = await captured;
    if (source === null) throw new Error("nothing captured");
    return source;
  };
  return { target, players, player, key, mouse, frame, next, choose };
}
type Game = Awaited<ReturnType<typeof boot>>;

/** The player chooses a control and keeps it down for 2 frames, releases it, then presses it again. */
async function holdThenPress(game: Game, down: () => void, up: () => void) {
  const source = await game.choose(down);
  game.player.rebind(attack, 0, source);
  const held = [await game.next(), await game.next()];
  up();
  const released = await game.next();
  down();
  return { source, held, released, pressed: [await game.next(), await game.next()] };
}
const ONLY_THE_NEXT_PRESS = { held: ["---", "---"], released: "---", pressed: ["PT-", "P--"] };

describe("the press that chooses a control (#67)", () => {
  it("A1 a key kept down is not a press of the action until it is released and pressed again", async () => {
    const game = await boot();
    const seen = await holdThenPress(
      game,
      () => game.key("keydown", Keys.F),
      () => game.key("keyup", Keys.F),
    );
    expect(seen).toEqual({ source: Keys.F, ...ONLY_THE_NEXT_PRESS });
  });

  it("A2 the same for a mouse button", async () => {
    const game = await boot();
    const seen = await holdThenPress(
      game,
      () => game.mouse("mousedown", 0),
      () => game.mouse("mouseup", 0),
    );
    expect(seen).toEqual({ source: MouseButton.Left, ...ONLY_THE_NEXT_PRESS });
  });

  it("A2 the same for a gamepad button", async () => {
    const game = await boot();
    const seen = await holdThenPress(
      game,
      () => pad(GamepadButtons.South, true),
      () => pad(GamepadButtons.South, false),
    );
    expect(seen).toEqual({ source: GamepadButtons.South, ...ONLY_THE_NEXT_PRESS });
  });

  it("A3 a key that is up when rebind() is called presses the action at its next press", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    game.key("keyup", Keys.F);
    await game.frame();
    game.player.rebind(attack, 0, source);
    game.key("keydown", Keys.F);
    expect([await game.next(), await game.next()]).toEqual(["PT-", "P--"]);
  });
});

describe("when the menu calls rebind() (#67)", () => {
  it("some frames after the capture, with the key still down", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    for (let i = 0; i < 5; i += 1) await game.frame();
    game.player.rebind(attack, 0, source);
    const held = await game.next();
    game.key("keyup", Keys.F);
    await game.frame();
    game.key("keydown", Keys.F);
    expect([held, await game.next()]).toEqual(["---", "PT-"]);
  });

  it("right after a key or a mouse event, before a frame saw the press", async () => {
    const game = await boot();
    game.key("keydown", Keys.F);
    game.player.rebind(attack, 0, Keys.F);
    game.mouse("mousedown", 0);
    game.player.rebind(guard, 0, MouseButton.Left);
    const held = [await game.next(), await game.next(guard), await game.next()];
    game.key("keyup", Keys.F);
    game.mouse("mouseup", 0);
    await game.frame();
    game.key("keydown", Keys.F);
    game.mouse("mousedown", 0);
    await game.frame();
    expect([held, game.player.action(attack), game.player.action(guard)]).toMatchObject([
      ["---", "---", "---"],
      { isJustTriggered: true },
      { isJustTriggered: true },
    ]);
  });

  it("after a tap that no frame saw: only the next press counts", async () => {
    const game = await boot();
    const seen: string[] = [];
    for (const order of ["down, rebind, up", "down, up, rebind"]) {
      game.key("keydown", Keys.F);
      if (order === "down, up, rebind") game.key("keyup", Keys.F);
      game.player.rebind(attack, 0, Keys.F);
      game.key("keyup", Keys.F);
      seen.push(await game.next());
      game.key("keydown", Keys.F);
      seen.push(await game.next());
      game.key("keyup", Keys.F);
      await game.frame();
    }
    expect(seen).toEqual(["---", "PT-", "---", "PT-"]);
  });

  it("with a key that is up again: a press in the same frame counts", async () => {
    const game = await boot();
    game.key("keydown", Keys.F);
    game.key("keyup", Keys.F);
    game.player.rebind(attack, 0, Keys.F);
    game.key("keydown", Keys.F);
    expect([await game.next(), await game.next()]).toEqual(["PT-", "P--"]);
  });

  it("while it waits for the next control: a release seen by that capture counts", async () => {
    const game = await boot();
    const first = await game.choose(() => game.key("keydown", Keys.F));
    game.player.rebind(attack, 0, first);
    const second = await game.choose(() => {
      game.key("keyup", Keys.F);
      game.key("keydown", Keys.G);
    });
    game.key("keydown", Keys.F);
    expect([second, await game.next()]).toEqual([Keys.G, "PT-"]);
  });
});

describe("a virtual button given to rebind() (#67)", () => {
  it("a finger kept on it is not a press of the action until it leaves and comes back", async () => {
    const virtualButtons = [{ id: "fire", label: "Fire", position: { x: 50, y: 50 } }];
    const game = await boot({ touch: { forceVirtualControls: true, virtualButtons } });
    const button = document.getElementById("gwen-input-overlay")?.children[0];
    if (button === undefined) throw new Error("no virtual button");
    button.dispatchEvent(touchEvent("touchstart", [A], [A]));
    await game.frame();
    game.player.rebind(attack, 0, VirtualButton("fire"));
    const held = [await game.next(), await game.next()];
    button.dispatchEvent(touchEvent("touchend", [A], []));
    const released = await game.next();
    button.dispatchEvent(touchEvent("touchstart", [A], [A]));
    expect([held, released, await game.next()]).toEqual([["---", "---"], "---", "PT-"]);
  });
});

describe("what the rule keeps (#67)", () => {
  it("a key released and pressed again between two frames is a new press", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    game.player.rebind(attack, 0, source);
    await game.frame();
    game.key("keyup", Keys.F);
    game.key("keydown", Keys.F);
    expect([await game.next(), await game.next()]).toEqual(["PT-", "P--"]);
  });

  it("another action on the same key stays pressed", async () => {
    const game = await boot();
    game.key("keydown", Keys.Q);
    await game.frame();
    game.player.rebind(attack, 0, Keys.Q);
    await game.frame();
    expect([game.player.action(attack), game.player.action(guard)]).toMatchObject([
      { isPressed: false },
      { isPressed: true },
    ]);
  });

  it("with AllOf, the modifier pressed after the choice does not start the action", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    game.player.rebind(save, 0, source);
    await game.frame();
    game.key("keydown", Keys.ControlLeft);
    const held = await game.next(save);
    game.key("keyup", Keys.F);
    await game.frame();
    game.key("keydown", Keys.F);
    expect([held, await game.next(save)]).toEqual(["---", "PT-"]);
  });

  it("a composite with the chosen key reads 0 until none of its keys is down", async () => {
    const game = await boot();
    const arrows = { down: Keys.ArrowDown, left: Keys.ArrowLeft, right: Keys.ArrowRight };
    const up = await game.choose(() => game.key("keydown", Keys.I));
    if (typeof up !== "string") throw new Error("not a key");
    game.player.rebind(move, 0, Composite2D({ ...arrows, up }));
    game.key("keydown", Keys.K);
    game.player.rebind(throttle, 0, Composite({ negative: Keys.J, positive: Keys.K }));
    const read = async () => {
      await game.frame();
      const { x, y } = game.player.action(move).value;
      return [x, y, game.player.action(throttle).value];
    };
    const held = [await read(), await read()];
    // The player goes from the chosen key to another one of the composite: still waiting.
    game.key("keydown", Keys.ArrowLeft);
    game.key("keyup", Keys.I);
    held.push(await read());
    for (const code of [Keys.ArrowLeft, Keys.K]) game.key("keyup", code);
    const released = await read();
    for (const code of [Keys.I, Keys.K]) game.key("keydown", code);
    expect({ held, released, pressed: await read() }).toEqual({
      held: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
      released: [0, 0, 0],
      pressed: [0, -1, 1],
    });
  });

  it("the same action of another player stays pressed", async () => {
    const game = await boot({ players: 2 });
    const [one, two] = game.players;
    if (one === undefined || two === undefined) throw new Error("two players expected");
    two.rebind(attack, 0, Keys.F);
    game.key("keydown", Keys.F);
    await game.frame();
    one.rebind(attack, 0, Keys.F);
    await game.frame();
    expect([one.action(attack).isPressed, two.action(attack).isPressed]).toEqual([false, true]);
  });

  it("a window that loses the focus releases the key: the next press counts", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    game.player.rebind(attack, 0, source);
    window.dispatchEvent(new Event("blur"));
    const lost = await game.next();
    game.key("keydown", Keys.F);
    expect([lost, await game.next()]).toEqual(["---", "PT-"]);
  });

  it("an axis1d action on the chosen key reads 0 until the next press", async () => {
    const game = await boot();
    const source = await game.choose(() => game.key("keydown", Keys.F));
    game.player.rebind(throttle, 0, source);
    await game.frame();
    const held = { ...game.player.action(throttle) };
    game.key("keyup", Keys.F);
    await game.frame();
    game.key("keydown", Keys.F);
    await game.frame();
    expect([held, game.player.action(throttle)]).toMatchObject([
      { value: 0, rawValue: 0 },
      { value: 1, rawValue: 1 },
    ]);
  });
});

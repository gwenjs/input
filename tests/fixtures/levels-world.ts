/**
 * What the tests of the context priority (#98) share: a real engine (real WASM) with the real input
 * plugin, DOM events on its target and a connected gamepad, in a game with no scene.
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineInputContext, InputPlugin } from "../../src/index.js";
import type { ActionRef, BindingEntry, InputPluginConfig, PlayerInput } from "../../src/index.js";
import { makePad } from "./pad.js";

const opened: RealEngineHandle[] = [];
/** Call in `afterEach`: disposes every engine a test opened, and unplugs the gamepad. */
export async function closeLevels(): Promise<void> {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  if (first !== undefined) throw first;
}

/** The priority of a context, and its bindings. */
export type Level = readonly [priority: number, bindings: BindingEntry[]];

/** One context per name. All are active at the start, or `active`. */
export async function openLevels(
  levels: Record<string, Level>,
  active: string[] = Object.keys(levels),
  players = 1,
  more: InputPluginConfig = {},
) {
  const pad = makePad();
  Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  const target = new EventTarget();
  const contexts = Object.fromEntries(
    Object.entries(levels).map(([name, [priority, bindings]]) => [
      name,
      defineInputContext(name, { priority, bindings }),
    ]),
  );
  await handle.engine.use(
    InputPlugin({ contexts, defaultActiveContexts: active, eventTarget: target, players, ...more }),
  );
  await handle.engine.startExternal();
  const input = handle.engine.inject("input");
  const player = input.player(0);
  const mouse = /^mouse:button:(\d)$/;
  const send = (down: boolean, codes: string[]): void => {
    for (const code of codes) {
      const button = mouse.exec(code)?.[1];
      target.dispatchEvent(
        button === undefined
          ? new KeyboardEvent(down ? "keydown" : "keyup", { code })
          : new MouseEvent(down ? "mousedown" : "mouseup", { button: Number(button) }),
      );
    }
  };
  return {
    engine: handle.engine,
    input,
    player,
    pad,
    down: (...codes: string[]): void => send(true, codes),
    up: (...codes: string[]): void => send(false, codes),
    moveMouse(movementX: number, movementY: number): void {
      const event = new MouseEvent("mousemove");
      // jsdom has no `movementX`.
      Object.defineProperties(event, {
        movementX: { value: movementX },
        movementY: { value: movementY },
      });
      target.dispatchEvent(event);
    },
    /** The button of the gamepad with this number. */
    press: (button: number, pressed: boolean): void => {
      pad.buttons[button] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
    },
    /** Runs one frame. Gives what each action reads after it: see `readButton`. */
    async frame(...actions: ActionRef<"button">[]): Promise<string> {
      await handle.engine.advance(1 / 60);
      return actions.map((action) => readButton(player, action)).join(" ");
    },
  };
}

/** `<P|-><J|-><R|->`: pressed, just triggered, just released. */
export function readButton(player: PlayerInput, action: ActionRef<"button">): string {
  const { isPressed, isJustTriggered, isJustReleased } = player.action(action);
  return `${isPressed ? "P" : "-"}${isJustTriggered ? "J" : "-"}${isJustReleased ? "R" : "-"}`;
}

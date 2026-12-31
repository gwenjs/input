/**
 * Events that carry the name of an input and none of its values: a page or an extension can send
 * `new Event("keydown")`. They are not an input (#86). Real engine, real plugin, DOM events.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  Keys,
  MouseButton,
  MouseDelta,
  MouseWheel,
} from "../src/index.js";
import { closeWorlds, FRAME, openWorld } from "./fixtures/touch-world.js";

const jump = defineAction("PeJump", { type: "button" });
const zoom = defineAction("PeZoom", { type: "axis1d" });
const look = defineAction("PeLook", { type: "axis2d" });

afterEach(closeWorlds);

async function game() {
  const bindings = [bind(jump, Keys.Space), bind(zoom, MouseWheel()), bind(look, MouseDelta())];
  const w = await openWorld({ contexts: [defineInputContext("pe", { priority: 0, bindings })] });
  const input = w.handle.engine.inject("input");
  /** Sends the events, then runs one frame. */
  const send = async (...events: Event[]) => {
    for (const event of events) w.target.dispatchEvent(event);
    await w.handle.engine.advance(FRAME);
  };
  return { input, player: input.player(0), send };
}

describe("an event with no value is not an input (#86)", () => {
  it.each([
    ["no `code`", () => new Event("keydown")],
    ["an empty `code`", () => new KeyboardEvent("keydown", { code: "" })],
  ])("captureNextInput() waits for a real key after a keydown with %s", async (_name, event) => {
    const { player, send } = await game();
    const captured = player.captureNextInput();
    await send(event());
    await send(new Event("keyup"));
    await send(new KeyboardEvent("keydown", { code: Keys.K }));
    await send();
    expect(await captured).toBe(Keys.K);
  });

  it("a press of a key with an empty `code` is still seen, by a game that waits for any key", async () => {
    const { input, send } = await game();
    await send(new KeyboardEvent("keydown", { code: "" }));
    expect(input.keyboard.getJustPressedKeys()).toEqual([""]);
    await send(new Event("keyup"), new KeyboardEvent("keyup", { code: "" }), new Event("keydown"));
    expect(input.keyboard.getJustPressedKeys()).toEqual([]);
  });

  it("a mouse button with no number is not captured", async () => {
    const { player, send } = await game();
    const captured = player.captureNextInput();
    await send(new Event("mousedown"), new Event("mouseup"));
    await send(new KeyboardEvent("keydown", { code: Keys.K }));
    await send();
    expect(await captured).toBe(Keys.K);
  });

  it("a mouse event needs only the values that are read: a release with a button is enough", async () => {
    const { input, send } = await game();
    await send(new MouseEvent("mousedown", { button: 0 }));
    await send(new Event("mouseup"));
    const still = input.mouse.isButtonPressed(MouseButton.Left);
    await send(Object.assign(new Event("mouseup"), { button: 0 }));
    expect([still, input.mouse.isButtonPressed(MouseButton.Left)]).toEqual([true, false]);
    await send(Object.assign(new Event("mousemove"), { clientX: 7, clientY: 8 }));
    expect(input.mouse.position).toMatchObject({ x: 7, y: 8 });
  });

  it("a wheel with no `deltaY` leaves the axis at 0", async () => {
    const { player, send } = await game();
    await send(new Event("wheel"));
    expect(player.action(zoom).value).toBe(0);
  });

  it("a mousemove with no position leaves the axes at 0 and the pointer in place", async () => {
    const { input, player, send } = await game();
    await send(new MouseEvent("mousemove", { clientX: 30, clientY: 40 }));
    await send();
    await send(new Event("mousemove"));
    expect(player.action(look).value).toEqual({ x: 0, y: 0 });
    expect(input.mouse.position).toMatchObject({ x: 30, y: 40 });
  });

  it("a touch event with no finger is let through, with no error", async () => {
    const { input, send } = await game();
    const error = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener("error", error);
    const start = new Event("touchstart", { cancelable: true });
    await send(start, new Event("touchmove"), new Event("touchend"), new Event("touchcancel"));
    window.removeEventListener("error", error);
    expect(error).not.toHaveBeenCalled();
    expect([start.defaultPrevented, input.touch?.points.size]).toEqual([false, 0]);
  });
});

/**
 * Ticket #64: an action bound to `MouseButton.*` answers to the mouse, and only to it. Real engine,
 * real input plugin, DOM mouse events, and a connected gamepad read through `navigator.getGamepads`.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadButtons,
  Keys,
  MouseButton,
  Press,
  useMouse,
} from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import { closeWorlds, frame, openWorld, read, value, type World } from "./fixtures/touch-world.js";

const attack = defineAction("MbAttack", { type: "button" });
const jump = defineAction("MbJump", { type: "button" });
const zoom = defineAction("MbZoom", { type: "axis1d" });
const pan = defineAction("MbPan", { type: "axis2d" });

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
function pad(index: number, down: boolean): void {
  buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
}
const connect = (pads: readonly object[]): void => {
  Object.defineProperty(navigator, "getGamepads", { value: () => pads, configurable: true });
};
beforeEach(() => connect([{ index: 0, connected: true, axes: [0, 0, 0, 0], buttons }]));
afterEach(async () => {
  buttons.forEach((_, index) => pad(index, false));
  connect([]);
  await closeWorlds();
});

const world = (...bindings: BindingEntry[]): Promise<World> =>
  openWorld({ contexts: [defineInputContext("mb", { priority: 0, bindings })] });
const mouse = (w: World, type: "mousedown" | "mouseup", button: number): boolean =>
  w.target.dispatchEvent(new MouseEvent(type, { button }));
const player = (w: World) => w.handle.engine.inject("input").player(0);
/** What `attack` reads in a frame with the button down, then in a frame with it up. */
async function click(w: World, button: number): Promise<string[]> {
  mouse(w, "mousedown", button);
  await frame(w);
  const down = read(w, attack);
  mouse(w, "mouseup", button);
  await frame(w);
  return [down, read(w, attack)];
}
async function press(w: World, index: number): Promise<string[]> {
  pad(index, true);
  await frame(w);
  const down = read(w, attack);
  pad(index, false);
  await frame(w);
  return [down, read(w, attack)];
}
const PRESSED = ["PT-", "--R"];
const NOTHING = ["---", "---"];

describe("an action bound to a mouse button (#64)", () => {
  it("with a gamepad connected, a click presses it one time and gamepad button 0 does not", async () => {
    const w = await world(bind(attack, MouseButton.Left));
    const pads = await press(w, 0);
    mouse(w, "mousedown", 0);
    await frame(w);
    const seen = [read(w, attack)];
    await frame(w);
    seen.push(read(w, attack));
    mouse(w, "mouseup", 0);
    await frame(w);
    seen.push(read(w, attack));
    await frame(w);
    seen.push(read(w, attack));
    expect({ pads, seen }).toEqual({ pads: NOTHING, seen: ["PT-", "P--", "--R", "---"] });
  });

  it("each of the five buttons answers to its own number only", async () => {
    const seen: Record<string, number[]> = {};
    for (const [name, source] of Object.entries(MouseButton)) {
      const w = await world(bind(attack, source));
      const answers: number[] = [];
      for (let button = 0; button < 6; button += 1)
        if ((await click(w, button))[0] === "PT-") answers.push(button);
      seen[name] = answers;
    }
    expect(seen).toEqual({ Left: [0], Middle: [1], Right: [2], Back: [3], Forward: [4] });
  });

  it("a click between two frames is one press", async () => {
    const w = await world(bind(attack, MouseButton.Left));
    mouse(w, "mousedown", 0);
    mouse(w, "mouseup", 0);
    await frame(w);
    const seen = [read(w, attack)];
    await frame(w);
    seen.push(read(w, attack));
    expect(seen).toEqual(["-TR", "---"]);
  });

  it("a plain number stays a gamepad button", async () => {
    const w = await world(bind(attack, 0));
    expect({ click: await click(w, 0), pad: await press(w, 0) }).toEqual({
      click: NOTHING,
      pad: PRESSED,
    });
  });

  it("a button held at a scene change is not a press until it is released", async () => {
    const w = await world(
      bind(attack, MouseButton.Left, { interactions: [AllOf(MouseButton.Right), Press()] }),
    );
    mouse(w, "mousedown", 2);
    mouse(w, "mousedown", 0);
    await frame(w);
    const before = read(w, attack);
    await w.scenes.replace(w.other);
    await frame(w);
    const held = read(w, attack);
    mouse(w, "mouseup", 0);
    await frame(w);
    mouse(w, "mousedown", 0);
    await frame(w);
    expect([before, held, read(w, attack)]).toEqual(["PT-", "---", "PT-"]);
  });

  it("a button held at a scene change waits too without the button AllOf asks for (#137)", async () => {
    const w = await world(
      bind(attack, MouseButton.Left, { interactions: [AllOf(MouseButton.Right), Press()] }),
    );
    mouse(w, "mousedown", 0);
    await frame(w);
    const seen = [read(w, attack)];
    await w.scenes.replace(w.other);
    // The right button, then the left one let go, then pressed again.
    for (const [type, button] of [
      ["mousedown", 2],
      ["mouseup", 0],
      ["mousedown", 0],
    ] as const) {
      mouse(w, type, button);
      await frame(w);
      seen.push(read(w, attack));
    }
    expect(seen).toEqual(["---", "---", "---", "PT-"]);
  });
});

describe("a mouse button inside another source (#64)", () => {
  it("AllOf waits for the mouse button, not for the gamepad button of the same number", async () => {
    const w = await world(
      bind(attack, Keys.E, { interactions: [AllOf(MouseButton.Right), Press()] }),
    );
    w.target.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.E }));
    const pads = await press(w, 2);
    expect({ pads, right: await click(w, 2) }).toEqual({ pads: NOTHING, right: PRESSED });
  });

  it("Composite and Composite2D read mouse buttons", async () => {
    const [negative, positive] = [MouseButton.Left, MouseButton.Right];
    const w = await world(
      bind(zoom, Composite({ negative, positive })),
      bind(
        pan,
        Composite2D({ left: negative, right: positive, up: Keys.W, down: MouseButton.Middle }),
      ),
    );
    const seen: Array<[number, { x: number; y: number }]> = [];
    for (const button of [0, 2, 1]) {
      mouse(w, "mousedown", button);
      await frame(w);
      const { x, y } = player(w).action(pan).value;
      seen.push([value(w, zoom), { x, y }]);
      mouse(w, "mouseup", button);
    }
    expect(seen).toEqual([
      [-1, { x: -1, y: 0 }],
      [1, { x: 1, y: 0 }],
      [0, { x: 0, y: 1 }],
    ]);
  });
});

describe("a mouse button chosen by the player (#64)", () => {
  it("captureNextInput, a click, then rebind(): the action answers to the click", async () => {
    const w = await world(bind(attack, Keys.E));
    const captured = player(w).captureNextInput();
    await click(w, 0);
    const source = await captured;
    if (source === null) throw new Error("nothing captured");
    player(w).rebind(attack, 0, source);
    await frame(w);
    expect({ source, pad: await press(w, 0), click: await click(w, 0) }).toEqual({
      source: MouseButton.Left,
      pad: NOTHING,
      click: PRESSED,
    });
  });

  it("a saved gamepad button loads as a gamepad button, a saved mouse button as a mouse button", async () => {
    const seen: Record<string, unknown> = {};
    for (const [name, source] of [
      ["pad", GamepadButtons.South],
      ["mouse", MouseButton.Left],
    ] as const) {
      const first = await world(bind(attack, Keys.E));
      player(first).rebind(attack, 0, source);
      const saved = JSON.stringify(player(first).exportBindings());
      const w = await world(bind(attack, Keys.E));
      player(w).importBindings(JSON.parse(saved));
      seen[name] = { click: await click(w, 0), pad: await press(w, 0) };
    }
    expect(seen).toEqual({
      pad: { click: NOTHING, pad: PRESSED },
      mouse: { click: PRESSED, pad: NOTHING },
    });
  });

  it("its name in a rebinding screen is not the one of a gamepad button", async () => {
    const w = await world(
      bind(attack, MouseButton.Left),
      bind(jump, "mouse:button:7"),
      bind(jump, GamepadButtons.South),
    );
    const names = player(w)
      .getRemappableActions()
      .flatMap(({ bindings }) => bindings.map(({ displayName }) => displayName));
    expect(names).toEqual(["Left Button (Mouse)", "Button 7 (Mouse)", "South (Gamepad)"]);
  });
});

describe("useMouse() (#64)", () => {
  it("takes MouseButton.Left and the number 0 for the same button", async () => {
    const w = await world();
    const device = w.handle.engine.run(() => useMouse());
    const flags = (button: Parameters<typeof device.isButtonPressed>[0]) => [
      device.getButtonState(button),
      device.isButtonPressed(button),
      device.isButtonJustPressed(button),
      device.isButtonJustReleased(button),
    ];
    const seen: unknown[] = [];
    const note = () => seen.push([flags(MouseButton.Left), flags(0), flags(MouseButton.Right)]);
    mouse(w, "mousedown", 0);
    await frame(w);
    note();
    mouse(w, "mouseup", 0);
    await frame(w);
    note();
    const [down, up] = [
      ["justPressed", true, true, false],
      ["justReleased", false, false, true],
    ];
    const idle = ["idle", false, false, false];
    expect(seen).toEqual([
      [down, down, idle],
      [up, up, idle],
    ]);
  });
});

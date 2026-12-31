/**
 * Ticket #123: a gamepad moves one player. Real engine (real WASM), the real input plugin, and
 * gamepads that the game reads through `navigator.getGamepads`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  ChordedWith,
  defineAction,
  GamepadButtons,
  GamepadStick,
  Hold,
  Keys,
  Release,
  Smooth,
  Toggle,
} from "../src/index.js";
import type { DeviceType, PlayerInput } from "../src/index.js";
import { closeLevels, openLevels, readButton, type Level } from "./fixtures/levels-world.js";
import { makePad, type TestPad } from "./fixtures/pad.js";

const { South, East } = GamepadButtons;
const jump = defineAction("GoJump", { type: "button" });
const run = defineAction("GoRun", { type: "button" });
const throwIt = defineAction("GoThrow", { type: "button" });
const chord = defineAction("GoChord", { type: "button" });
const aim = defineAction("GoAim", { type: "button" });
const fire = defineAction("GoFire", { type: "button" });
const dash = defineAction("GoDash", { type: "button" });
const shot = defineAction("GoShot", { type: "button" });
const hop = defineAction("GoHop", { type: "button" });
const leap = defineAction("GoLeap", { type: "button" });
const crouch = defineAction("GoCrouch", { type: "button" });
const ok = defineAction("GoOk", { type: "button" });
const move = defineAction("GoMove", { type: "axis2d" });
const turn = defineAction("GoTurn", { type: "axis1d" });
const glide = defineAction("GoGlide", { type: "axis2d" });

const game: Record<string, Level> = {
  game: [
    0,
    [
      bind(jump, South),
      bind(run, Keys.Space),
      bind(throwIt, South, { interactions: [Release()] }),
      bind(chord, Keys.Space, { interactions: [{ _type: "allof", keys: [South] }] }),
      bind(aim, South),
      bind(aim, Keys.Q),
      bind(fire, Keys.F, { interactions: [ChordedWith(aim, "isPressed")] }),
      bind(dash, Keys.G, { interactions: [ChordedWith(run, "isPressed")] }),
      bind(shot, Keys.F, { interactions: [ChordedWith(aim, "isPressed"), Release()] }),
      bind(hop, Keys.H, { interactions: [ChordedWith(aim, "isPressed")] }),
      bind(crouch, South, { interactions: [Toggle()] }),
      bind(move, GamepadStick.Left),
      bind(glide, GamepadStick.Left, { processors: [Smooth(0.5)] }),
    ],
  ],
};

const warnings: string[] = [];
afterEach(async () => {
  await closeLevels();
  vi.restoreAllMocks();
  warnings.length = 0;
});

/** A game with `players` players and four gamepads. */
async function open(players: number, levels = game, active?: string[]) {
  vi.spyOn(console, "warn").mockImplementation((...told) => void warnings.push(told.join(" ")));
  const world = await openLevels(levels, active, players);
  const pads: (TestPad | null)[] = [makePad(0), makePad(1), makePad(2), makePad(3)];
  Object.defineProperty(navigator, "getGamepads", { value: () => pads, configurable: true });
  const press = (slot: number, pressed: boolean, button: number = South): void => {
    const pad = pads[slot];
    if (pad) pad.buttons[button] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
  };
  const all = Array.from({ length: players }, (_, i) => world.input.player(i));
  /** What the action reads now for each player: see `readButton`. */
  const now = (action = jump): string => all.map((player) => readButton(player, action)).join(" ");
  /** Runs one frame. Gives what the action reads after it. */
  const frame = async (action = jump): Promise<string> => {
    await world.frame();
    return now(action);
  };
  /** The players that a gamepad moves, by its stick. */
  const movedBy = async (slot: number): Promise<number[]> => {
    const pad = pads[slot];
    if (pad) pad.axes[0] = 1;
    await world.frame();
    const moved = all.filter((player) => player.action(move).value.x === 1);
    if (pad) pad.axes[0] = 0;
    return moved.map((player) => player.index);
  };
  return { ...world, all, pads, press, now, frame, movedBy };
}

describe("#123 at the start", () => {
  it.each([
    [1, [[0], [], [], []]],
    [2, [[1], [], [], []]],
    [4, [[1], [2], [3], []]],
  ])("%i player(s): each gamepad moves one player at most", async (players, expected) => {
    const w = await open(players);
    const moved = [await w.movedBy(0), await w.movedBy(1), await w.movedBy(2), await w.movedBy(3)];
    expect(moved).toEqual(expected);
  });

  it("two players and one gamepad: a button is of player 1, the keyboard is of both", async () => {
    const w = await open(2);
    w.press(0, true);
    w.down("Space");
    const jumps = await w.frame();
    expect([jumps, ...w.all.map((player) => readButton(player, run))]).toEqual([
      "--- PJ-",
      "PJ-",
      "PJ-",
    ]);
  });

  it("a gamepad that is unplugged and comes back is still of player 1", async () => {
    const w = await open(2);
    const pad = w.pads[0] ?? null;
    w.pads[0] = null;
    await w.frame();
    w.pads[0] = pad;
    w.press(0, true);
    expect(await w.frame()).toBe("--- PJ-");
  });

  it("the first gamepad is given to player 0 with one line, and no warning", async () => {
    const w = await open(2);
    w.input.player(1).assignDevice("keyboard+mouse");
    expect([await w.movedBy(0), warnings]).toEqual([[0], []]);
  });

  it("one function says whose each gamepad is, and a frame does not ask it", async () => {
    const w = await open(3);
    const owners = w.input.player(0)._gamepads;
    const whose = () => [0, 1, 2, 3].map((slot) => owners?.ownerOf(slot)?.index);
    const seen = [whose()];
    w.input.player(0).assignDevice("touch", 3);
    w.input.player(2).assignDevice("gamepad", 0);
    w.input.player(1).assignDevice("keyboard+mouse", 1);
    seen.push(whose());
    await w.frame();
    const asked = owners && vi.spyOn(owners, "ownerOf");
    await w.frame();
    expect({ seen, asked: asked?.mock.calls }).toEqual({
      seen: [
        [1, 2, undefined, undefined],
        [2, undefined, undefined, 0],
      ],
      asked: [],
    });
  });

  it("a menu that takes one axis of the stick leaves the other one to player 1 only", async () => {
    const menu: Level = [10, [bind(turn, "gamepad:stick:left:x")]];
    const w = await open(2, { ...game, menu });
    const pad = w.pads[0];
    if (pad) pad.axes = [1, 1, 0, 0];
    await w.frame();
    expect(w.all.map((player) => player.action(move).value)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
    ]);
  });

  it("captureNextInput() of player 0 does not take the gamepad of player 1", async () => {
    const w = await open(2);
    const got: string[] = [];
    void w.all[0]?.captureNextInput().then((source) => got.push(`0: ${String(source)}`));
    void w.all[1]?.captureNextInput().then((source) => got.push(`1: ${String(source)}`));
    w.press(0, true, East);
    await w.frame();
    w.down("KeyB");
    await w.frame();
    expect(got).toEqual([`1: ${East}`, "0: KeyB"]);
  });
});

describe("#123 assignDevice() in the middle of a game", () => {
  it("a held button is no press for the new player, and no edge for the old one", async () => {
    const w = await open(2);
    w.press(0, true);
    await w.frame();
    w.input.player(1).assignDevice("gamepad", 1);
    w.input.player(0).assignDevice("gamepad", 0);
    expect(await w.frame()).toBe("--- ---");
    expect(await w.frame()).toBe("--- ---");
    w.press(0, false);
    expect(await w.frame()).toBe("--- ---");
    w.press(0, true);
    expect(await w.frame()).toBe("PJ- ---");
  });

  it("what a release starts does not start for the old player", async () => {
    const w = await open(2);
    w.press(0, true);
    await w.frame(throwIt);
    w.input.player(0).assignDevice("gamepad", 0);
    expect(await w.frame(throwIt)).toBe("--- ---");
    w.press(0, false);
    await w.frame(throwIt);
    w.press(0, true);
    await w.frame(throwIt);
    w.press(0, false);
    expect(await w.frame(throwIt)).toBe("PJ- ---");
  });

  it("a key that waits for an action of the gamepad ends with it, and starts nothing", async () => {
    const w = await open(2);
    w.press(0, true);
    await w.frame();
    w.down("KeyF");
    const seen = [await w.frame(fire), await w.frame(shot)];
    w.input.player(0).assignDevice("gamepad", 0);
    seen.push(await w.frame(fire), w.now(shot));
    expect(seen).toEqual(["--- PJ-", "--- ---", "--- ---", "--- ---"]);
  });

  it("a key that waits for such a key ends too, with no edge, in any order", async () => {
    const last: Level = [
      -1,
      [bind(leap, Keys.L, { interactions: [ChordedWith(hop, "isPressed")] }), bind(ok, Keys.H)],
    ];
    const seen: string[] = [];
    // `leap` after `hop`, then before it: its context is registered first, and has the key of `hop`.
    for (const levels of [
      { ...game, last },
      { last, ...game },
    ]) {
      const w = await open(2, levels);
      w.press(0, true);
      w.down("KeyH", "KeyL");
      for (let i = 0; i < 4; i++) await w.frame();
      seen.push(w.now(hop), w.now(leap));
      w.input.player(0).assignDevice("gamepad", 0);
      seen.push(await w.frame(hop), w.now(leap), await w.frame(leap));
    }
    const once = ["--- P--", "--- P--", "--- ---", "--- ---", "--- ---"];
    expect(seen).toEqual([...once, ...once]);
  });

  it("a key that waits for an action goes on while another key holds this action", async () => {
    const w = await open(2);
    w.press(0, true);
    w.down("KeyQ", "KeyF");
    await w.frame(fire);
    w.input.player(0).assignDevice("gamepad", 0);
    expect([await w.frame(aim), w.now(fire), w.now(jump)]).toEqual([
      "P-- P--",
      "P-- P--",
      "--- ---",
    ]);
  });

  it("a key that the player replaced holds nothing", async () => {
    const w = await open(2);
    w.input.player(1).rebind(aim, 1, Keys.E);
    w.press(0, true);
    w.down("KeyQ", "KeyF");
    const seen = [await w.frame(fire)];
    w.input.player(0).assignDevice("gamepad", 0);
    seen.push(await w.frame(fire));
    expect(seen).toEqual(["PJ- PJ-", "P-- ---"]);
  });

  it("a key still waits for an action that the player took off the gamepad", async () => {
    const w = await open(2);
    w.input.player(1).rebind(aim, 0, Keys.E);
    w.press(0, true);
    w.down("KeyF");
    await w.frame();
    w.input.player(0).assignDevice("gamepad", 0);
    const seen = [await w.frame(jump)];
    w.down("KeyE");
    seen.push(await w.frame(fire));
    expect(seen).toEqual(["--- ---", "--- PJ-"]);
  });

  it("a Toggle that the player replaced is off when the player takes it back", async () => {
    const w = await open(2);
    w.press(0, true);
    await w.frame(crouch);
    w.press(0, false);
    await w.frame(crouch);
    w.input.player(1).rebind(crouch, 0, Keys.C);
    w.input.player(0).assignDevice("gamepad", 0);
    await w.frame(crouch);
    w.input.player(1).resetBindings();
    expect(await w.frame(crouch)).toBe("--- ---");
  });

  it("a key that waits for an action still waits for the player that had no gamepad", async () => {
    const w = await open(2);
    w.down("KeyF");
    await w.frame(fire);
    w.input.player(0).assignDevice("gamepad", 0);
    await w.frame(fire);
    w.press(0, true);
    expect(await w.frame(fire)).toBe("PJ- ---");
  });

  const waits = [ChordedWith(aim, "isPressed")];
  const play = [
    bind(aim, South),
    bind(fire, Keys.F, { interactions: waits }),
    bind(shot, Keys.F, { interactions: [...waits, Release()] }),
  ];
  const reopen = (player: PlayerInput): void => {
    player.deactivateContext("late");
    player.activateContext("late");
  };
  type Row = [why: string, levels: Record<string, Level>, open?: (player: PlayerInput) => void];
  it.each<Row>([
    [
      "its context is closed",
      { late: [0, [bind(aim, Keys.Q)]] },
      (p) => p.deactivateContext("late"),
    ],
    [
      "a higher context takes it",
      { late: [0, [bind(aim, Keys.Q)]], menu: [9, [bind(ok, Keys.Q)]] },
    ],
    ["its context opens again now", { late: [0, [bind(aim, Keys.Q)]] }, reopen],
    [
      "its Hold is not reached",
      { late: [0, [bind(aim, Keys.Q, { interactions: [Hold({ holdTime: 60 })] })]] },
    ],
  ])("a key that is down and does not hold the action: %s", async (_, levels, change) => {
    const w = await open(2, { play: [0, play], ...levels });
    w.press(0, true);
    w.down("KeyQ", "KeyF");
    await w.frame();
    const seen = [await w.frame(fire)];
    change?.(w.input.player(1));
    w.input.player(0).assignDevice("gamepad", 0);
    seen.push(await w.frame(fire), w.now(shot));
    expect(seen.map((read) => read.slice(4))).toEqual(["P--", "---", "---"]);
  });

  it("a key that waits for an action goes on while a Toggle holds this action", async () => {
    const toggle = bind(aim, Keys.Q, { interactions: [Toggle()] });
    const w = await open(2, { play: [0, [...play, toggle, bind(jump, South)]] });
    w.press(0, true);
    w.down("KeyQ", "KeyF");
    await w.frame();
    w.up("KeyQ");
    await w.frame();
    w.input.player(0).assignDevice("gamepad", 0);
    expect([await w.frame(fire), w.now(jump)]).toEqual(["P-- P--", "--- ---"]);
  });

  it("a key that waits for an action of the keyboard goes on for the old player", async () => {
    const w = await open(2);
    w.press(0, true);
    w.down("Space", "KeyG");
    await w.frame(dash);
    w.input.player(0).assignDevice("gamepad", 0);
    expect([await w.frame(dash), await w.frame(jump)]).toEqual(["P-- P--", "--- ---"]);
  });

  it("a key that waits for an action of the keyboard only still waits for the old player", async () => {
    const w = await open(2);
    w.press(0, true);
    w.down("KeyG");
    await w.frame(dash);
    w.input.player(0).assignDevice("gamepad", 0);
    await w.frame(dash);
    w.down("Space");
    await w.frame(dash);
    expect([await w.frame(dash), w.now(jump)]).toEqual(["P-- P--", "--- ---"]);
  });

  it("a Toggle is off again for the old player", async () => {
    const w = await open(2);
    w.press(0, true);
    const seen = [await w.frame(crouch)];
    w.press(0, false);
    seen.push(await w.frame(crouch));
    w.input.player(0).assignDevice("gamepad", 0);
    seen.push(await w.frame(crouch));
    expect(seen).toEqual(["--- PJ-", "--- P--", "--- ---"]);
  });

  it("a held button is no press for a chord with a key", async () => {
    const w = await open(2);
    w.press(0, true);
    w.down("Space");
    expect(await w.frame(chord)).toBe("--- PJ-");
    w.input.player(0).assignDevice("gamepad", 0);
    expect(await w.frame(chord)).toBe("--- ---");
    w.press(0, false);
    await w.frame(chord);
    w.press(0, true);
    // The source is the key (#137): the button is only its condition.
    expect(await w.frame(chord)).toBe("--- ---");
    w.up("Space");
    await w.frame(chord);
    w.down("Space");
    expect(await w.frame(chord)).toBe("PJ- ---");
  });

  it("a held key waits too when the button of its AllOf is up (#137)", async () => {
    const w = await open(2);
    w.down("Space");
    await w.frame(chord);
    w.input.player(0).assignDevice("gamepad", 0);
    await w.frame(chord);
    w.press(0, true);
    const held = await w.frame(chord);
    w.up("Space");
    await w.frame(chord);
    w.down("Space");
    expect([held, await w.frame(chord)]).toEqual(["--- ---", "PJ- ---"]);
  });

  it("a held button that the new player chose with rebind() is no press", async () => {
    const w = await open(2);
    w.input.player(0).rebind(jump, 0, East);
    w.press(0, true, East);
    await w.frame();
    w.input.player(0).assignDevice("gamepad", 0);
    const held = await w.frame();
    w.press(0, false, East);
    await w.frame();
    w.press(0, true, East);
    expect([held, await w.frame()]).toEqual(["--- ---", "PJ- ---"]);
  });

  it("a held key goes on for both players", async () => {
    const w = await open(2);
    w.down("Space");
    w.press(0, true);
    await w.frame(run);
    w.input.player(0).assignDevice("gamepad", 0);
    expect([await w.frame(run), ...w.all.map((player) => readButton(player, jump))]).toEqual([
      "P-- P--",
      "---",
      "---",
    ]);
  });

  it("a stick moves the new player at once, and the old one no more, smoothed or not", async () => {
    const w = await open(2);
    const pad = w.pads[0];
    if (pad) pad.axes[0] = 1;
    const read = () => w.all.map((p) => [p.action(move).value.x, p.action(glide).value.x]);
    await w.frame();
    const start = read()[1];
    for (let i = 0; i < 20; i++) await w.frame();
    w.input.player(0).assignDevice("gamepad", 0);
    await w.frame();
    // `Smooth` starts from 0 for the new player, as it did for the old one.
    expect(read()).toEqual([start, [0, 0]]);
  });

  it("a menu of each player that takes the held button: nobody presses, open or closed", async () => {
    const levels: Record<string, Level> = { ...game, menu: [10, [bind(ok, South)]] };
    const w = await open(2, levels, ["game"]);
    w.press(0, true);
    await w.frame();
    for (const player of w.all) player.activateContext("menu");
    await w.frame();
    w.input.player(0).assignDevice("gamepad", 0);
    const seen = [await w.frame(ok), await w.frame(jump)];
    for (const player of w.all) player.deactivateContext("menu");
    seen.push(await w.frame(jump));
    w.press(0, false);
    seen.push(await w.frame(jump));
    w.press(0, true);
    seen.push(await w.frame(jump));
    expect(seen).toEqual(["--- ---", "--- ---", "--- ---", "--- ---", "PJ- ---"]);
  });

  it.each([
    ["player 0 first", [0, 1]],
    ["player 1 first", [1, 0]],
  ])("two gamepads that change hands: %s", async (_, order) => {
    const w = await open(2);
    w.input.player(0).assignDevice("gamepad", 1);
    w.press(0, true);
    w.press(1, true);
    const before = await w.frame();
    for (const player of order) w.input.player(player).assignDevice("gamepad", player);
    const held = await w.frame();
    w.press(0, false);
    w.press(1, false);
    await w.frame();
    w.press(1, true);
    expect({ before, held, after: await w.frame(), warnings }).toEqual({
      before: "PJ- PJ-",
      held: "--- ---",
      after: "--- PJ-",
      warnings: [],
    });
  });

  it("another engine keeps its own players", async () => {
    const first = await open(2);
    const second = await open(2);
    first.input.player(0).assignDevice("gamepad", 0);
    second.press(0, true);
    expect([await first.frame(), await second.frame()]).toEqual(["PJ- ---", "--- PJ-"]);
  });
});

describe("#123 two players of type gamepad with one slot", () => {
  it.each([
    ["player 0", 0, "PJ- ---", "player 1"],
    ["player 1", 1, "--- PJ-", "player 0"],
  ])("the last one assigned reads it: %s", async (name, last, read, other) => {
    const w = await open(2);
    w.input.player(1 - last).assignDevice("gamepad", 2);
    w.input.player(last).assignDevice("gamepad", 2);
    expect(warnings).toEqual([]);
    w.press(2, true);
    expect(await w.frame()).toBe(read);
    // Both keep what the game asked for.
    const asked = { type: "gamepad", slot: 2 };
    expect(w.all.map((player) => player.assignedDevice)).toEqual([asked, asked]);
    await w.frame();
    // The same call again changes nothing: what is held goes on, and the warning is told once.
    w.input.player(last).assignDevice("gamepad", 2);
    expect(await w.frame()).toBe(read.replace("J", "-"));
    expect(warnings).toEqual([
      expect.stringMatching(new RegExp(`${name} .*${other} .*slot 2.*${name} reads it`)),
    ]);
  });

  it.each<[DeviceType, number]>([
    ["gamepad", 1],
    ["touch", 0],
  ])("the last one leaves for %s %i: the gamepad is of the other one again", async (type, slot) => {
    const w = await open(2);
    w.input.player(0).assignDevice("gamepad", 0);
    w.press(0, true);
    const seen = [await w.frame()];
    w.input.player(0).assignDevice(type, slot);
    seen.push(await w.frame());
    w.press(0, false);
    seen.push(await w.frame());
    w.press(0, true);
    seen.push(await w.frame());
    expect(seen).toEqual(["PJ- ---", "--- ---", "--- ---", "--- PJ-"]);
  });

  it("a second conflict after a good exchange is told again", async () => {
    const w = await open(2);
    for (const slot of [0, 1, 0]) {
      w.input.player(0).assignDevice("gamepad", slot);
      await w.frame();
    }
    expect(warnings.length).toBe(2);
  });
});

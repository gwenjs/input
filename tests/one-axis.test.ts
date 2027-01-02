/**
 * Ticket #57: one axis of an on-screen joystick drives a one-axis action, and a source of two axes
 * bound to one is refused. Ticket #65, points 1 and 2: `rebind()` and `importBindings()` refuse it
 * too, and a source with no two axes on an `axis2d` action is refused the same way. Real engine, real input plugin, DOM touch events on the joystick.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadStick,
  GyroAxis,
  Invert,
  Keys,
  MouseButton,
  MouseDelta,
  MousePressPosition,
  MouseReleasePosition,
  MouseWheel,
  MotionGesture,
  Scale,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
} from "../src/index.js";
import type { ActionRef, BindingSource } from "../src/index.js";
import {
  closeWorlds,
  frame,
  openWorld,
  touchEvent,
  value,
  type Finger,
  type World,
} from "./fixtures/touch-world.js";

const steer = defineAction("OaSteer", { type: "axis1d" });
const climb = defineAction("OaClimb", { type: "axis1d" });
const tuned = defineAction("OaTuned", { type: "axis1d" });
const move = defineAction("OaMove", { type: "axis2d" });
const context = defineInputContext("oa", {
  priority: 0,
  bindings: [
    bind(steer, VirtualJoystick("stick", { axis: "x" })),
    bind(steer, Keys.ArrowLeft),
    bind(climb, VirtualJoystick("stick", { axis: "y" })),
    bind(tuned, VirtualJoystick("stick", { axis: "x" }), { processors: [Invert(), Scale(0.5)] }),
    bind(move, VirtualJoystick("stick")),
  ],
});
const options = { contexts: [context], joysticks: ["stick"] };

/** In jsdom the joystick is at 0,0: the place of the finger is the push. */
const finger = (x: number, y: number): Finger => ({ id: 1, x, y });
const stick = (): Element => {
  const el = document.getElementById("gwen-input-overlay")?.children[0];
  if (el === undefined) throw new Error("no virtual joystick");
  return el;
};
async function push(w: World, x: number, y: number): Promise<void> {
  const at = finger(x, y);
  stick().dispatchEvent(touchEvent("touchstart", [at], [at]));
  stick().dispatchEvent(touchEvent("touchmove", [at], [at]));
  await frame(w);
}
async function release(w: World): Promise<void> {
  stick().dispatchEvent(touchEvent("touchend", [finger(0, 0)], []));
  await frame(w);
}
const state = <T extends "axis1d" | "axis2d">(w: World, action: ActionRef<T>) =>
  w.handle.engine.inject("input").player(0).action(action);

afterEach(closeWorlds);

describe("one axis of an on-screen joystick (#57)", () => {
  it("axis x gives the horizontal value from -1 to 1, axis y the vertical one, 0 at rest", async () => {
    const w = await openWorld(options);
    const seen: Record<string, number[]> = {};
    const note = (name: string): void => {
      seen[name] = [value(w, steer), value(w, climb)].map((n) => Math.round(n * 1000) / 1000 + 0);
    };
    await frame(w);
    note("rest");
    await push(w, 500, 0);
    note("right");
    await release(w);
    note("released");
    await push(w, -500, 0);
    note("left");
    await release(w);
    await push(w, 0, 500);
    note("down");
    await release(w);
    await push(w, 500, -500);
    note("up and right");
    expect(seen).toEqual({
      rest: [0, 0],
      right: [1, 0],
      released: [0, 0],
      left: [-1, 0],
      down: [0, 1],
      "up and right": [0.707, -0.707],
    });
  });

  it("without axis, an axis2d action reads the whole joystick", async () => {
    const w = await openWorld(options);
    await push(w, 0, -500);
    const { x, y } = state(w, move).value;
    await release(w);
    expect([Math.round(x), Math.round(y), state(w, move).value]).toEqual([0, -1, { x: 0, y: 0 }]);
  });

  it("processors apply to the axis, and the strongest binding of one action counts", async () => {
    const w = await openWorld({
      ...options,
      contexts: [
        defineInputContext("two", {
          priority: 0,
          bindings: [
            bind(steer, VirtualJoystick("stick", { axis: "x" })),
            bind(steer, VirtualJoystick("stick", { axis: "x" }), { processors: [Scale(0.5)] }),
            bind(tuned, VirtualJoystick("stick", { axis: "x" }), {
              processors: [Invert(), Scale(0.5)],
            }),
          ],
        }),
      ],
    });
    await push(w, 500, 0);
    expect({ strongest: value(w, steer), tuned: state(w, tuned) }).toEqual({
      strongest: 1,
      tuned: { type: "axis1d", value: -0.5, rawValue: 1 },
    });
  });
});

describe("the names of the two axes of a joystick (#57)", () => {
  it("differ in a rebinding screen", async () => {
    const w = await openWorld(options);
    const actions = w.handle.engine.inject("input").player(0).getRemappableActions();
    const names = [steer, climb, move].map(
      (action) => actions.find(({ name }) => name === action.name)?.bindings[0]?.displayName,
    );
    expect(names).toEqual([
      "Virtual Joystick X (stick)",
      "Virtual Joystick Y (stick)",
      "Virtual Joystick (stick)",
    ]);
  });
});

/** The type of a source read from a JavaScript file or from data. */
const untyped = (source: BindingSource): BindingSource => source;

async function refusal(
  source: BindingSource,
  action: ActionRef<"axis1d" | "axis2d"> = steer,
): Promise<string> {
  const bindings = [bind(climb, Keys.W), bind(action, untyped(source))];
  return openWorld({ contexts: [defineInputContext("bad", { priority: 0, bindings })] }).then(
    () => "registered",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

describe("a source of two axes on a one-axis action, types bypassed (#57)", () => {
  it("is refused when the context is registered, with the action, the source and the fix", async () => {
    const wasd = { up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D };
    const cases: Array<[BindingSource, string, string]> = [
      [GamepadStick.Left, "GamepadStick.Left", "GamepadStick.LeftX or GamepadStick.LeftY"],
      [GamepadStick.Right, "GamepadStick.Right", "GamepadStick.RightX or GamepadStick.RightY"],
      [VirtualJoystick("s"), 'VirtualJoystick("s")', '("s", { axis: "x" }) or { axis: "y" }'],
      [Composite2D(wasd), "Composite2D", "Composite({ negative, positive })"],
      [MouseDelta(), "MouseDelta()", 'an "axis2d" action'],
      [MousePressPosition("mouse:button:0"), "MousePressPosition()", 'an "axis2d" action'],
      [MouseReleasePosition("mouse:button:0"), "MouseReleasePosition()", 'an "axis2d" action'],
      [GyroAxis.RotationRate, "GyroAxis.RotationRate", 'an "axis2d" action'],
    ];
    const seen = await Promise.all(
      cases.map(async ([source, name, fix]) => {
        const message = await refusal(source);
        return [
          name,
          message.includes("CORE:PLUGIN_OPTIONS_INVALID"),
          message.includes('"OaSteer"'),
          message.includes(`received ${name}`),
          message.includes(fix),
        ];
      }),
    );
    expect(seen).toEqual(cases.map(([, name]) => [name, true, true, true, true]));
  });

  it("one-axis sources, keys and custom key codes are registered", async () => {
    const sources = [GamepadStick.LeftX, GyroAxis.Roll, Keys.W, "MyKey", 7];
    const seen = await Promise.all(sources.map((source) => refusal(source)));
    expect(seen).toEqual(sources.map(() => "registered"));
  });
});

describe("a source with no two axes on a two-axis action, types bypassed (#65)", () => {
  it("A2 is refused when the context is registered, with the action, the source and the fix", async () => {
    const stick = VirtualJoystick("s", { axis: "x" });
    const cases: Array<[BindingSource, string, string]> = [
      [stick, 'VirtualJoystick("s", { axis: "x" })', 'bind VirtualJoystick("s")'],
      [GamepadStick.LeftX, "GamepadStick.LeftX", "bind GamepadStick.Left"],
      [GamepadStick.RightY, "GamepadStick.RightY", "bind GamepadStick.Right"],
      [Keys.W, '"KeyW"', "bind Composite2D({ up, down, left, right })"],
      [MouseButton.Left, '"mouse:button:0"', "bind Composite2D({ up, down, left, right })"],
      [Composite({ negative: Keys.A, positive: Keys.D }), "Composite", "bind Composite2D("],
      [7, "gamepad button 7", "bind GamepadStick.Left or GamepadStick.Right"],
      [GyroAxis.Roll, '"gyro:roll"', 'make it an "axis1d" action'],
      [MouseWheel(), '"mouse:wheel"', 'make it an "axis1d" action'],
      [TouchGesture.Pinch(), '"gesture:pinch"', 'make it an "axis1d" action'],
      [TouchGesture.Tap(), '"gesture:tap"', 'make it a "button" action'],
      [VirtualButton("b"), '"virtual:button"', 'make it a "button" action'],
      [MotionGesture.Shake(), '"motion:shake"', 'make it a "button" action'],
    ];
    const seen = await Promise.all(
      cases.map(async ([source, name, fix]) => {
        const message = await refusal(source, move);
        return [
          name,
          message.includes("CORE:PLUGIN_OPTIONS_INVALID"),
          message.includes('"OaMove"'),
          message.includes(`received ${name}, which has no two axes`),
          message.includes(fix),
        ];
      }),
    );
    expect(seen).toEqual(cases.map(([, name]) => [name, true, true, true, true]));
  });

  it("a source no code can make is refused with its name, on both types of action", async () => {
    // From JavaScript or JSON: an axis that does not exist, and no source at all.
    const zed = JSON.parse('{ "_type": "virtual:joystick", "id": "s", "axis": "z" }');
    const [one, two] = [await refusal(zed, steer), await refusal(zed, move)];
    expect(one).toContain('bind VirtualJoystick("s", { axis: "x" }) or { axis: "y" }');
    expect(one).toContain('received VirtualJoystick("s", { axis: "z" }), which has no axis "x" or');
    expect(two).toContain(': bind VirtualJoystick("s")');
    const noId = await refusal(JSON.parse('{ "_type": "virtual:joystick" }'), steer);
    expect(noId).toContain('bind VirtualJoystick(id, { axis: "x" }) or { axis: "y" }');
  });

  it("what is no source is refused with what it is, on both types of action", async () => {
    // A factory without its call, and what JSON can hold.
    const none = [
      [Reflect.get({ MouseDelta }, "MouseDelta"), "function"],
      ...["null", "{}", "[]", "true", '{"toString":1}'].map((text) => [JSON.parse(text), text]),
    ];
    for (const [source, name] of none)
      for (const [action, fix] of [
        [steer, "bind GamepadStick.LeftX"],
        [move, "bind GamepadStick.Left or"],
      ] as const) {
        const message = await refusal(source, action);
        expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
        expect(message).toContain(`"${action.name}": ${fix}`);
        expect(message).toContain(`received ${name}, which is no source`);
      }
  });

  it("the sources of two axes are registered", async () => {
    const wasd = { up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D };
    const { Left, Right } = GamepadStick;
    const drag = MouseDelta();
    const rate = GyroAxis.RotationRate;
    const sources = [Left, Right, VirtualJoystick("s"), Composite2D(wasd), drag, rate];
    const seen = await Promise.all(sources.map((source) => refusal(source, move)));
    expect(seen).toEqual(sources.map(() => "registered"));
  });
});

describe("a source that cannot drive the action, given at run time (#65)", () => {
  /** A game with `steer` on `Keys.A` and `move` on the left stick, and what it logs. */
  async function game() {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bindings = [bind(steer, Keys.A), bind(move, GamepadStick.Left)];
    const w = await openWorld({ contexts: [defineInputContext("rt", { priority: 0, bindings })] });
    const player = w.handle.engine.inject("input").player(0);
    const sources = () =>
      player.getRemappableActions().flatMap((a) => a.bindings.map(({ source }) => source));
    /** What `steer` reads with the A key down. */
    const steerWithA = async (): Promise<number> => {
      w.target.dispatchEvent(new KeyboardEvent("keydown", { code: Keys.A }));
      await frame(w);
      return value(w, steer);
    };
    return { player, sources, steerWithA, logged: () => warn.mock.calls.flat().map(String).join() };
  }
  afterEach(() => vi.restoreAllMocks());

  it("A1 rebind() to a stick on an axis1d action returns false, says why, and keeps the key", async () => {
    const { player, sources, steerWithA, logged } = await game();
    const changed = player.rebind(steer, 0, GamepadStick.Left);
    expect({ changed, sources: sources(), steer: await steerWithA() }).toEqual({
      changed: false,
      sources: [Keys.A, GamepadStick.Left],
      steer: 1,
    });
    for (const part of ['"OaSteer"', "GamepadStick.Left, which has two axes", "GamepadStick.LeftX"])
      expect(logged()).toContain(part);
  });

  it("A1 A2 importBindings() leaves out what cannot work, says why, and applies the rest", async () => {
    const { player, sources, logged } = await game();
    const { index } = player;
    player.importBindings({
      version: 2,
      player: index,
      overrides: [
        { actionId: move.name, context: "rt", bindingIndex: 0, newBinding: GamepadStick.LeftX },
        {
          actionId: move.name,
          context: "rt",
          bindingIndex: 0,
          newBinding: JSON.parse('{"toString":1}'),
        },
        { actionId: steer.name, context: "rt", bindingIndex: 0, newBinding: Keys.D },
      ],
    });
    const kept = sources();
    player.importBindings({
      version: 2,
      player: index,
      overrides: [
        { actionId: steer.name, context: "rt", bindingIndex: 0, newBinding: GamepadStick.Left },
      ],
    });
    expect([kept, sources()]).toEqual([
      [Keys.D, GamepadStick.Left],
      [Keys.A, GamepadStick.Left],
    ]);
    for (const part of ['"OaMove"', "GamepadStick.LeftX, which has no two axes", '"OaSteer"'])
      expect(logged()).toContain(part);
  });

  it("initialBindings and an accessibility profile leave it out too", async () => {
    const bad = (newBinding: BindingSource, bindingIndex: number) => ({
      version: 2 as const,
      player: 0,
      overrides: [
        { actionId: steer.name, context: "rt", bindingIndex: 0, newBinding },
        { actionId: steer.name, context: "rt", bindingIndex, newBinding: Keys.D },
      ],
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const bindings = [bind(steer, Keys.A), bind(steer, Keys.Q)];
    const w = await openWorld({
      contexts: [defineInputContext("rt", { priority: 0, bindings })],
      config: {
        initialBindings: [bad(GamepadStick.Left, 1)],
        accessibilityProfiles: { one: bad(MouseDelta(), 1) },
      },
    });
    const player = w.handle.engine.inject("input").player(0);
    const sources = () => player.getRemappableActions()[0]?.bindings.map(({ source }) => source);
    const first = sources();
    player.resetBindings();
    player.activateAccessibilityProfile("one");
    expect([first, sources()]).toEqual([
      [Keys.A, Keys.D],
      [Keys.A, Keys.D],
    ]);
  });

  it("rebind() returns true when the binding changes, and false when there is no such binding", async () => {
    const { player, sources, logged } = await game();
    const answers = [
      player.rebind(steer, 0, GamepadStick.LeftX),
      player.rebind(move, 0, VirtualJoystick("stick")),
    ];
    const silent = logged();
    answers.push(player.rebind(steer, 1, Keys.D));
    expect({ answers, silent, sources: sources() }).toEqual({
      answers: [true, true, false],
      silent: "",
      sources: [GamepadStick.LeftX, VirtualJoystick("stick")],
    });
  });
});

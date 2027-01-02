/**
 * Ticket #116: an option of the wrong type is refused with its place, beside the other mistakes. No
 * raw `TypeError` hides them. In a dev build (project `unit`) and in a production build (`dev-off`).
 */
import { createRealEngine, type RealEngineHandle } from "@gwenjs/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  Composite,
  defineAction,
  defineInputContext,
  defineInputSchema,
  InputPlugin,
  InputRecording,
  Keys,
} from "../src/index.js";
import type { BindingsSnapshot, InputPluginConfig } from "../src/index.js";

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(opened.splice(0).map((handle) => handle.dispose()));
});

/** The message of `engine.use()` for these options, `"used"` when they are accepted. */
async function useError(given: object | (() => object)): Promise<string> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
  opened.push(handle);
  // From JavaScript: the types refuse these values.
  const options: InputPluginConfig = { eventTarget: new EventTarget() };
  return Promise.resolve()
    .then(() => Object.assign(options, typeof given === "function" ? given() : given))
    .then(() => handle.engine.use(InputPlugin(options)))
    .then(
      () => "used",
      (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)),
    );
}

const jump = defineAction("Jump", { type: "button" });
const steer = defineAction("Steer", { type: "axis1d" });
const play = (...bindings: object[]) => ({
  contexts: { play: { name: "play", priority: 0, bindings } },
});
/** An object with no `toString`: `String()` throws on it. */
const bare: object = Object.create(null);
const cycle: Record<string, unknown> = {};
cycle["self"] = cycle;

const joystick = 'a virtual joystick, such as { id: "move", side: "left", size: 120 }';
const button = 'a virtual button, such as { id: "jump", label: "A", position: { x: 85, y: 75 } }';
const side = '"left", "right" or "custom"';
const corner = '"top-left", "top-right", "bottom-left" or "bottom-right"';
const recording = "a recording, from InputRecording.fromJSON() or the export() of the recorder";
const stick = { id: "move", side: "left", size: 9 };
const point = "a place in percent, such as { x: 85, y: 75 }";
const list = (of: string) => `a list of ${of}, [] for none`;
const pad = { id: "jump", label: "A", position: { x: 85, y: 75 } };

const none: InputRecording = {
  version: 1,
  frameCount: 1,
  targetFps: 60,
  playerCount: 1,
  actionNames: ["Jump"],
  frames: [],
};
const change = { player: 0, actionIndex: 0, value: true };
/** A list with a hole at 1. */
function holed(entry: unknown): unknown[] {
  const entries = [entry];
  entries[2] = entry;
  return entries;
}

type Case = [path: string, given: object, expected: string, received: string];
const cases: Case[] = [
  ["defaultActiveContexts", { defaultActiveContexts: "kit" }, list("context names"), "string"],
  ["defaultActiveContexts", { defaultActiveContexts: 5 }, list("context names"), "number"],
  ["defaultActiveContexts.0", { defaultActiveContexts: [5n] }, "a context name", "bigint"],
  ["contexts", { contexts: 5 }, "a record by name", "number"],
  ["contexts", { contexts: "kit" }, "a record by name", "string"],
  ["players", { players: bare }, "an integer from 1 to 4", "object"],
  ["players", { players: "2" }, "an integer from 1 to 4", '"2"'],
  [
    "players",
    { players: Object.setPrototypeOf(() => 1, null) },
    "an integer from 1 to 4",
    "function",
  ],
  ["clock", { clock: bare }, '"real" or "simulation"', "object"],
  ["eventTarget", { eventTarget: "window" }, "an event target, such as window", "string"],
  ["eventTarget", { eventTarget: {} }, "an event target, such as window", "object"],
  ["eventTarget", { eventTarget: { addEventListener() {} } }, "an event target", "object"],
  ["canvas", { canvas: { getBoundingClientRect() {} } }, "a canvas element", "object"],
  ["canvas", { canvas: "#game" }, "a canvas element", "string"],
  ["onBindingsChanged", { onBindingsChanged: "save" }, "a function", "string"],
  ["recording", { recording: "file.json" }, `${recording} (expected an object)`, "string"],
  ["recording", { recording: { version: 1 } }, `${recording} (frameCount must be`, "object"],
  ["recording", { recording: { version: bare } }, recording, "object"],
  [
    "recording",
    { recording: { ...none, frames: holed({ index: 0, changes: [] }) } },
    `${recording} (frame[1] must be`,
    "object",
  ],
  [
    "recording",
    { recording: { ...none, frames: [{ index: 0, changes: holed(change) }] } },
    `${recording} (frame[0].changes[1] must be`,
    "object",
  ],
  ["gyro.smoothing", { gyro: { smoothing: 5n } }, "a number", "bigint"],
  ["mouse.contextMenu", { mouse: { contextMenu: "no" } }, "true or false", "string"],
  ["gyro.deadZone", { gyro: { deadZone: bare } }, "a number", "object"],
  ["devOverlay.position", { devOverlay: { position: bare } }, corner, "{}"],
  ["devOverlay.position", { devOverlay: { position: "middle" } }, corner, '"middle"'],
  ["devOverlay.opacity", { devOverlay: { opacity: bare } }, "a number", "object"],
  ["devOverlay.player", { devOverlay: { player: bare } }, "a number", "object"],
  [
    "touch.virtualJoysticks",
    { touch: { virtualJoysticks: 5 } },
    list("virtual joysticks"),
    "number",
  ],
  ["touch.virtualJoysticks.0", { touch: { virtualJoysticks: [null] } }, joystick, "null"],
  ["touch.virtualButtons", { touch: { virtualButtons: "kit" } }, list("virtual buttons"), "string"],
  ["touch.virtualButtons.1", { touch: { virtualButtons: [pad, "jump"] } }, button, "string"],
  [
    "touch.virtualButtons.0.position",
    { touch: { virtualButtons: [{ id: "a" }] } },
    point,
    "undefined",
  ],
  [
    "touch.virtualButtons.0.position",
    { touch: { virtualButtons: [{ ...pad, position: { x: 1 } }] } },
    point,
    '{\"x\":1}',
  ],
  [
    "touch.virtualButtons.0.label",
    { touch: { virtualButtons: [{ ...pad, label: bare }] } },
    "a text",
    "object",
  ],
  ["touch.virtualButtons.1", { touch: { virtualButtons: holed(pad) } }, button, "undefined"],
  // The fields of a virtual control: without the one, then with a wrong one.
  ...(["id", "side", "size"] as const).flatMap((field): Case[] => {
    const expected = { id: "a text", side, size: "a number" }[field];
    return [undefined, bare].map((value) => [
      `touch.virtualJoysticks.0.${field}`,
      { touch: { virtualJoysticks: [{ ...stick, [field]: value }] } },
      expected,
      value === undefined ? "undefined" : field === "side" ? "{}" : "object",
    ]);
  }),
  [
    "touch.virtualJoysticks.0.side",
    { touch: { virtualJoysticks: [{ ...stick, side: "middle" }] } },
    side,
    '"middle"',
  ],
  ...["position", "opacity", "deadzone"].map((field): Case => [
    `touch.virtualJoysticks.0.${field}`,
    { touch: { virtualJoysticks: [{ ...stick, [field]: bare }] } },
    field === "position" ? point : "a number",
    field === "position" ? "{}" : "object",
  ]),
  ...["id", "label"].map((field): Case => [
    `touch.virtualButtons.0.${field}`,
    { touch: { virtualButtons: [{ ...pad, [field]: undefined }] } },
    "a text",
    "undefined",
  ]),
  ...["size", "opacity"].map((field): Case => [
    `touch.virtualButtons.0.${field}`,
    { touch: { virtualButtons: [{ ...pad, [field]: bare }] } },
    "a number",
    "object",
  ]),
];

describe("#116 an option of the wrong type", () => {
  // A production build checks what a player or a package can bring, not what the developer writes.
  const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;
  const inAll = [
    "players",
    "clock",
    "contexts",
    "defaultActiveContexts",
    "defaultActiveContexts.0",
  ];
  const checked = cases.filter(([path]) => DEV || inAll.includes(path));
  it.each(checked)(
    "is refused with its place: %s of %o",
    async (path, given, expected, received) => {
      const others = path === "players" ? { clock: "x" } : { players: 9 };
      const message = await useError({ ...others, ...given });
      expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
      const [, after = ""] = message.split(`"${path}" expected ${expected}`);
      expect(after.split("\n")[0]).toContain(`received ${received}`);
      // The other mistake is in the same error.
      expect(message).toContain(path === "players" ? '"clock" expected' : '"players" expected');
    },
  );

  const deep: unknown = JSON.parse("[".repeat(2e4) + "]".repeat(2e4));
  const composite = Composite({ negative: Keys.A, positive: Keys.D });
  it("is for the config load and a dev build only, when the developer writes it", async () => {
    const message = await useError({ gyro: { smoothing: "0.5" } });
    expect(message === "used").toBe(!DEV);
  });

  it("a recording that fromJSON() made is not read again", () => {
    /** How many times the check of the options reads the frames. */
    const reads = (recording: InputRecording): number => {
      let count = 0;
      const { frames } = recording;
      Object.defineProperty(recording, "frames", { get: () => ((count += 1), frames) });
      const options = { eventTarget: new EventTarget(), recording };
      expect(InputPlugin(options).validateOptions()).toEqual([]);
      return count;
    };
    expect(reads(InputRecording.fromJSON(none))).toBe(0);
    expect(reads({ ...none })).toBe(DEV ? 1 : 0);
  });

  /** Sources that `JSON.stringify()` cannot print. A file can hold the deep ones. */
  const unprintable: [string, unknown, string][] = [
    ["a BigInt", 5n, "bigint"],
    ["an object that holds itself", cycle, "object"],
    ["a list nested 20,000 times", deep, "object"],
    ["a composite with a BigInt", { ...composite, negative: 5n }, "bigint"],
    ["a composite with a deep list", { ...composite, negative: deep }, "object"],
    ["a composite in a composite", { ...composite, negative: composite }, "object"],
    [
      "a virtual button in it, with a deep id",
      { ...composite, negative: { _type: "virtual:button", id: deep } },
      "object",
    ],
    ["a joystick with a deep id", { _type: "virtual:joystick", id: deep, axis: "x" }, "object"],
    // Two axes, or a button: a dev build speaks of the axes first.
    ["a whole joystick with a deep id", { _type: "virtual:joystick", id: deep }, ""],
    ["a joystick with a BigInt axis", { _type: "virtual:joystick", id: "s", axis: 5n }, ""],
    ["a tilt with a BigInt", { _type: "motion:tilt", axis: "roll", degrees: 5n }, ""],
    [
      "a tilt with a source in it",
      { _type: "motion:tilt", axis: "roll", degrees: { _type: "x" } },
      "",
    ],
  ];
  it.each(unprintable)("a source of an axis action is named: %s", async (_, source, received) => {
    const binding = { ...bind(steer, Composite({ negative: Keys.A, positive: Keys.D })), source };
    const message = await useError({ ...play(binding), players: 9 });
    expect(message).toContain('"contexts.play.bindings.0" expected');
    expect(message).toContain(`received ${received}`);
    expect(message).toContain('"players" expected');
  });

  it("a virtual button in a composite is still accepted", async () => {
    const source = { ...composite, negative: { _type: "virtual:button", id: "left" } };
    expect(await useError(play({ ...bind(steer, composite), source }))).toBe("used");
  });

  it("a part of a composite whose `_type` is no text is refused with its place", async () => {
    const source = { ...composite, negative: { _type: 5, id: "left" } };
    const message = await useError(play({ ...bind(steer, composite), source }));
    expect(message).toContain(
      '"contexts.play.bindings.0" expected a text or a number for "negative"',
    );
  });

  it("a source with a field that is null, a boolean or undefined is still accepted", async () => {
    const source = { _type: "gesture:tap", fingers: undefined, note: null, soft: true };
    expect(await useError(play({ ...bind(jump, Keys.Space), source }))).toBe("used");
  });

  it.each(unprintable)(
    "in a file or by rebind(), leaves the good entries alive: %s",
    async (_, newBinding) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const handle = await createRealEngine({ variant: "light", maxEntities: 64 });
      opened.push(handle);
      const bindings = [
        bind(steer, Composite({ negative: Keys.A, positive: Keys.D })),
        bind(jump, Keys.Space),
      ];
      const contexts = { play: defineInputContext("play", { priority: 0, bindings }) };
      await handle.engine.use(InputPlugin({ eventTarget: new EventTarget(), contexts }));
      const player = handle.engine.inject("input").player(0);
      const at = { context: "play", bindingIndex: 0 };
      const good = { ...at, actionId: "Jump", newBinding: Keys.Q };
      const file: BindingsSnapshot = { version: 2, player: 0, overrides: [good] };
      // Not what the type says: a file can hold anything.
      Reflect.set(file, "overrides", [{ ...at, actionId: "Steer", newBinding }, good]);
      const thrown = await Promise.resolve(file)
        .then((saved) => player.importBindings(saved))
        .then(
          () => "nothing",
          (reason: unknown) => String(reason),
        );
      expect(thrown).toBe("nothing");
      expect(player.exportBindings().overrides.map(({ actionId }) => actionId)).toEqual(["Jump"]);
      expect(Reflect.apply(player.rebind, player, [steer, 0, newBinding])).toBe(false);
    },
  );

  it.each([null, undefined])("a binding %s of defineInputSchema() is named", async (binding) => {
    const jumps = { type: "button", bindings: [Keys.Space, binding] };
    const config = { priority: 0, actions: { Jump: jumps } };
    const message = await useError(() => {
      const schema: unknown = Reflect.apply(defineInputSchema, undefined, ["play", config]);
      return { contexts: { play: Reflect.get(Object(schema), "context") } };
    });
    expect(message).toContain(
      `"contexts.play.bindings.1" expected a source, such as Keys.Space, received ${binding}`,
    );
  });

  const types = 'an action of type "button", "axis1d" or "axis2d"';
  it.each([
    ["type", 5n, types, "bigint"],
    ["type", cycle, types, "object"],
    ["type", null, types, "null"],
    ["type", "kit", types, '"kit"'],
    ["name", 5n, "an action whose name is a text", "bigint"],
    ["name", null, "an action whose name is a text", "null"],
    ["name", undefined, "an action whose name is a text", "undefined"], // #126
  ])(
    "the %s of an action is refused with its place: %o",
    async (field, value, expected, received) => {
      const wrong = { ...bind(jump, "Q"), action: { ...jump, [field]: value } };
      const message = await useError({ ...play(bind(steer, Keys.A), wrong), players: 9 });
      expect(message).toContain(
        `"contexts.play.bindings.1" expected ${expected}, received ${received}`,
      );
      expect(message).toContain('"players" expected');
    },
  );
});

it("#116 each option with a value of its type, or null, is accepted", async () => {
  const context = defineInputContext("play", { priority: 0, bindings: [bind(jump, Keys.Space)] });
  const full = {
    players: 1,
    contexts: { play: context },
    defaultActiveContexts: ["play"],
    canvas: document.createElement("canvas"),
    touch: {
      virtualJoysticks: ["left", "right", "custom"].map((side) => ({ id: side, side, size: 120 })),
      virtualButtons: [pad, { ...pad, id: "fire", size: 60, opacity: 0.5 }],
    },
    gyro: { smoothing: 0.5, deadZone: 0 },
    devOverlay: { position: "top-left", opacity: 1, player: 0 },
    recording: none,
    onBindingsChanged: () => {},
    lockHeldOnSceneChange: "all",
    accessibilityProfiles: {},
    initialBindings: [null],
  };
  expect(await useError({ ...full, clock: "simulation" })).toBe("used");
  // A function with the methods is a target too.
  const target = Object.assign(() => {}, {
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => new DOMRect(),
    hasAttribute: () => false,
  });
  expect(await useError({ eventTarget: target, canvas: target })).toBe("used");
  const nulls = Object.fromEntries(
    ["eventTarget", ...Object.keys(full)].map((name) => [name, null]),
  );
  expect(await useError(nulls)).toBe("used");
});

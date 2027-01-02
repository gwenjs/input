/**
 * Ticket #114: every source that the API makes has a name that a player can read, in
 * `getRemappableActions()`. Real engine and real input plugin.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  Composite,
  Composite2D,
  defineAction,
  GamepadButtons,
  GamepadStick,
  GyroAxis,
  Keys,
  MotionGesture,
  MouseButton,
  MouseDelta,
  MousePressPosition,
  MouseReleasePosition,
  MouseWheel,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
} from "../src/index.js";
import * as api from "../src/index.js";
import type { BindingSource } from "../src/index.js";
import { closeLevels, openLevels } from "./fixtures/levels-world.js";

afterEach(closeLevels);

const act = defineAction("Act", { type: "button" });

/** The name that a controls menu shows for each source. */
async function namesOf(sources: readonly BindingSource[]): Promise<(string | undefined)[]> {
  const w = await openLevels({ game: [0, sources.map((source) => bind(act, source))] });
  const [action] = w.player.getRemappableActions();
  return sources.map((_, i) => action?.bindings[i]?.displayName);
}

/** The names of each member of a list of sources: a new member with no line here is a red test. */
async function namesIn<K extends string>(
  sources: Readonly<Record<K, string | number>>,
): Promise<Record<string, string | undefined>> {
  const members = Object.entries<string | number>(sources);
  const names = await namesOf(members.map(([, source]) => source));
  return Object.fromEntries(members.map(([member], i) => [member, names[i]]));
}

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const NUMBERS = [..."0123456789"];
const SAME = ["Space", "Enter", "Escape", "Backspace", "Tab", "Delete", "Insert", "Home", "End"];
const FUNCTIONS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);

describe("#114 the name of a source, in getRemappableActions()", () => {
  it("each key of Keys", async () => {
    expect(await namesIn(Keys)).toEqual({
      ...Object.fromEntries([...LETTERS, ...SAME, ...FUNCTIONS].map((name) => [name, name])),
      ...Object.fromEntries(NUMBERS.map((digit) => [`Digit${digit}`, digit])),
      ...Object.fromEntries(NUMBERS.map((digit) => [`Numpad${digit}`, `Numpad ${digit}`])),
      ArrowUp: "Up Arrow",
      ArrowDown: "Down Arrow",
      ArrowLeft: "Left Arrow",
      ArrowRight: "Right Arrow",
      ShiftLeft: "Left Shift",
      ShiftRight: "Right Shift",
      ControlLeft: "Left Control",
      ControlRight: "Right Control",
      AltLeft: "Left Alt",
      AltRight: "Right Alt",
      MetaLeft: "Left Meta",
      MetaRight: "Right Meta",
      NumpadAdd: "Numpad +",
      NumpadSubtract: "Numpad -",
      NumpadMultiply: "Numpad *",
      NumpadDivide: "Numpad /",
      NumpadDecimal: "Numpad .",
      NumpadEnter: "Numpad Enter",
      Semicolon: ";",
      Quote: "'",
      Backquote: "`",
      BracketLeft: "[",
      BracketRight: "]",
      Backslash: "\\",
      Comma: ",",
      Period: ".",
      Slash: "/",
      Minus: "-",
      Equal: "=",
      PageUp: "Page Up",
      PageDown: "Page Down",
      CapsLock: "Caps Lock",
      NumLock: "Num Lock",
      ScrollLock: "Scroll Lock",
    });
  });

  it("each button of GamepadButtons", async () => {
    expect(await namesIn(GamepadButtons)).toEqual({
      South: "South (Gamepad)",
      East: "East (Gamepad)",
      West: "West (Gamepad)",
      North: "North (Gamepad)",
      LeftBump: "Left Bump (Gamepad)",
      RightBump: "Right Bump (Gamepad)",
      LeftTrigger: "Left Trigger (Gamepad)",
      RightTrigger: "Right Trigger (Gamepad)",
      Select: "Select (Gamepad)",
      Start: "Start (Gamepad)",
      LeftThumb: "Left Thumb (Gamepad)",
      RightThumb: "Right Thumb (Gamepad)",
      DPadUp: "DPad Up (Gamepad)",
      DPadDown: "DPad Down (Gamepad)",
      DPadLeft: "DPad Left (Gamepad)",
      DPadRight: "DPad Right (Gamepad)",
      Home: "Home (Gamepad)",
    });
  });

  it("each stick, each axis of the gyroscope and each mouse button", async () => {
    expect(await namesIn(GamepadStick)).toEqual({
      Left: "Left Stick (Gamepad)",
      Right: "Right Stick (Gamepad)",
      LeftX: "Left Stick X (Gamepad)",
      LeftY: "Left Stick Y (Gamepad)",
      RightX: "Right Stick X (Gamepad)",
      RightY: "Right Stick Y (Gamepad)",
    });
    expect(await namesIn(GyroAxis)).toEqual({
      Roll: "Gyro Roll",
      Pitch: "Gyro Pitch",
      Yaw: "Gyro Yaw",
      RotationRate: "Gyro Rotation Rate",
    });
    expect(await namesIn(MouseButton)).toEqual({
      Left: "Left Button (Mouse)",
      Middle: "Middle Button (Mouse)",
      Right: "Right Button (Mouse)",
      Back: "Back Button (Mouse)",
      Forward: "Forward Button (Mouse)",
    });
  });

  it("each kind of source that is an object", async () => {
    // A new `_type` with no line here is a type error.
    const kinds = {
      composite2d: [
        Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
        "W / S / A / D",
      ],
      composite1d: [
        Composite({ negative: Keys.ArrowLeft, positive: Keys.ArrowRight }),
        "Left Arrow / Right Arrow",
      ],
      "mouse:delta": [MouseDelta(), "Mouse Delta"],
      "mouse:press-position": [
        MousePressPosition(MouseButton.Right),
        "Press Position (Right Button (Mouse))",
      ],
      "mouse:release-position": [
        MouseReleasePosition(MouseButton.Left),
        "Release Position (Left Button (Mouse))",
      ],
      "mouse:wheel": [MouseWheel(), "Mouse Wheel"],
      "gesture:tap": [TouchGesture.Tap({ fingers: 2 }), "Tap (Touch, 2F)"],
      "gesture:swipe": [TouchGesture.Swipe({ direction: "left" }), "Swipe left (Touch)"],
      "gesture:pinch": [TouchGesture.Pinch(), "Pinch (Touch)"],
      "gesture:rotate": [TouchGesture.Rotate(), "Rotate (Touch)"],
      "motion:shake": [MotionGesture.Shake(), "Shake"],
      "motion:tilt": [MotionGesture.Tilt({ axis: "roll", degrees: 30 }), "Tilt roll 30°"],
      "virtual:joystick": [VirtualJoystick("move", { axis: "x" }), "Virtual Joystick X (move)"],
      "virtual:button": [VirtualButton("jump"), "Virtual Button (jump)"],
      "gyro:roll": [{ _type: "gyro:roll" }, "Gyro Roll"],
      "gyro:pitch": [{ _type: "gyro:pitch" }, "Gyro Pitch"],
      "gyro:yaw": [{ _type: "gyro:yaw" }, "Gyro Yaw"],
      "gyro:rotation-rate": [{ _type: "gyro:rotation-rate" }, "Gyro Rotation Rate"],
    } satisfies Record<
      Extract<BindingSource, object>["_type"],
      readonly [source: BindingSource, name: string]
    >;
    const made: [BindingSource, string][] = Object.values(kinds);
    expect(await namesOf(made.map(([source]) => source))).toEqual(made.map(([, name]) => name));
    const functions = [...Object.keys(TouchGesture), ...Object.keys(MotionGesture)];
    expect(functions.sort()).toEqual(["Pinch", "Rotate", "Shake", "Swipe", "Tap", "Tilt"]);
  });

  it("each export that makes a source is in one of these tests", () => {
    const sources = [
      "Composite",
      "Composite2D",
      "GamepadButtons",
      "GamepadStick",
      "GyroAxis",
      "Keys",
      "MotionGesture",
      "MouseButton",
      "MouseDelta",
      "MousePressPosition",
      "MouseReleasePosition",
      "MouseWheel",
      "TouchGesture",
      "VirtualButton",
      "VirtualJoystick",
    ];
    // They make no source: processors, interactions, devices and the rest.
    const others = [
      "AllOf",
      "ChordedWith",
      "Clamp",
      "DeadZone",
      "DoubleTap",
      "GamepadDevice",
      "GyroDevice",
      "Hold",
      "InputDeviceDisabledError",
      "InputErrorCodes",
      "InputHooks",
      "InputPlayback",
      "InputPlugin",
      "InputRecorder",
      "InputRecording",
      "InputService",
      "InteractionPipeline",
      "Invert",
      "InvertX",
      "InvertY",
      "KeyboardDevice",
      "MouseDevice",
      "Normalize",
      "PlayerInput",
      "Press",
      "ProcessorPipeline",
      "Release",
      "Repeat",
      "Scale",
      "Smooth",
      "SwizzleXY",
      "Tap",
      "Toggle",
      "TouchDevice",
      "VirtualControlsOverlay",
    ];
    const exported = Object.keys(api).filter((name) => /^[A-Z]/.test(name));
    expect(exported.sort()).toEqual([...sources, ...others].sort());
  });

  it("a key chosen by the player", async () => {
    const w = await openLevels({ game: [0, [bind(act, Keys.Space)]] });
    w.player.rebind(act, 0, Keys.ControlLeft);
    const [action] = w.player.getRemappableActions();
    expect(action?.bindings[0]?.displayName).toBe("Left Control");
  });

  it("a composite of gamepad buttons, as in a saved file", async () => {
    // @ts-expect-error -- a saved composite can hold the numbers of gamepad buttons
    const pad: BindingSource = { _type: "composite1d", negative: 14, positive: 15 };
    expect(await namesOf([pad])).toEqual(["DPad Left (Gamepad) / DPad Right (Gamepad)"]);
  });

  it("a saved source with a part that is missing: no word of the code", async () => {
    const broken = [
      { _type: "composite2d", up: Keys.W, down: Keys.S },
      { _type: "composite1d", negative: null, positive: Keys.D },
      { _type: "composite1d", negative: "", positive: 0 },
      { _type: "motion:tilt" },
      { _type: "gamepad:stick:left" },
      { _type: "" },
    ];
    // @ts-expect-error -- a saved binding can hold anything
    const sources: BindingSource[] = broken;
    expect(await namesOf(sources)).toEqual([
      "W / S / - / -",
      "- / D",
      "- / South (Gamepad)",
      "Tilt  °",
      "gamepad:stick:left",
      "[object Object]",
    ]);
  });

  it("a composite that holds itself after rebind() does not stop the menu", async () => {
    const w = await openLevels({ game: [0, [bind(act, Keys.Space)]] });
    const source = Composite({ negative: Keys.A, positive: Keys.D });
    expect(w.player.rebind(act, 0, source)).toBe(true);
    Object.assign(source, { negative: source });
    const [action] = w.player.getRemappableActions();
    expect(action?.bindings[0]?.displayName).toBe("- / D");
  });

  it("a source that the API does not know reads its raw text", async () => {
    const codes = ["IntlBackslash", "KeyÉ", "Numpad10", "F13", "gamepad:stick:middle", "gyro:x"];
    expect(await namesOf([...codes, 17, "mouse:button:7"])).toEqual([
      ...codes,
      "Button 17 (Gamepad)",
      "Button 7 (Mouse)",
    ]);
  });
});

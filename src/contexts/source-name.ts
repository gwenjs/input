/**
 * The name of a source, for the player: what `getRemappableActions()` gives as `displayName`
 * (#114). A code is a place on the keyboard: its name is what is on this key for the player, where
 * the browser says it (#144), else on a US keyboard.
 */
import { GamepadButtons } from "../constants/gamepad.js";
import type { BindingSource } from "./binding.js";
import { isComposite } from "./inputs.js";
import { KEY_SIGNS } from "./key-signs.js";
import {
  isMouseButton,
  mouseButtonIndex,
  mouseButtonName,
  mouseButtonSource,
} from "./mouse-sources.js";

/** What is on a key of the player, by code. `undefined`: nothing says it. */
interface KeyLetters {
  of(code: string): string | undefined;
}

const NUMPAD_SIGNS: Readonly<Record<string, string>> = {
  Add: "+",
  Subtract: "-",
  Multiply: "*",
  Divide: "/",
  Decimal: ".",
};

/** `"DPadUp"`: `"DPad Up"`. */
const words = (name: string): string => name.replace(/([a-z])([A-Z])/g, "$1 $2");
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** The name of a key code of `Keys`. Another code that `letters` does not know stays as it is. */
function keyName(code: string, letters: KeyLetters): string {
  const letter = letters.of(code);
  if (letter !== undefined) return letter;
  if (Object.hasOwn(KEY_SIGNS, code)) return KEY_SIGNS[code].charAt(0);
  if (/^(Key[A-Z]|Digit\d)$/.test(code)) return code.slice(-1);
  if (/^(Page(Up|Down)|(Caps|Num|Scroll)Lock)$/.test(code)) return words(code);
  const [, pad] = /^Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter)$/.exec(code) ?? [];
  if (pad !== undefined) return `Numpad ${NUMPAD_SIGNS[pad] ?? pad}`;
  return code
    .replace(/^Arrow(Up|Down|Left|Right)$/, "$1 Arrow")
    .replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, "$2 $1");
}

/** The name of a source that is a text: a key, a mouse button, a stick, an axis of the gyroscope. */
function textName(source: string, letters: KeyLetters): string {
  if (isMouseButton(source)) {
    const name = mouseButtonName(source);
    return name ? `${name} Button (Mouse)` : `Button ${mouseButtonIndex(source)} (Mouse)`;
  }
  const [, side, axis] = /^gamepad:stick:(left|right)(?::([xy]))?$/.exec(source) ?? [];
  if (side) return `${capital(side)} Stick ${axis ? `${axis.toUpperCase()} ` : ""}(Gamepad)`;
  const [, turn] = /^gyro:(roll|pitch|yaw|rotation-rate)$/.exec(source) ?? [];
  if (turn) return `Gyro ${turn.split("-").map(capital).join(" ")}`;
  return keyName(source, letters);
}

function buttonName(button: number): string {
  const name = Object.entries(GamepadButtons).find(([, number]) => number === button)?.[0];
  return name ? `${words(name)} (Gamepad)` : `Button ${button} (Gamepad)`;
}

/** The names of the keys of a composite: `-` for a part that is not there, or that reads nothing. */
const partNames = (letters: KeyLetters, ...parts: BindingSource[]): string =>
  parts
    // 0 is a gamepad button.
    .map((part) => (part === 0 || (part && !isComposite(part)) ? sourceName(part, letters) : "-"))
    .join(" / ");

/** The name of `source` that a player can read, or its raw text for one that the API does not know. */
export function sourceName(source: BindingSource, letters: KeyLetters): string {
  if (typeof source === "number") return buttonName(source);
  // A saved binding can hold anything.
  if (typeof source !== "object" || source === null) return textName(String(source), letters);
  const kind: unknown = source._type;
  switch (source._type) {
    case "composite2d":
      return partNames(letters, source.up, source.down, source.left, source.right);
    case "composite1d":
      return partNames(letters, source.negative, source.positive);
    case "mouse:delta":
      return "Mouse Delta";
    case "mouse:press-position":
      return `Press Position (${textName(mouseButtonSource(source.button), letters)})`;
    case "mouse:release-position":
      return `Release Position (${textName(mouseButtonSource(source.button), letters)})`;
    case "mouse:wheel":
      return "Mouse Wheel";
    case "gesture:tap":
      return `Tap (Touch, ${source.fingers ?? 1}F)`;
    case "gesture:swipe":
      return `Swipe ${source.direction ?? ""} (Touch)`;
    case "gesture:pinch":
      return "Pinch (Touch)";
    case "gesture:rotate":
      return "Rotate (Touch)";
    case "virtual:joystick":
      return `Virtual Joystick ${source.axis ? `${String(source.axis).toUpperCase()} ` : ""}(${source.id})`;
    case "virtual:button":
      return `Virtual Button (${source.id})`;
    case "motion:shake":
      return "Shake";
    case "motion:tilt":
      return `Tilt ${source.axis ?? ""} ${source.degrees ?? ""}°`;
    case "gyro:roll":
    case "gyro:pitch":
    case "gyro:yaw":
    case "gyro:rotation-rate":
      return textName(source._type, letters);
  }
  return String(kind || source);
}

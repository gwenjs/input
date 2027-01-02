import type { GwenConfigIssue } from "@gwenjs/schema";
import { shown, typeName } from "../contexts/received.js";
import { InputRecording } from "../recording/types.js";
import { isAxis2D, isRecord, readRecordings } from "../recording/values.js";
import type { InputPluginConfig } from "./config.js";

/** What a value must be, in words, whether it is, and how to name another one: by its type. */
type Kind = readonly [
  expected: string,
  is: (value: unknown) => boolean,
  received?: (value: unknown) => string,
];

const hasMethods = (value: unknown, ...names: string[]): boolean =>
  Object(value) === value &&
  names.every((name) => typeof Reflect.get(Object(value), name) === "function");

const TEXT: Kind = ["a text", (value) => typeof value === "string"];
const NUMBER: Kind = ["a number", (value) => typeof value === "number"];
const POINT: Kind = ["a place in percent, such as { x: 85, y: 75 }", isAxis2D, shown];
const SIDE: Kind = [
  '"left", "right" or "custom"',
  (value) => value === "left" || value === "right" || value === "custom",
  shown,
];
const BOOLEAN: Kind = ["true or false", (value) => typeof value === "boolean"];
const FUNCTION: Kind = ["a function", (value) => typeof value === "function"];
const CANVAS: Kind = [
  "a canvas element",
  (value) => hasMethods(value, "getBoundingClientRect", "hasAttribute"),
];
const TARGET: Kind = [
  "an event target, such as window",
  (value) => hasMethods(value, "addEventListener", "removeEventListener"),
];
const CORNERS: readonly unknown[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
const CORNER: Kind = [
  '"top-left", "top-right", "bottom-left" or "bottom-right"',
  (value) => CORNERS.includes(value),
  shown,
];
const JOYSTICK: Kind = [
  'a virtual joystick, such as { id: "move", side: "left", size: 120 }',
  isRecord,
];
const BUTTON: Kind = [
  'a virtual button, such as { id: "jump", label: "A", position: { x: 85, y: 75 } }',
  isRecord,
];

const issue = (path: string, expected: string, received: string): GwenConfigIssue => ({
  path,
  expected,
  received,
  owner: "@gwenjs/input",
});

function required(
  path: string,
  value: unknown,
  [expected, is, received = typeName]: Kind,
): GwenConfigIssue[] {
  return is(value) ? [] : [issue(path, expected, received(value))];
}

/** `null` is as no value: the default applies. */
const optional = (path: string, value: unknown, kind: Kind): GwenConfigIssue[] =>
  value === undefined || value === null ? [] : required(path, value, kind);

/** One issue for a value that is no list, else those of each entry. A hole is an entry too. */
export function checkList(
  path: string,
  value: unknown,
  of: string,
  entry: (value: unknown, path: string) => GwenConfigIssue[],
): GwenConfigIssue[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return [issue(path, `a list of ${of}, [] for none`, typeName(value))];
  return Array.from<unknown>(value).flatMap((each, index) => entry(each, `${path}.${index}`));
}

function joystick(value: unknown, path: string): GwenConfigIssue[] {
  if (!isRecord(value)) return required(path, value, JOYSTICK);
  return [
    ...required(`${path}.id`, value.id, TEXT),
    ...required(`${path}.side`, value.side, SIDE),
    ...required(`${path}.size`, value.size, NUMBER),
    ...optional(`${path}.position`, value.position, POINT),
    ...optional(`${path}.opacity`, value.opacity, NUMBER),
    ...optional(`${path}.deadzone`, value.deadzone, NUMBER),
  ];
}

function button(value: unknown, path: string): GwenConfigIssue[] {
  if (!isRecord(value)) return required(path, value, BUTTON);
  return [
    ...required(`${path}.id`, value.id, TEXT),
    ...required(`${path}.label`, value.label, TEXT),
    ...required(`${path}.position`, value.position, POINT),
    ...optional(`${path}.size`, value.size, NUMBER),
    ...optional(`${path}.opacity`, value.opacity, NUMBER),
  ];
}

function recording(value: unknown): GwenConfigIssue[] {
  if (value === undefined || value === null) return [];
  if (isRecord(value) && readRecordings.has(value)) return [];
  try {
    InputRecording.fromJSON(value);
    return [];
  } catch (error) {
    const why = error instanceof Error ? /fromJSON: (.*)$/s.exec(error.message)?.[1] : undefined;
    const expected = "a recording, from InputRecording.fromJSON() or the export() of the recorder";
    return [issue("recording", why ? `${expected} (${why})` : expected, typeName(value))];
  }
}

/** Dev builds and the config load: one issue per option of a type that the plugin cannot read. `provides.ts` checks the contexts. */
export function wrongTypes(options: Readonly<InputPluginConfig>): GwenConfigIssue[] {
  const { devOverlay, gyro, mouse, touch } = options;
  const overlay = isRecord(devOverlay) ? devOverlay : undefined;
  return [
    ...optional("eventTarget", options.eventTarget, TARGET),
    ...optional("canvas", options.canvas, CANVAS),
    ...optional("onBindingsChanged", options.onBindingsChanged, FUNCTION),
    ...checkList("touch.virtualJoysticks", touch?.virtualJoysticks, "virtual joysticks", joystick),
    ...checkList("touch.virtualButtons", touch?.virtualButtons, "virtual buttons", button),
    ...optional("mouse.contextMenu", mouse?.contextMenu, BOOLEAN),
    ...optional("gyro.smoothing", gyro?.smoothing, NUMBER),
    ...optional("gyro.deadZone", gyro?.deadZone, NUMBER),
    ...optional("devOverlay.position", overlay?.position, CORNER),
    ...optional("devOverlay.opacity", overlay?.opacity, NUMBER),
    ...optional("devOverlay.player", overlay?.player, NUMBER),
    ...recording(options.recording),
  ];
}

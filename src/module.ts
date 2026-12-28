/**
 * Build-time module for @gwenjs/input.
 *
 * Add to gwen.config.ts:
 *   import input from '@gwenjs/input/module'
 *   modules: [input({ players: 2 })]
 *
 * IMPORTANT: This file must never import from './index.js'.
 * Always import from './plugin.js' or './types.js' directly.
 */

import { defineGwenModule, type GwenModule, type GwenModuleCall } from "@gwenjs/kit/module";
import { deviceOf } from "./contexts/binding.js";
import { contextList } from "./contexts/define-input-context.js";
import type { InputModuleConfig } from "./plugin/config.js";
import { inputProvides, validateModuleOptions } from "./plugin/provides.js";

export type { InputModuleConfig } from "./plugin/config.js";

/** A rule: the code uses `name`, an export of `@gwenjs/input`. Functions and binding constants. */
const uses = (...names: string[]) => names.map((name) => ({ import: name, from: "@gwenjs/input" }));

/** The feature that keeps each device in the build. */
const DEVICE_FEATURES = {
  gamepad: "inputGamepad",
  touch: "inputTouch",
  gyro: "inputGyro",
  virtual: "inputVirtual",
} as const;

// Pure: a game shares a chunk with this file, and must not carry the module.
const input = /* @__PURE__ */ defineGwenModule<InputModuleConfig>({
  meta: { name: "@gwenjs/input", configKey: "input" },
  defaults: { players: 1, devOverlay: false },
  validate: validateModuleOptions,
  // The module owns the five flags. A feature no rule matches is off: its device is cut.
  features: [
    {
      name: "inputGamepad",
      flag: "__GWEN_INPUT_GAMEPAD__",
      uses: uses("useGamepad", "GamepadButtons", "GamepadStick"),
    },
    {
      name: "inputTouch",
      flag: "__GWEN_INPUT_TOUCH__",
      uses: uses("useTouch", "usePointer", "TouchGesture"),
    },
    { name: "inputGyro", flag: "__GWEN_INPUT_GYRO__", uses: uses("useGyroscope", "GyroAxis") },
    {
      name: "inputVirtual",
      flag: "__GWEN_INPUT_VIRTUAL__",
      uses: uses("VirtualControlsOverlay", "VirtualButton", "VirtualJoystick"),
    },
    {
      name: "inputRecording",
      flag: "__GWEN_INPUT_RECORDING__",
      uses: uses("useInputRecorder", "useInputPlayback"),
    },
  ],
  async setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/input",
      export: "InputPlugin",
      name: "@gwenjs/input",
      provides: inputProvides(options),
      options,
    });

    kit.addAutoImports([
      { name: "defineAction", from: "@gwenjs/input" },
      { name: "defineInputSchema", from: "@gwenjs/input" },
      { name: "defineInputContext", from: "@gwenjs/input" },
      { name: "bind", from: "@gwenjs/input" },
      { name: "useInput", from: "@gwenjs/input" },
      { name: "useAction", from: "@gwenjs/input" },
      { name: "usePlayer", from: "@gwenjs/input" },
      { name: "useKeyboard", from: "@gwenjs/input" },
      { name: "useMouse", from: "@gwenjs/input" },
      { name: "useGamepad", from: "@gwenjs/input" },
      { name: "useTouch", from: "@gwenjs/input" },
      { name: "useGyroscope", from: "@gwenjs/input" },
      { name: "usePointer", from: "@gwenjs/input" },
      { name: "useInputRecorder", from: "@gwenjs/input" },
      { name: "useInputPlayback", from: "@gwenjs/input" },
      { name: "forPlayers", from: "@gwenjs/input" },
    ]);

    // Virtual controls set in `input({ touch })` of `gwen.config.ts`.
    const touch = options.touch;
    if ((touch?.virtualJoysticks?.length ?? 0) > 0 || (touch?.virtualButtons?.length ?? 0) > 0) {
      kit.useFeature("inputVirtual");
    }
    // The rules above read the game code, and `gwen.config.ts` is not game code: the devices its
    // contexts bind are named here.
    for (const { bindings } of contextList(options.contexts)) {
      for (const { source } of bindings) {
        const device = deviceOf(source);
        if (device !== undefined) kit.useFeature(DEVICE_FEATURES[device]);
      }
    }
  },
});

/** The module value: `input({ ... })` checks `defaultActiveContexts` against the names of `contexts`. */
type InputModule = GwenModule<InputModuleConfig> &
  (<Name extends string = string>(
    options?: InputModuleConfig<Name>,
  ) => GwenModuleCall<InputModuleConfig>);

const typed: InputModule = input;
export default typed;

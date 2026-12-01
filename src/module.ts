/**
 * Build-time module for @gwenjs/input.
 *
 * Add to gwen.config.ts:
 *   modules: ['@gwenjs/input']
 *
 * IMPORTANT: This file must never import from './index.js'.
 * Always import from './plugin.js' or './types.js' directly.
 */

import { defineGwenModule } from "@gwenjs/kit/module";
import type { InputModuleConfig } from "./plugin/config.js";
import { inputProvides, validateInputOptions } from "./plugin/provides.js";

export default defineGwenModule<InputModuleConfig>({
  meta: { name: "@gwenjs/input", configKey: "input" },
  defaults: { players: 1, devOverlay: false },
  validate: validateInputOptions,
  async setup(options: InputModuleConfig, kit: any) {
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
  },
});

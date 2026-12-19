/**
 * Declaration merging — augments @gwenjs/schema with input service and runtime hooks.
 * Activated as a side-effect when importing from '@gwenjs/input'.
 */

import type { InferHooks } from "@gwenjs/schema";
import type { InputHooks } from "./plugin/hooks.js";
import type { InputModuleConfig } from "./plugin/config.js";
import type { InputService } from "./players/input-service.js";
import type { PlayerInput } from "./players/player-input.js";

declare module "@gwenjs/schema" {
  interface GwenRuntimeHooks extends InferHooks<typeof InputHooks> {}

  interface GwenModuleOptions {
    input?: InputModuleConfig;
  }

  /** The input features a build can cut: the module flags declared in `module.ts`. */
  interface GwenFeatureRegistry {
    inputGamepad: boolean;
    inputTouch: boolean;
    inputGyro: boolean;
    inputVirtual: boolean;
    inputRecording: boolean;
  }

  interface GwenProvides {
    input: InputService;
    "player:0": PlayerInput;
    "player:1": PlayerInput;
    "player:2": PlayerInput;
    "player:3": PlayerInput;
  }
}

export {};

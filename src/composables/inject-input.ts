import { useEngine } from "#gwen/core";
import { GwenPluginNotFoundError } from "@gwenjs/schema";
import type { InputService } from "../players/input-service.js";
import "../augment.js";

/**
 * Returns the `input` service of the active engine for the composable named `composable`,
 * so that a context error names the export the caller used.
 *
 * @throws {GwenContextError} Outside an engine context, with `composable` set to the name.
 * @throws {GwenPluginNotFoundError} If InputPlugin is not registered.
 */
export function injectInput(composable: string): InputService {
  const input = useEngine(composable).tryInject("input");
  if (input) return input;
  throw new GwenPluginNotFoundError({
    pluginName: "@gwenjs/input",
    hint: "Add '@gwenjs/input' to modules in gwen.config.ts",
  });
}

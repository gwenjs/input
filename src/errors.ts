import { GwenError } from "@gwenjs/schema";

/** What a module flag of `@gwenjs/input` can cut from a build. */
export type InputCutFeature = "gamepad" | "touch" | "gyro" | "motion" | "virtual" | "recording";

/** Error codes of `@gwenjs/input`. */
export const InputErrorCodes = {
  /** The code read a device or a feature the build cut with its flag. */
  DEVICE_DISABLED: "INPUT:DEVICE_DISABLED",
} as const;

/**
 * Thrown when code reads a device or a feature the build cut (`input.gamepad`, `useTouch()`,
 * `useInputRecorder()`, a `recording` plugin option). A binding on a cut device never throws: it
 * reads idle.
 */
export class InputDeviceDisabledError extends GwenError {
  static readonly docsBase = "https://gwenjs.github.io/input";
  readonly feature: InputCutFeature;

  constructor(feature: InputCutFeature, composable: string) {
    // The define that cuts the feature when it is `false`. Declared in `module.ts`.
    const flag = `__GWEN_INPUT_${feature.toUpperCase()}__`;
    super(
      InputErrorCodes.DEVICE_DISABLED,
      `The ${feature} input was cut from this build (${flag} is false).`,
      {
        composable,
        hint: `Remove ${flag}: false from the build flags, or do not read the ${feature} input in this build.`,
      },
    );
    this.name = "InputDeviceDisabledError";
    this.feature = feature;
  }
}

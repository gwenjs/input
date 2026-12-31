import type { GestureSource } from "./binding.js";

/**
 * Motion gesture binding sources for gyroscope/accelerometer input.
 */
export const MotionGesture = {
  /**
   * A device shake gesture → `button` source.
   *
   * Triggers when the acceleration without gravity goes over the threshold, and ends after 300 ms
   * of calm: one shake counts once. Idle on a device that gives no acceleration without gravity.
   * Useful for "shake to undo", "shake to randomize", etc.
   *
   * @param options - Shake configuration.
   * @param options.threshold - Acceleration threshold in m/s² (default: 15).
   *
   * @example
   * ```typescript
   * bind(Undo, MotionGesture.Shake({ threshold: 15 }))
   * ```
   */
  Shake(options: { threshold?: number } = {}): GestureSource {
    return { _type: "motion:shake", threshold: options.threshold ?? 15 };
  },

  /**
   * A device tilt past an angle → `button` source.
   *
   * Pressed past the angle, released at 80 % of it. Smoothed as the gyroscope, and relative to
   * `gyro.calibrate()`. Follows the screen in portrait and in landscape.
   *
   * @param options - Tilt configuration.
   * @param options.axis - `roll`: left and right. `pitch`: front and back.
   * @param options.degrees - The angle. Over 0: right side down, or top up. Under 0: the other side.
   *
   * @example
   * ```typescript
   * bind(LeanLeft, MotionGesture.Tilt({ axis: 'roll', degrees: -30 }))
   * ```
   */
  Tilt(options: { axis: "roll" | "pitch"; degrees: number }): GestureSource {
    return { _type: "motion:tilt", axis: options.axis, degrees: options.degrees };
  },
} as const;

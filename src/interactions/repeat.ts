import type { InteractionDescriptor } from "../contexts/binding.js";

/**
 * Fires `isJustTriggered` repeatedly while held, like a keyboard auto-repeat.
 * It triggers on the press, `delay` seconds later, then every `interval` seconds.
 * When a frame longer than `interval` triggers, a full `interval` passes before the next one.
 *
 * @param opts.interval - Time between repeated triggers in seconds.
 * @param opts.delay - Time from the press to the first repeat, in seconds. Default, and for 0: `interval`.
 * @returns An `InteractionDescriptor` with `_type: 'repeat'`.
 *
 * @example
 * ```typescript
 * bind(SelectNext, Keys.ArrowDown, {
 *   interactions: [Repeat({ interval: 0.1, delay: 0.4 })]
 * })
 * ```
 */
export function Repeat(opts: { interval: number; delay?: number }): InteractionDescriptor {
  return { _type: "repeat", interval: opts.interval, delay: opts.delay ?? opts.interval };
}

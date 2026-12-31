/** A gamepad that a test moves, for `navigator.getGamepads()`. */
export interface TestPad extends Gamepad {
  readonly buttons: GamepadButton[];
  axes: number[];
}

/** A connected gamepad at rest, with 17 buttons and 4 axes. */
export function makePad(index = 0, axes: number[] = [0, 0, 0, 0]): TestPad {
  return {
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    axes,
    index,
    id: "Mock Gamepad",
    mapping: "standard",
    timestamp: 0,
    vibrationActuator: {
      playEffect: async () => "complete",
      reset: async () => "complete",
    },
  };
}

/** What `getGamepads()` gives when only the south button of the first gamepad is down. */
export function southDown(): (Gamepad | null)[] {
  const pad = makePad();
  pad.buttons[0] = { pressed: true, value: 1, touched: true };
  return [pad, null, null, null];
}

import { afterEach, describe, it, expect } from "vitest";
import { GwenPluginNotFoundError } from "@gwenjs/schema";
import type { GwenEngine } from "#gwen/core";
import { createEngine } from "@gwenjs/core/node";
import { InputPlugin } from "../src/index.js";
import type { InputPluginConfig, InputService } from "../src/index.js";
import { useAction } from "../src/composables/use-action.js";
import { useKeyboard } from "../src/composables/use-keyboard.js";
import { useMouse } from "../src/composables/use-mouse.js";
import { useGamepad } from "../src/composables/use-gamepad.js";
import { useTouch } from "../src/composables/use-touch.js";
import { useGyroscope } from "../src/composables/use-gyroscope.js";
import { usePointer } from "../src/composables/use-pointer.js";
import { useInput, usePlayer, useInputRecorder, useInputPlayback } from "../src/composables.js";
import { defineAction } from "../src/actions/define-action.js";
import { defineInputContext } from "../src/contexts/define-input-context.js";
import { bind } from "../src/contexts/binding.js";
import { Keys } from "../src/constants/keys.js";
import { GamepadButtons, GamepadStick, GyroAxis } from "../src/constants/gamepad.js";

const Jump = defineAction("jump", { type: "button" });
const gameplay = defineInputContext("gameplay", {
  priority: 0,
  bindings: [bind(Jump, Keys.Space)],
});

const engines: GwenEngine[] = [];

/** A started engine; the plugin is installed only when `config` is given. */
async function openEngine(config?: InputPluginConfig): Promise<GwenEngine> {
  const engine = await createEngine({ variant: "light", maxEntities: 64 });
  engines.push(engine);
  if (config) {
    await engine.use(
      InputPlugin({ contexts: { gameplay }, eventTarget: new EventTarget(), ...config }),
    );
  }
  await engine.startExternal();
  return engine;
}

function service(engine: GwenEngine): InputService {
  return engine.inject("input");
}

/** The error a composable throws when it runs inside the engine context. */
function thrownIn(engine: GwenEngine, composable: () => unknown): unknown {
  try {
    engine.run(composable);
  } catch (error) {
    return error;
  }
  return undefined;
}

function expectPluginNotFound(error: unknown): void {
  expect(error).toBeInstanceOf(GwenPluginNotFoundError);
  expect((error as GwenPluginNotFoundError).pluginName).toBe("@gwenjs/input");
  expect((error as GwenPluginNotFoundError).code).toBe("CORE:PLUGIN_NOT_FOUND");
}

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

// Verify we can import the constants
describe("Keys constants", () => {
  it("has Space key", () => {
    expect(Keys.Space).toBe("Space");
  });

  it("has letter keys", () => {
    expect(Keys.W).toBe("KeyW");
    expect(Keys.A).toBe("KeyA");
    expect(Keys.S).toBe("KeyS");
    expect(Keys.D).toBe("KeyD");
  });

  it("has arrow keys", () => {
    expect(Keys.ArrowUp).toBe("ArrowUp");
    expect(Keys.ArrowDown).toBe("ArrowDown");
    expect(Keys.ArrowLeft).toBe("ArrowLeft");
    expect(Keys.ArrowRight).toBe("ArrowRight");
  });

  it("has Enter and Escape", () => {
    expect(Keys.Enter).toBe("Enter");
    expect(Keys.Escape).toBe("Escape");
  });
});

describe("GamepadButtons constants", () => {
  it("has face buttons", () => {
    expect(GamepadButtons.South).toBe(0);
    expect(GamepadButtons.East).toBe(1);
    expect(GamepadButtons.West).toBe(2);
    expect(GamepadButtons.North).toBe(3);
  });

  it("has shoulder buttons", () => {
    expect(GamepadButtons.LeftBump).toBe(4);
    expect(GamepadButtons.RightBump).toBe(5);
  });
});

describe("GamepadStick constants", () => {
  it("has stick identifiers", () => {
    expect(GamepadStick.Left).toBeDefined();
    expect(GamepadStick.Right).toBeDefined();
  });
});

describe("GyroAxis constants", () => {
  it("has axis identifiers", () => {
    expect(GyroAxis.Roll).toBeDefined();
    expect(GyroAxis.Pitch).toBeDefined();
    expect(GyroAxis.Yaw).toBeDefined();
  });
});

describe("useAction composable", () => {
  it("throws GwenPluginNotFoundError when input plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useAction(Jump)));
  });

  it("returns action state when plugin is registered", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    target.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    await engine.advance(1 / 60);
    const state = engine.run(() => useAction(Jump, 0));
    expect(state.isPressed).toBe(true);
    expect(state.isJustTriggered).toBe(true);
    expect(state.isJustReleased).toBe(false);
  });

  it("defaults to player 0", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target, players: 2 });
    service(engine).player(1).deactivateContext("gameplay");
    target.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    await engine.advance(1 / 60);
    expect(engine.run(() => useAction(Jump)).isPressed, "default player").toBe(true);
    expect(engine.run(() => useAction(Jump, 1)).isPressed, "player 1").toBe(false);
  });
});

describe("useKeyboard composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useKeyboard()));
  });

  it("returns keyboard device when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useKeyboard())).toBe(service(engine).keyboard);
  });
});

describe("useMouse composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useMouse()));
  });

  it("returns mouse device when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useMouse())).toBe(service(engine).mouse);
  });
});

describe("useGamepad composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useGamepad()));
  });

  it("returns gamepad device when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useGamepad())).toBe(service(engine).gamepad);
  });
});

describe("useTouch composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useTouch()));
  });

  it("returns touch device when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useTouch())).toBe(service(engine).touch);
  });
});

describe("useGyroscope composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useGyroscope()));
  });

  it("returns gyro device when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useGyroscope())).toBe(service(engine).gyro);
  });
});

describe("useInput composable", () => {
  it("throws when plugin not registered", async () => {
    const engine = await openEngine();
    expectPluginNotFound(thrownIn(engine, () => useInput()));
  });

  it("returns input service when registered", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useInput())).toBe(service(engine));
  });
});

describe("usePlayer composable", () => {
  it("returns player from input service", async () => {
    const engine = await openEngine({ players: 2 });
    const player = engine.run(() => usePlayer(1));
    expect(player).toBe(service(engine).player(1));
    expect(player).not.toBe(service(engine).player(0));
  });
});

describe("useInputRecorder composable", () => {
  it("returns recorder from input service", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useInputRecorder())).toBe(service(engine).recorder);
  });
});

describe("useInputPlayback composable", () => {
  it("returns playback from input service", async () => {
    const engine = await openEngine({});
    expect(engine.run(() => useInputPlayback())).toBe(service(engine).playback);
  });
});

describe("two engines", () => {
  it("each composable reads the input service of the engine it runs in", async () => {
    const targetA = new EventTarget();
    const engineA = await openEngine({ eventTarget: targetA });
    const engineB = await openEngine({ eventTarget: new EventTarget() });
    expect(service(engineA)).not.toBe(service(engineB));
    const composables: ReadonlyArray<{
      name: string;
      run: () => unknown;
      own: (input: InputService) => unknown;
    }> = [
      { name: "useInput", run: () => useInput(), own: (input) => input },
      { name: "useKeyboard", run: () => useKeyboard(), own: (input) => input.keyboard },
      { name: "useMouse", run: () => useMouse(), own: (input) => input.mouse },
      { name: "useGamepad", run: () => useGamepad(), own: (input) => input.gamepad },
      { name: "useTouch", run: () => useTouch(), own: (input) => input.touch },
      { name: "useGyroscope", run: () => useGyroscope(), own: (input) => input.gyro },
      { name: "usePlayer", run: () => usePlayer(0), own: (input) => input.player(0) },
      { name: "useInputRecorder", run: () => useInputRecorder(), own: (input) => input.recorder },
      { name: "useInputPlayback", run: () => useInputPlayback(), own: (input) => input.playback },
    ];
    for (const { name, run, own } of composables) {
      for (const engine of [engineA, engineB]) {
        expect(engine.run(run), `${name} reads its own engine`).toBe(own(service(engine)));
      }
    }
    targetA.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    await engineA.advance(1 / 60);
    await engineB.advance(1 / 60);
    expect(engineA.run(() => useAction(Jump)).isPressed, "useAction in engine A").toBe(true);
    expect(engineB.run(() => useAction(Jump)).isPressed, "useAction in engine B").toBe(false);
  });
});

describe("usePointer composable", () => {
  it("returns mouse-based pointer state when no touch", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    target.dispatchEvent(new MouseEvent("mousemove", { clientX: 100, clientY: 200 }));
    await engine.advance(1 / 60);
    const result = engine.run(() => usePointer());
    expect(result.type).toBe("mouse");
    expect(result.position.x).toBe(100);
    expect(result.position.y).toBe(200);
    expect(result.isPressed).toBe(false);
  });

  it("returns pressed=true when left mouse button pressed", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    target.dispatchEvent(new MouseEvent("mousedown", { button: 0 }));
    await engine.advance(1 / 60);
    const result = engine.run(() => usePointer());
    expect(result.type).toBe("mouse");
    expect(result.isPressed).toBe(true);
    expect(result.isJustPressed).toBe(true);
  });

  it("returns touch-based pointer state when touching", async () => {
    const target = new EventTarget();
    const engine = await openEngine({ eventTarget: target });
    const point = {
      identifier: 1,
      clientX: 300,
      clientY: 400,
      pageX: 300,
      pageY: 400,
      screenX: 300,
      screenY: 400,
      radiusX: 1,
      radiusY: 1,
      rotationAngle: 0,
      force: 1,
      target: document.body,
    } as Touch;
    target.dispatchEvent(
      new TouchEvent("touchstart", { changedTouches: [point], touches: [point] }),
    );
    await engine.advance(1 / 60);
    const result = engine.run(() => usePointer());
    expect(result.type).toBe("touch");
    expect(result.position.x).toBe(300);
    expect(result.position.y).toBe(400);
    expect(result.isPressed).toBe(true);
  });
});

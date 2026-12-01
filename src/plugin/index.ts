import { definePlugin } from "@gwenjs/kit/plugin";
import type { GwenEngine } from "@gwenjs/core";
import { normalizeConfig } from "./config.js";
import type { InputPluginConfig } from "./config.js";
import { inputProvides } from "./provides.js";
import { InputService } from "../players/input-service.js";
import { PlayerInput } from "../players/player-input.js";
import type { DeviceAssignment, DeviceSet } from "../players/binding-resolver.js";
import { InputContext } from "../contexts/input-context.js";
import { KeyboardDevice } from "../devices/keyboard.js";
import { MouseDevice } from "../devices/mouse.js";
import { GamepadDevice } from "../devices/gamepad.js";
import { TouchDevice } from "../devices/touch.js";
import { GyroDevice } from "../devices/gyro.js";
import { VirtualControlsOverlay } from "../virtual/virtual-controls-overlay.js";
import { InputRecorder } from "../recording/recorder.js";
import { InputPlayback } from "../recording/playback.js";
import type { InputRecording } from "../recording/types.js";
import { InputDebugAPIImpl } from "../debug/debug-api.js";
import { DevOverlay } from "../debug/dev-overlay.js";

export type {
  InputPluginConfig,
  VirtualJoystickConfig,
  VirtualButtonConfig,
  DevOverlayConfig,
  NormalizedDevOverlayConfig,
} from "./config.js";

/**
 * Runtime hooks added to `GwenRuntimeHooks` by `@gwenjs/input`.
 * Imported by `augment.ts` to extend the engine's hook bus types.
 *
 * @example
 * ```typescript
 * engine.hooks.hook('input:contextActivated', (name, priority) => {
 *   console.log(`Context "${name}" activated at priority ${priority}`)
 * })
 * ```
 */
export interface InputPluginHooks {
  /**
   * Fired when a player activates an input context.
   * @param name - Context name.
   * @param priority - Context priority level.
   */
  "input:contextActivated": (name: string, priority: number) => void;
  /**
   * Fired when a player deactivates an input context.
   * @param name - Context name.
   */
  "input:contextDeactivated": (name: string) => void;
  /**
   * Fired when a device connects or disconnects.
   * @param type - Device type.
   * @param event - 'connected' or 'disconnected'.
   * @param index - Gamepad slot index (0 for keyboard/touch/gyro).
   */
  "input:deviceChanged": (
    type: "gamepad" | "touch" | "gyro",
    event: "connected" | "disconnected",
    index: number,
  ) => void;
  /**
   * Fired when a player's binding for an action changes (via rebind/reset).
   * @param playerId - Player slot index.
   * @param action - Action name (ActionRef.name).
   * @param index - Binding index that changed.
   */
  "input:bindingChanged": (playerId: number, action: string, index: number) => void;
  /**
   * Fired when the recording/playback state changes.
   * @param state - New recording state.
   */
  "input:recordingState": (state: "started" | "stopped" | "playing" | "paused") => void;
}

/** Options of the plugin when the caller passes none. */
const DEFAULTS: InputPluginConfig = {};

/**
 * The GWEN input plugin.
 *
 * Registers keyboard, mouse, gamepad, touch, and gyroscope device listeners,
 * provides the `InputService` and per-player `PlayerInput` instances via
 * `engine.provide()`, and drives the input pipeline each frame.
 *
 * ### Usage — module system (recommended)
 * ```typescript
 * // gwen.config.ts
 * export default defineConfig({
 *   modules: [['@gwenjs/input', { players: 2 }]],
 * })
 * ```
 *
 * ### Usage — direct
 * ```typescript
 * import { InputPlugin } from '@gwenjs/input'
 * import '@gwenjs/input/augment'
 *
 * await engine.use(InputPlugin({ players: 1 }))
 * ```
 */
export const InputPlugin = definePlugin(
  { provides: inputProvides, options: { defaults: DEFAULTS } },
  createInputPlugin,
);

function createInputPlugin(opts: Readonly<InputPluginConfig>) {
  // cfg is assigned in setup() so normalizeConfig (which resolves eventTarget)
  // runs at runtime in the browser, not at build time during gwen prepare.
  let cfg: ReturnType<typeof normalizeConfig>;
  let log: ReturnType<GwenEngine["logger"]["child"]>;

  let keyboard: KeyboardDevice | undefined;
  let mouse: MouseDevice | undefined;
  let gamepad: GamepadDevice | undefined;
  let touch: TouchDevice | undefined;
  let gyro: GyroDevice | undefined;
  let virtualControls: VirtualControlsOverlay | undefined;

  /** All player instances created during setup. */
  let players: PlayerInput[] = [];

  let recorder: InputRecorder | undefined;
  let playback: InputPlayback | undefined;
  /** Absolute frame counter, incremented each frame during recording. */
  let recordingFrameIndex = 0;

  let debugAPI: InputDebugAPIImpl | null = null;
  let debugOverlay: DevOverlay | null = null;

  return {
    name: "@gwenjs/input",

    setup(engine: GwenEngine) {
      cfg = normalizeConfig(opts);
      log = engine.logger.child("@gwenjs/input");

      keyboard = new KeyboardDevice();
      mouse = new MouseDevice();
      gamepad = new GamepadDevice();
      touch = new TouchDevice();
      gyro = new GyroDevice(cfg.gyro.smoothing, cfg.gyro.deadZone);

      try {
        if (typeof window !== "undefined") {
          keyboard.attach(cfg.eventTarget);
          mouse.attach(cfg.eventTarget, cfg.canvas ?? undefined);
          gamepad.attach(window);
          touch.attach(cfg.eventTarget, cfg.canvas ?? undefined);
          gyro.attach(window);

          gamepad.onConnect = (padIndex) => {
            engine.hooks.callHook("input:deviceChanged", "gamepad", "connected", padIndex);
          };
          gamepad.onDisconnect = (padIndex) => {
            engine.hooks.callHook("input:deviceChanged", "gamepad", "disconnected", padIndex);
          };

          // ── Virtual controls overlay ─────────────────────────────────────
          if (
            cfg.touch.enabled &&
            (cfg.touch.virtualJoysticks.length > 0 || cfg.touch.virtualButtons.length > 0)
          ) {
            virtualControls = new VirtualControlsOverlay(cfg.touch.forceVirtualControls);
            for (const jsCfg of cfg.touch.virtualJoysticks) {
              virtualControls.addJoystick(jsCfg);
            }
            for (const btnCfg of cfg.touch.virtualButtons) {
              virtualControls.addButton(btnCfg);
            }
            virtualControls.attach();
          }
        }
      } catch (err) {
        // Ensure no listeners leak if setup fails after partial attachment.
        if (typeof window !== "undefined") {
          keyboard?.detach(cfg.eventTarget);
          mouse?.detach(cfg.eventTarget);
          gamepad?.detach(window);
          touch?.detach(cfg.eventTarget);
          gyro?.detach(window);
          virtualControls?.detach();
        }
        throw err;
      }

      // ── Create PlayerInput instances ─────────────────────────────────────
      players = [];
      for (let i = 0; i < cfg.players; i++) {
        const ctx = new InputContext();

        // Register all configured contexts
        for (const def of cfg.contexts) {
          ctx.register(def);
        }

        // Activate default contexts (all registered if no explicit list provided)
        const toActivate = cfg.defaultActiveContexts ?? cfg.contexts.map((c) => c.name);
        for (const name of toActivate) {
          try {
            ctx.activate(name);
          } catch {
            /* ignore unregistered names */
          }
        }

        // Player 0 → keyboard+mouse; subsequent players → gamepads in order
        const assignment: DeviceAssignment =
          i === 0 ? { type: "keyboard+mouse", slot: 0 } : { type: "gamepad", slot: i - 1 };

        const deviceSet: DeviceSet = {
          keyboard: keyboard!,
          mouse: mouse!,
          gamepad: gamepad!,
          touch: touch!,
          gyro: gyro!,
          virtualControls,
        };

        const bindingsChangedCb = cfg.onBindingsChanged
          ? (snapshot: import("../players/bindings-snapshot.js").BindingsSnapshot) =>
              cfg.onBindingsChanged!(i, snapshot)
          : undefined;

        const player = new PlayerInput(i, ctx, deviceSet, assignment, bindingsChangedCb);

        // Provide logger to the player.
        player._log = log;

        // Wire engine hooks for context activation/deactivation and binding changes.
        const playerIdx = i;
        player._onHookContextActivated = (name, priority) => {
          engine.hooks.callHook("input:contextActivated", name, priority);
        };
        player._onHookContextDeactivated = (name) => {
          engine.hooks.callHook("input:contextDeactivated", name);
        };
        player._onHookBindingChanged = (action, bindingIndex) => {
          engine.hooks.callHook("input:bindingChanged", playerIdx, action, bindingIndex);
        };

        // Share accessibility profiles with each player.
        player._accessibilityProfiles = cfg.accessibilityProfiles;

        // Restore persisted bindings if provided
        if (cfg.initialBindings[i]) {
          player.importBindings(cfg.initialBindings[i]!);
        }

        players.push(player);
        engine.provide(`player:${i}` as "player:0" | "player:1" | "player:2" | "player:3", player);
      }

      const recorder_ = new InputRecorder(players);
      const playback_ = new InputPlayback(players);
      recorder = recorder_;
      playback = playback_;
      recordingFrameIndex = 0;

      // Wire recording state hooks.
      recorder_._onStateChanged = (state) => {
        engine.hooks.callHook("input:recordingState", state);
      };
      playback_._onStateChanged = (state) => {
        engine.hooks.callHook("input:recordingState", state);
      };

      const inputService = new InputService(
        players,
        {
          keyboard: keyboard!,
          mouse: mouse!,
          gamepad: gamepad!,
          touch: touch!,
          gyro: gyro!,
          virtualControls,
        },
        recorder_,
        playback_,
      );
      engine.provide("input", inputService);

      // Provide logger to the service.
      inputService._log = log;

      // Share accessibility profiles with the service.
      inputService._accessibilityProfiles = cfg.accessibilityProfiles;

      // Auto-play a recording supplied in config.
      if (cfg.recording) {
        playback_.load(cfg.recording as InputRecording);
        playback_.play();
      }

      // ── Debug API ────────────────────────────────────────────────────────
      if (!import.meta.env.PROD) {
        debugAPI = new InputDebugAPIImpl(
          players,
          {
            keyboard: keyboard!,
            mouse: mouse!,
            gamepad: gamepad!,
            touch: touch!,
            gyro: gyro!,
            virtualControls,
          },
          inputService,
        );
        inputService._debug = debugAPI;

        if (cfg.devOverlay && typeof window !== "undefined") {
          debugOverlay = new DevOverlay(debugAPI, cfg.devOverlay);
          debugOverlay.attach();
        }
      }

      // The frame work runs in two engine hooks. They are registered inside setup, so the engine
      // removes them on unuse and stop.
      engine.hooks.hook("engine:tick", (dt: number) => {
        if (typeof window === "undefined") return;
        // Advance playback before players update so _playbackStates is current.
        playback?._tick(dt);
        keyboard?.update();
        mouse?.update();
        gamepad?.update();
        touch?.update();
        gyro?.update();
        for (const player of players) player._updateFrame(dt);
      });

      engine.hooks.hook("engine:afterTick", () => {
        // Capture recording frame after all players have updated.
        const frameIdx = recordingFrameIndex++;
        recorder?._captureFrame(frameIdx);
        debugAPI?._tick(frameIdx);
      });

      log.info("initialized", { players: cfg.players });
    },

    teardown() {
      if (typeof window !== "undefined") {
        keyboard?.detach(cfg.eventTarget);
        mouse?.detach(cfg.eventTarget);
        gamepad?.detach(window);
        touch?.detach(cfg.eventTarget);
        gyro?.detach(window);
        virtualControls?.detach();
      }
      debugOverlay?.detach();
      log?.info("torn down");
    },

    onError(error: unknown, context: { phase: string; recover: () => void }) {
      // Input errors must NEVER crash the game.
      // A missing gamepad or failed gesture should not propagate to the engine crash handler.
      log.warn("input error — recovering", {
        phase: context.phase,
        error: String(error),
      });
      context.recover();
    },
  };
}

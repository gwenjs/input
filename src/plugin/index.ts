import { definePlugin } from "@gwenjs/kit/plugin";
import type { GwenPluginEngine } from "@gwenjs/schema";
import { normalizeConfig } from "./config.js";
import type { InputPluginConfig } from "./config.js";
import { browserMenu } from "./browser-menu.js";
import { isOfGame } from "../devices/page-point.js";
import { inputProvides, PLAYER_KEYS, validateInputOptions } from "./provides.js";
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
import { InputDebugAPIImpl } from "../debug/debug-api.js";
import { DevOverlay } from "../debug/dev-overlay.js";
import { dropUnseenTaps, lockHeldActions, lockHeldRaw } from "../players/scene-input.js";
import { GamepadOwners } from "../players/gamepad-owner.js";
import { updateTaken } from "../players/taken.js";
import { InputDeviceDisabledError } from "../errors.js";

// Build flag `scenes`, set by `gwen:features`. No define (tests, a plain bundler) means on.
const SCENES = typeof __GWEN_SCENES__ !== "undefined" ? __GWEN_SCENES__ : true;

// Module flags of the input features, declared in `module.ts`. No define means on.
declare const __GWEN_INPUT_GAMEPAD__: boolean | undefined;
declare const __GWEN_INPUT_TOUCH__: boolean | undefined;
declare const __GWEN_INPUT_GYRO__: boolean | undefined;
declare const __GWEN_INPUT_VIRTUAL__: boolean | undefined;
declare const __GWEN_INPUT_RECORDING__: boolean | undefined;
const GAMEPAD = typeof __GWEN_INPUT_GAMEPAD__ !== "undefined" ? __GWEN_INPUT_GAMEPAD__ : true;
const TOUCH = typeof __GWEN_INPUT_TOUCH__ !== "undefined" ? __GWEN_INPUT_TOUCH__ : true;
const GYRO = typeof __GWEN_INPUT_GYRO__ !== "undefined" ? __GWEN_INPUT_GYRO__ : true;
const VIRTUAL = typeof __GWEN_INPUT_VIRTUAL__ !== "undefined" ? __GWEN_INPUT_VIRTUAL__ : true;
const RECORDING = typeof __GWEN_INPUT_RECORDING__ !== "undefined" ? __GWEN_INPUT_RECORDING__ : true;

export { InputHooks } from "./hooks.js";
export type {
  InputPluginConfig,
  VirtualJoystickConfig,
  VirtualButtonConfig,
  DevOverlayConfig,
  NormalizedDevOverlayConfig,
} from "./config.js";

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
 * import { defineConfig } from '@gwenjs/app'
 * import input from '@gwenjs/input/module'
 *
 * export default defineConfig({
 *   modules: [input({ players: 2 })],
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
  { provides: inputProvides, options: { defaults: DEFAULTS, validate: validateInputOptions } },
  createInputPlugin,
);

function createInputPlugin(opts: Readonly<InputPluginConfig>) {
  // cfg is assigned in setup() so normalizeConfig (which resolves eventTarget)
  // runs at runtime in the browser, not at build time during gwen prepare.
  let cfg: ReturnType<typeof normalizeConfig>;
  let log: ReturnType<GwenPluginEngine["logger"]["child"]>;

  let keyboard: KeyboardDevice | undefined;
  let mouse: MouseDevice | undefined;
  let gamepad: GamepadDevice | undefined;
  let touch: TouchDevice | undefined;
  let gyro: GyroDevice | undefined;
  let virtualControls: VirtualControlsOverlay | undefined;

  let onContextMenu: ((event: Event) => void) | undefined;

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

    setup(engine: GwenPluginEngine) {
      cfg = normalizeConfig(opts);
      log = engine.logger.child("@gwenjs/input");

      // A recording to play in a build without recording is a mistake, not a no-op.
      if (!RECORDING && cfg.recording) {
        throw new InputDeviceDisabledError("recording", "InputPlugin({ recording })");
      }

      keyboard = new KeyboardDevice();
      mouse = new MouseDevice();
      gamepad = GAMEPAD ? new GamepadDevice() : undefined;
      touch = TOUCH ? new TouchDevice(cfg.touch.enabled) : undefined;
      gyro = GYRO
        ? new GyroDevice(cfg.gyro.smoothing, cfg.gyro.deadZone, cfg.gyro.enabled)
        : undefined;

      try {
        if (typeof window !== "undefined") {
          keyboard.attach(cfg.eventTarget);
          const readScreen = () => engine.tryInject("screenService");
          mouse.attach(cfg.eventTarget, cfg.canvas ?? undefined, readScreen);
          touch?.attach(cfg.eventTarget, cfg.canvas ?? undefined, readScreen);
          gyro?.attach(window);
          onContextMenu = browserMenu({
            setting: opts.mouse?.contextMenu,
            players: () => players,
            // The same element as for the positions.
            game: () =>
              cfg.canvas && !isOfGame(cfg.canvas)
                ? cfg.canvas
                : (engine.tryInject("layerManager")?.root ?? cfg.canvas),
          });
          cfg.eventTarget.addEventListener("contextmenu", onContextMenu);

          gamepad?.attach(window);

          // ── Virtual controls overlay ─────────────────────────────────────
          // Cut by its flag: the configured controls are not built, their bindings read idle.
          if (
            VIRTUAL &&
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
          cfg.eventTarget.removeEventListener("contextmenu", onContextMenu ?? null);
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
        // `validateInputOptions` rejected an unknown name before setup.
        for (const name of toActivate) ctx.activate(name);

        // Player 0 → keyboard+mouse; subsequent players → gamepads in order
        const assignment: DeviceAssignment =
          i === 0 ? { type: "keyboard+mouse", slot: 0 } : { type: "gamepad", slot: i - 1 };

        const deviceSet: DeviceSet = { keyboard, mouse, gamepad, touch, gyro, virtualControls };

        const { onBindingsChanged } = cfg;
        const bindingsChangedCb = onBindingsChanged
          ? (snapshot: import("../players/bindings-snapshot.js").BindingsSnapshot) =>
              onBindingsChanged.call(cfg, i, snapshot)
          : undefined;

        const player = new PlayerInput(i, ctx, deviceSet, assignment, bindingsChangedCb);

        // Provide logger to the player.
        player._log = log;

        // Wire engine hooks for context activation/deactivation and binding changes.
        const playerIdx = i;
        player._onHookContextActivated = (name, priority) => {
          engine.hooks.callHook("input:contextActivated", name, priority, playerIdx);
        };
        player._onHookContextDeactivated = (name) => {
          engine.hooks.callHook("input:contextDeactivated", name, playerIdx);
        };

        // Share accessibility profiles with each player.
        player._accessibilityProfiles = cfg.accessibilityProfiles;

        // Restore persisted bindings if provided
        const saved = cfg.initialBindings[i];
        if (saved) player.importBindings(saved);
        // After it: what the player starts with is no change.
        player._onHookBindingChanged = (action, bindingIndex) => {
          engine.hooks.callHook("input:bindingChanged", playerIdx, action, bindingIndex);
        };
        updateTaken(player, false);

        players.push(player);
        engine.provide(PLAYER_KEYS[i], player);
      }

      const owners = GAMEPAD ? new GamepadOwners(players) : undefined;
      if (gamepad && owners) {
        const tell = (event: "connected" | "disconnected") => (slot: number) => {
          const player = owners.ownerOf(slot)?.index;
          engine.hooks.callHook("input:deviceChanged", "gamepad", event, slot, player);
        };
        gamepad.onConnect = tell("connected");
        gamepad.onDisconnect = tell("disconnected");
      }

      const recorder_ = RECORDING ? new InputRecorder(players) : undefined;
      const playback_ = RECORDING ? new InputPlayback(players) : undefined;
      recorder = recorder_;
      playback = playback_;
      recordingFrameIndex = 0;

      // Wire recording state hooks.
      if (recorder_ && playback_) {
        recorder_._onStateChanged = (state) => {
          engine.hooks.callHook("input:recordingState", state);
        };
        playback_._onStateChanged = (state) => {
          engine.hooks.callHook("input:recordingState", state);
        };
      }

      const inputService = new InputService(
        players,
        { keyboard, mouse, gamepad, touch, gyro, virtualControls },
        recorder_,
        playback_,
      );
      engine.provide("input", inputService);

      // Provide logger to the service.
      inputService._log = log;

      // Share accessibility profiles with the service.
      inputService._accessibilityProfiles = cfg.accessibilityProfiles;

      // Auto-play a recording supplied in config.
      if (cfg.recording && playback_) {
        playback_.load(cfg.recording);
        playback_.play();
      }

      // ── Debug API ────────────────────────────────────────────────────────
      if (!import.meta.env.PROD) {
        debugAPI = new InputDebugAPIImpl(
          players,
          { keyboard, mouse, gamepad, touch, gyro, virtualControls },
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
      // Input time is the player's time: the real step of the frame, capped by the engine. The
      // simulation step is 0 under a modal, a hold or timeScale 0. Playback stays on `dt`.
      const real = opts.clock !== "simulation";
      engine.hooks.hook("engine:tick", (dt: number) => {
        if (typeof window === "undefined") return;
        // Advance playback before players update so _playbackStates is current.
        playback?._tick(dt);
        keyboard?.update();
        mouse?.update();
        gamepad?.update();
        touch?.update();
        virtualControls?.update();
        gyro?.update();
        owners?.tellShared();
        const step = real ? engine.time.realDeltaTime : dt;
        for (const player of players) player._updateFrame(step);
      });

      // The scene stack changed (scene replaced, overlay opened or closed): what is held now is
      // not a press in what comes next.
      if (SCENES && opts.lockHeldOnSceneChange !== false) {
        const raw = opts.lockHeldOnSceneChange === "all";
        const lockHeld = (): void => {
          // First: the lock reads what a frame saw or a finger holds, not a tap that waits.
          touch?.dropUnseen();
          if (virtualControls) dropUnseenTaps(virtualControls.machine);
          lockHeldActions(players);
          if (keyboard && mouse) {
            const lockRaw = raw ? lockHeldRaw : dropUnseenTaps;
            lockRaw(keyboard.machine);
            lockRaw(mouse.buttons);
          }
        };
        // One lock per scene change. An entry locks at `scene:enter`: the scene runs from there,
        // and its enter transition can last frames before `scene:stack`. A change with no entry
        // (an overlay closed, `back()` to a kept scene) locks at `scene:stack`.
        let entered = false;
        engine.hooks.hook("scene:enter", () => {
          entered = true;
          lockHeld();
        });
        engine.hooks.hook("scene:stack", () => {
          if (!entered) lockHeld();
          entered = false;
        });
      } else if (SCENES) {
        // Nothing is locked: a context that a scene opens as it starts, or closes as it ends, keeps
        // what is held. The scopes of the scene end before `scene:leave`.
        const entered = new Set<string>();
        for (const player of players) player._entered = entered;
        engine.hooks.hook("scene:enter", (name) => void entered.add(name));
        engine.hooks.hook("scene:beforeLeave", (name) => void entered.delete(name));
        // A kept scene that wakes runs `onEnter` again, then `scene:enter`.
        engine.hooks.hook("scene:sleep", (name) => void entered.delete(name));
      }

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
        cfg.eventTarget.removeEventListener("contextmenu", onContextMenu ?? null);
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

// Side-effect: augment engine types
import "./augment.js";

// Plugin
export { InputHooks, InputPlugin } from "./plugin/index.js";
export type {
  InputPluginConfig,
  VirtualJoystickConfig,
  VirtualButtonConfig,
  DevOverlayConfig,
} from "./plugin/index.js";
// In the inferred type of `InputPlugin(...)`: a kit that exports its plugin names it.
export type { InputServiceKey } from "./plugin/provides.js";

// Errors
export { InputDeviceDisabledError, InputErrorCodes } from "./errors.js";
export type { InputCutFeature } from "./errors.js";

// DX APIs
export * from "./actions/index.js";
export * from "./contexts/index.js";
export * from "./constants/index.js";
export * from "./devices/index.js";
export * from "./processors/index.js";
export * from "./interactions/index.js";

// Virtual controls
export { VirtualControlsOverlay } from "./virtual/index.js";

// Composables
export { useInput, usePlayer, useInputRecorder, useInputPlayback } from "./composables.js";
export * from "./composables/index.js";

// Players
export * from "./players/index.js";

// Recording / playback
export * from "./recording/index.js";

// Debug API
export type {
  InputDebugAPI,
  InputDebugSnapshot,
  ActionEvent,
  BindingMapEntry,
  ActionTriggeredEvent,
  ContextChangedEvent,
  BindingChangedEvent,
  DeviceChangedEvent,
  RecordingStateEvent,
} from "./debug/index.js";

// Types
export type * from "./types.js";

// Helpers
export { forPlayers } from "./helpers/for-players.js";

// Accessibility
export * from "./accessibility/index.js";

// module.ts default export — allows the module system to resolve '@gwenjs/input' as a string entry
export { default } from "./module.js";

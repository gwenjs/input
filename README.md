# @gwenjs/input

[![npm version](https://img.shields.io/npm/v/@gwenjs/input?style=flat-square&color=crimson)](https://www.npmjs.com/package/@gwenjs/input)
[![CI](https://img.shields.io/github/actions/workflow/status/gwenjs/input/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/gwenjs/input/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-gwenjs.github.io%2Finput-blue?style=flat-square)](https://gwenjs.github.io/input/)
[![License: MPL-2.0](https://img.shields.io/badge/license-MPL--2.0-orange?style=flat-square)](https://www.mozilla.org/en-US/MPL/2.0/)

Type-safe, composables-first input plugin for the GWEN game engine.

Handles keyboard, mouse, gamepad, touch, and gyroscope input through a unified action system with stackable input contexts, runtime rebinding, processor pipelines, and multi-player support.

---

## Installation

```sh
pnpm add @gwenjs/input
```

```sh
npm install @gwenjs/input
```

---

## Quick Start

### Module system (recommended)

```typescript
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'

export default defineConfig({
  modules: [input({ players: 1 })],
})
```

### Direct usage

```typescript
import { createEngine } from '@gwenjs/core'
import { InputPlugin } from '@gwenjs/input'
import '@gwenjs/input/augment'

const engine = await createEngine({ ... })
await engine.use(InputPlugin({ players: 1 }))
```

---

## Defining Actions and Contexts

### `defineInputSchema` — recommended for most games

Co-locates actions and their default bindings in a single declaration. Returns fully-typed `ActionRef<T>` values.

```typescript
// src/actions.ts
import { defineInputSchema, Keys, GamepadButtons, GamepadStick,
         Composite2D, DeadZone, Smooth, Scale, Hold } from '@gwenjs/input'

export const { actions, context: GameplayContext } = defineInputSchema('gameplay', {
  priority: 0,
  actions: {
    Jump:   { type: 'button', bindings: [Keys.Space, GamepadButtons.South] },
    Move:   { type: 'axis2d', bindings: [
      Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
      { source: GamepadStick.Left, processors: [DeadZone(0.15), Smooth(0.08)] },
    ]},
    Sprint: { type: 'button', bindings: [
      { source: Keys.ShiftLeft, interactions: [Hold({ holdTime: 0.1 })] },
    ]},
  },
})
```

### `defineAction` + `defineInputContext` — for multi-context action sharing

```typescript
import { defineAction, defineInputContext, bind, Keys, GamepadButtons } from '@gwenjs/input'

const Jump = defineAction('Jump', { type: 'button' })
const Move = defineAction('Move', { type: 'axis2d' })

export const GameplayContext = defineInputContext('gameplay', {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, GamepadButtons.South),
  ],
})
```

---

## Reading Actions

```typescript
import { usePlayer, useAction } from '@gwenjs/input'
import { actions } from '../actions'

// Read an action inside onUpdate: its state is a copy of one frame,
// a state kept from an earlier frame never changes.
onUpdate((dt) => {
  const jump = useAction(actions.Jump)   // ButtonActionState, player 0 by default
  const move = useAction(actions.Move)   // Axis2DActionState

  if (jump.isJustTriggered) player.jump()
  entity.velocity.x = move.value.x * speed
  entity.velocity.y = move.value.y * speed

  // Per-player access
  const p2Jump = usePlayer(1).action(actions.Jump)
})
```

---

## Multi-Player

```typescript
// src/scenes/level.ts, with input({ players: 2 }) in gwen.config.ts
import { defineScene, useSystem } from '@gwenjs/core/scene'
import { defineSystem, onUpdate } from '@gwenjs/core/system'
import { forPlayers, usePlayer } from '@gwenjs/input'
import { actions } from '../actions'

const MovementSystem = defineSystem((playerIndex: number) => {
  const player = usePlayer(playerIndex)
  onUpdate(() => {
    const move = player.action(actions.Move)
    // ...
  })
})

// One system per player
export const Level = defineScene('Level', () => {
  for (const system of forPlayers(2, MovementSystem)) useSystem(system)
})
```

---

## Processors

Applied in order to raw input values:

| Processor | Description |
|---|---|
| `DeadZone(threshold)` | Set to 0 if \|value\| < threshold |
| `Scale(factor)` | Multiply by factor |
| `Invert()` | Multiply by −1 |
| `InvertX()` / `InvertY()` | Invert single axis (axis2d only) |
| `Clamp(min, max)` | Clamp to range |
| `Normalize()` | Normalise axis2d to unit vector |
| `Smooth(factor)` | Lerp toward target per frame |
| `SwizzleXY()` | Swap x and y |

---

## Interactions

Applied to button bindings to control when `isJustTriggered` fires:

| Interaction | Description |
|---|---|
| `Press()` | Default — fires on first down frame |
| `Release()` | Fires on release frame |
| `Tap({ maxDuration? })` | Press + release within maxDuration |
| `Hold({ holdTime })` | Held for holdTime seconds |
| `DoubleTap({ maxGap? })` | Two taps within maxGap |
| `AllOf(...keys)` | All specified keys held simultaneously |
| `ChordedWith(actionRef, condition)` | Only fires if action is in given state |
| `Toggle()` | Press once = on, press again = off |
| `Repeat({ interval, delay? })` | Auto-repeat while held |

---

## Rebinding

```typescript
const p1 = usePlayer(0)

// Interactive — resolves with the next input received
const source = await p1.captureNextInput({ timeout: 5000 })
if (source !== null) p1.rebind(actions.Jump, 0, source)

// Programmatic
p1.rebind(actions.Jump, 0, 'Enter')
p1.resetBinding(actions.Jump, 0)
p1.resetBindings()

// Serialise / restore
const snapshot = p1.exportBindings()
localStorage.setItem('bindings', JSON.stringify(snapshot))
p1.importBindings(JSON.parse(localStorage.getItem('bindings')!))
```

---

## Accessibility

```typescript
import { builtInProfiles } from '@gwenjs/input'

// Register profiles
InputPlugin({
  accessibilityProfiles: {
    'one-handed-left': builtInProfiles.oneHandedLeft,
    'custom': myCustomProfile,
  }
})

// Activate from settings UI
const input = useInput()
input.player(0).activateAccessibilityProfile('one-handed-left')

// List available profiles
input.getAccessibilityProfiles()  // ['one-handed-left', 'custom']

// Get remappable actions for UI
input.player(0).getRemappableActions()
// [{ name: 'Jump', type: 'button', bindings: [{ index: 0, context: 'gameplay', source: 'Space', displayName: 'Space', isOverridden: false }] }]
```

---

## Raw Device Access

Escape hatches for direct device reading without the action system:

```typescript
import { useKeyboard, useMouse, useGamepad, useTouch, useGyroscope, usePointer } from '@gwenjs/input'

const kb   = useKeyboard()
const mouse = useMouse()
const pad  = useGamepad(0)    // slot 0
const touch = useTouch()
const gyro = useGyroscope()
const ptr  = usePointer()     // unified mouse + touch

// Pointer state
ptr.position   // { x, y } the point of the game under the pointer
ptr.isPressed
ptr.type       // 'mouse' | 'touch'
ptr.delta      // { x, y } movement this frame, in pixels of the game

// Gyroscope
gyro.orientation    // { roll, pitch, yaw } in degrees
gyro.rotationRate   // { alpha, beta, gamma } in deg/s
gyro.acceleration   // { x, y, z } in m/s²
gyro.isAvailable
gyro.isPermitted
gyro.calibrate()           // set current orientation as zero
gyro.resetCalibration()
```

### iOS gyro permission

```typescript
button.onclick = async () => {
  const result = await useInput().requestMotionPermission()
  // 'granted' | 'denied' | 'unavailable'
}
```

---

## Input Recording / Playback

```typescript
const recorder = useInputRecorder()
const playback = useInputPlayback()

recorder.start()
// ... run scenario ...
recorder.stop()
const rec = recorder.export()

// Playback
playback.load(rec)
playback.play()
playback.loop = true       // loop for demo screens
playback.speed = 0.5       // half speed
playback.onComplete(() => backToMenu())
```

---

## Public API Reference

Exports of the package root, and of `@gwenjs/input/module` where a row says so, that the sections above do not cover, grouped by role. `public-api.snap.json` is checked in CI by `gwen-conformance`, which requires every snapshot name to appear in this README.

### Hooks

| Export | Description |
|---|---|
| `InputHooks` | `defineHooks` value that declares the five `input:*` runtime hooks: context activated, context deactivated, device changed, binding changed, recording state |

### Service and handles

| Export | Description |
|---|---|
| `InputService` | The `input` service: player slots, the device instances, recorder, playback, debug API, accessibility profile names |
| `PlayerInput` | One player: context stack, device assignment, action evaluation, rebinding, binding snapshots |
| `InputRecorder`, `InputPlayback` | Capture a delta-encoded recording, and replay it over the live input |
| `InputPluginConfig` | Options accepted by `InputPlugin()`, all optional |
| `InputServiceKey` | The names of the services `InputPlugin()` provides: `"input"` and `"player:0"` to `"player:3"`. TypeScript writes it in the declarations of a kit that exports its input plugin |
| `InputModuleConfig` | Options accepted by `input()` in `gwen.config.ts`, from `@gwenjs/input/module` |
| `PointerState` | Value returned by `usePointer()`: mouse or touch, whichever is active |

### Devices

| Export | Description |
|---|---|
| `InputDevice` | Interface shared by the device adapters: attach, detach, update, reset |
| `DeviceType`, `DeviceAssignment`, `DeviceSet` | Device category of a player, its assignment (type and gamepad slot), and the device instances available to one player |
| `MouseDevice`, `MousePosition`, `MouseButtonState` | Mouse device, its position (in the game and in the window) and button state |
| `TouchDevice`, `TouchPoint` | Touch device and one touch point (position, delta, phase) |
| `GamepadDevice`, `GamepadButtonId`, `GamepadStickId` | Gamepad device and the identifiers of its buttons and sticks |
| `GyroDevice`, `GyroState`, `GyroVelocity`, `GyroAxisId` | Gyroscope device, its orientation and rotation rate, and the identifiers of its axes |
| `KeyCode`, `KeyState` | Keyboard key code and key state |

### Binding sources

| Export | Description |
|---|---|
| `MouseButton`, `MouseDelta`, `MouseWheel` | Mouse button sources, movement delta source (axis2d) and wheel source (axis1d) |
| `MousePressPosition`, `MouseReleasePosition` | Where a mouse button was last pressed or released (axis2d, pixels of the game) |
| `TouchGesture`, `MotionGesture` | Gesture sources for touch and for device motion |
| `GyroAxis` | Gyroscope axis sources: roll, pitch, yaw (axis1d) and rotation rate (axis2d) |
| `Composite` | Two keys (negative and positive) as one axis1d source |
| `GestureSource`, `VirtualSource` | Types of the gesture and on-screen control sources |
| `CompositeSource`, `Composite1DSource`, `MouseDeltaSource`, `MousePositionSource`, `MouseWheelSource` | Types of what `Composite2D`, `Composite`, `MouseDelta`, `MousePressPosition` and `MouseWheel` return |
| `VirtualButton`, `VirtualJoystick` | Sources that bind an action to an on-screen button or joystick declared in `InputPluginConfig.touch`. `{ axis: 'x' }` reads one axis of a joystick |
| `VirtualButtonConfig`, `VirtualJoystickConfig` | Declarations of on-screen buttons and joysticks |
| `VirtualControlsOverlay` | DOM overlay that draws the on-screen buttons and joysticks |
| `resolveSource` | Reads the raw value of a binding source from a `DeviceSet` |

### Actions and bindings

| Export | Description |
|---|---|
| `ActionType`, `ActionState`, `Axis1DActionState` | Action kinds and their per-frame state |
| `ActionSchemaEntry`, `ActionSchemaMap`, `InputSchemaResult`, `RefsFromSchema` | Types of `defineInputSchema` input and result |
| `InputContextDef` | What `defineInputContext` returns: name, priority and bindings |
| `BindingSource`, `BindingEntry`, `BindingOptions`, `BindingsSnapshot`, `BindingImportIssue` | Binding declarations, the serialisable snapshot of overrides, and what `importBindings()` left out |
| `RemappableAction`, `AccessibilityProfile` | Data for rebinding screens, and a named `BindingsSnapshot` preset |

### Processors and interactions

| Export | Description |
|---|---|
| `ProcessorDescriptor`, `ProcessorPipeline` | Processor marker created by the processor factories, and the pipeline that applies them |
| `InteractionDescriptor`, `InteractionPipeline`, `InteractionResult` | Interaction marker created by the interaction factories, the pipeline that evaluates them, and its per-frame result |

### Recording

| Export | Description |
|---|---|
| `InputRecording`, `InputRecordingFrame`, `InputRecordingChange`, `InputRecordingChangeValue`, `InputRecordingState` | Recorded data and recording state |

### Errors

| Export | Description |
|---|---|
| `InputDeviceDisabledError`, `InputErrorCodes`, `InputCutFeature` | `INPUT:DEVICE_DISABLED`: the code read a device or a feature the build cut (`feature` names it) |

### Debug API

| Export | Description |
|---|---|
| `InputDebugAPI`, `InputDebugSnapshot`, `DevOverlayConfig` | Development-only debug interface (`InputService.debug`), its per-frame snapshot, and the dev overlay options |
| `ActionEvent`, `ActionTriggeredEvent`, `BindingMapEntry` | Action history entry, action trigger event, and flat description of one binding |
| `BindingChangedEvent`, `ContextChangedEvent`, `DeviceChangedEvent`, `RecordingStateEvent` | Events delivered to the debug API callbacks |

---

## Sub-path Exports

| Path | Contents |
|---|---|
| `@gwenjs/input` | Full public API |
| `@gwenjs/input/module` | Build-time module definition |
| `@gwenjs/input/processors` | Processor functions only |
| `@gwenjs/input/interactions` | Interaction functions only |
| `@gwenjs/input/constants` | `Keys`, `GamepadButtons`, `GamepadStick`, etc. |
| `@gwenjs/input/devices` | Device classes (`KeyboardDevice`, etc.) |
| `@gwenjs/input/augment` | Side-effect: extends `GwenProvides` types |

---

## Plugin Configuration

```typescript
InputPlugin({
  players: 2,
  contexts: { gameplay: GameplayContext, menu: MenuContext },
  defaultActiveContexts: ['gameplay'],
  touch: {
    enabled: true,
    virtualJoysticks: [{ id: 'move-stick', side: 'left', size: 120 }],
    virtualButtons:   [{ id: 'jump-btn', label: '↑', position: { x: 80, y: 85 } }],
  },
  gyro: { smoothing: 0.1, deadZone: 0.02 },
  devOverlay: { position: 'bottom-right', opacity: 0.85 },
  onBindingsChanged(playerIndex, snapshot) {
    localStorage.setItem(`bindings-p${playerIndex}`, JSON.stringify(snapshot))
  },
  initialBindings: [
    JSON.parse(localStorage.getItem('bindings-p0') ?? 'null'),
  ],
})
```

---

## License

[MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/)

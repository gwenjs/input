# Actions

Actions are the central abstraction in `@gwenjs/input`. Instead of checking raw key codes in your game logic, you define named actions and map them to input sources in contexts. This decouples game logic from physical controls and enables runtime rebinding.

## defineAction

```ts
function defineAction<T extends ActionType>(
  name: string,
  config: { type: T }
): ActionRef<T>
```

Creates a typed action reference whose identity is its name.

```ts
import { defineAction } from '@gwenjs/input'

export const Jump    = defineAction('Jump',    { type: 'button' })
export const Throttle = defineAction('Throttle', { type: 'axis1d' })
export const Move    = defineAction('Move',    { type: 'axis2d' })
```

### ActionType

| Type      | Value shape                          | Use case                          |
|-----------|--------------------------------------|-----------------------------------|
| `button`  | `ButtonActionState`                  | Jump, shoot, confirm, cancel      |
| `axis1d`  | `Axis1DActionState` — `value: number` | Throttle, brake, scroll wheel     |
| `axis2d`  | `Axis2DActionState` — `value: {x,y}` | Move, aim, camera, joystick       |

### ActionRef

Each call to `defineAction` returns an `ActionRef<T>`:

```ts
interface ActionRef<T extends ActionType> {
  readonly id: string     // the name: it is the identity of the action
  readonly name: string   // used in debug output and serialization
  readonly type: T        // literal type preserved for full TS inference
}
```

Export `ActionRef` objects from a shared module. Two actions of one name are one action, and they must have the same type: `input({ contexts })` refuses two types.

## bind

```ts
function bind<T extends ActionType>(
  action: ActionRef<T>,
  source: BindingSource,
  options?: BindingOptions
): BindingEntry
```

Creates a binding entry that maps an action to an input source, optionally with processors and interactions.

```ts
import { bind } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
import { DeadZone, Smooth } from '@gwenjs/input/processors'
import { Hold } from '@gwenjs/input/interactions'

bind(Jump, Keys.Space)
bind(Jump, GamepadButtons.South)
bind(Move, GamepadStick.Left, { processors: [DeadZone(0.15), Smooth(0.08)] })
bind(Sprint, Keys.ShiftLeft, { interactions: [Hold({ holdTime: 0.1 })] })
```

### BindingSource types

| Source | Type | Gives | Example |
|--------|------|-------|---------|
| Keyboard key | `string` | button | `Keys.Space`, `'KeyW'`, `'ArrowUp'` |
| Mouse button | `string` | button | `MouseButton.Left`, `Middle`, `Right`, `Back`, `Forward` |
| Gamepad button | `number` | button | `GamepadButtons.South` (0), `GamepadButtons.East` (1) |
| Gamepad stick | `string` | two axes | `GamepadStick.Left`, `GamepadStick.Right` |
| One axis of a gamepad stick | `string` | one axis | `GamepadStick.LeftX`, `LeftY`, `RightX`, `RightY` |
| Composite 2D | `CompositeSource` | two axes | `Composite2D({ up, down, left, right })` |
| Composite 1D | `Composite1DSource` | one axis | `Composite({ negative, positive })` |
| Mouse delta | `MouseDeltaSource` | two axes | `MouseDelta()` |
| Place of a click | `MousePositionSource` | two axes | `MousePressPosition(MouseButton.Right)`, `MouseReleasePosition(MouseButton.Right)` |
| Mouse wheel | `MouseWheelSource` | one axis | `MouseWheel()` |
| Touch gesture | `GestureSource` | button | `TouchGesture.Tap()`, `TouchGesture.Swipe()` |
| Two-finger gesture | `GestureSource` | one axis | `TouchGesture.Pinch()`, `TouchGesture.Rotate()` |
| On-screen button | `VirtualSource` | button | `VirtualButton('id')` |
| On-screen joystick | `VirtualSource` | two axes | `VirtualJoystick('id')` |
| One axis of an on-screen joystick | `VirtualSource` | one axis | `VirtualJoystick('id', { axis: 'x' })` |
| Gyro axis | `string` | one axis | `GyroAxis.Roll`, `GyroAxis.Pitch`, `GyroAxis.Yaw` |
| Gyro rotation rate | `string` | two axes | `GyroAxis.RotationRate` |
| Motion gesture | `GestureSource` | button | `MotionGesture.Shake()`, `MotionGesture.Tilt({ axis: 'roll', degrees: 30 })` |

A keyboard key is a `KeyboardEvent.code`, not the letter: `Keys.Q` is `'KeyQ'`. A dev build refuses `bind(Left, 'Q')` and says to write `KeyQ`. The same goes for `Composite`, `Composite2D` and `AllOf`. A code that `Keys` does not list works too, such as `'IntlBackslash'`. So a word that GWEN does not know passes with no message: check the spelling of `'Jumpp'`, or write `Keys.…`.

Make a source with its function: it sees a mistake in the name of an option. `TouchGesture.Tap({ finger: 2 })` is a type error, because the option is `fingers`. In `bind()`, an object written by hand can hide such a mistake.

A plain number is always a gamepad button: `bind(Attack, 0)` answers to `GamepadButtons.South`, never to a click. For the mouse, write `bind(Attack, MouseButton.Left)`.

An `axis1d` action takes a source of one axis, or a button (0 or 1). An `axis2d` action takes a source of two axes. Another source is a type error, in `bind()` and in `defineInputSchema()`. The load of `gwen.config.ts` and a dev build refuse it too, with the action, the source and what to bind:

```ts
bind(Steer, VirtualJoystick('stick', { axis: 'x' })) // left or right, from -1 to 1
bind(Steer, GamepadStick.LeftX)                      // not GamepadStick.Left
bind(Move, Composite2D({ up, down, left, right }))   // not Keys.W
```

`axis: 'x'` is the horizontal part of the joystick: on a diagonal it is below 1.

### The value of an axis

Several sources can drive one axis action: WASD, the arrows and a stick.

- A key, a button, a stick, a joystick on the screen and the angle of the device (`GyroAxis.Roll`, `Pitch`, `Yaw`) are **positions**. The strongest one of each direction counts. D and the right arrow give 1, not 2. Left and right give 0.
- `MouseDelta`, `MouseWheel`, `TouchGesture.Pinch`, `TouchGesture.Rotate` and `GyroAxis.RotationRate` are **amounts**: how much something moved, or its speed. They are added, and added to the positions.

A key, a button, a stick or a joystick on the screen goes from -1 to 1. The others have their own unit: pixels of the game for the mouse, pixels of the page for a pinch, one step for the wheel, radians for a rotation, degrees for an angle, and degrees per second for `RotationRate`. Bring them to your scale with `Scale()`. The value is not cut: `Scale(2)` on a stick gives up to 2. Add `Clamp(-1, 1)` to keep a source in the range.

Up and right on a keyboard give `{ x: 1, y: -1 }`, which is longer than 1. `Normalize()` makes it as long as one direction. It works on one source at a time: up on WASD with right on the arrows stays longer than 1.

### Motion gestures

```ts
bind(Undo, MotionGesture.Shake())                                // 15 m/s² or your { threshold }
bind(LeanRight, MotionGesture.Tilt({ axis: 'roll', degrees: 30 }))
bind(LeanLeft, MotionGesture.Tilt({ axis: 'roll', degrees: -30 }))
bind(LookUp, MotionGesture.Tilt({ axis: 'pitch', degrees: 20 })) // the top of the screen comes up
```

- **Shake** triggers when the acceleration, without gravity, goes over the threshold. The action stays pressed until 300 ms of calm, so one shake counts once. A device that does not give the acceleration without gravity leaves the action idle, and a dev build says so in the console: bind a button too.
- **Tilt** is pressed past the angle and released at 80 % of it (24° for 30°). The zero is a phone that lies flat: call `useGyroscope().calibrate()` to make the current position the zero, above all before a `pitch` tilt. A `roll` goes from -90° to 90°: do not calibrate a phone that lies on its side. There, a `pitch` tilt keeps the state it had. It has the smoothing of the gyroscope. It follows the screen in portrait and in landscape, where the browser gives `screen.orientation`; elsewhere it reads as in portrait.
- On iOS, call [`requestMotionPermission()`](/api/input-service#requestmotionpermission) from a tap first. Without it, both stay idle.

### BindingOptions

| Option | Type | Description |
|--------|------|-------------|
| `processors` | `ProcessorDescriptor[]` | Transform the raw value before it reaches the action state. E.g. `DeadZone(0.15)`, `Smooth(0.1)`, `Invert()`, `Scale(2)`, `Clamp(-1, 1)`, `Normalize()`. |
| `interactions` | `InteractionDescriptor[]` | Control when `isJustTriggered`/`isJustReleased` fire. E.g. `Hold({ holdTime: 0.3 })`, `Tap({ maxDuration: 0.2 })`, `DoubleTap()`, `Toggle()`, `Repeat({ interval: 0.1 })`. |

## defineInputSchema (recommended)

For most games, co-locate action definitions with their bindings using `defineInputSchema`:

```ts
import { defineInputSchema, Composite2D } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
import { DeadZone, Smooth } from '@gwenjs/input/processors'

export const { actions, context: GameplayContext } = defineInputSchema('gameplay', {
  priority: 0,
  actions: {
    Jump: {
      type: 'button',
      bindings: [Keys.Space, GamepadButtons.South],
    },
    Move: {
      type: 'axis2d',
      bindings: [
        Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
        { source: GamepadStick.Left, processors: [DeadZone(0.15), Smooth(0.08)] },
      ],
    },
    Sprint: {
      type: 'button',
      bindings: [{ source: Keys.ShiftLeft, interactions: [Hold({ holdTime: 0.1 })] }],
    },
  },
})

// actions.Jump : ActionRef<'button'>  ✅
// actions.Move : ActionRef<'axis2d'>  ✅
```

The returned `actions` object contains fully typed `ActionRef<T>` — the literal type is preserved through TypeScript's const generic inference. Pass `context` under its name to `InputPlugin({ contexts: { gameplay: GameplayContext } })`.

## Reading action state

```ts
import { useAction } from '@gwenjs/input'
import { actions } from './actions'

onUpdate(() => {
  const jump = useAction(actions.Jump) // ButtonActionState
  const move = useAction(actions.Move) // Axis2DActionState

  if (jump.isJustTriggered) { /* first frame the jump activates */ }
  if (jump.isPressed)        { /* every frame while held */ }
  if (jump.isJustReleased)   { /* first frame after release */ }
  console.log(jump.holdTime)  // seconds held

  console.log(move.value.x, move.value.y) // processed
  console.log(move.rawValue)              // before processors
  console.log(move.magnitude)             // Euclidean length
})
```

## Buttons held across a scene change

When the scene stack changes (a scene replaced, an overlay opened or closed, `back()`), a button held at that moment is not a press in what comes next. The plugin option `lockHeldOnSceneChange` sets this. The plugin reads it only in a game with scenes.

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'

export default defineConfig({
  modules: [input({ lockHeldOnSceneChange: 'actions' })],
})
```

| Value | Effect |
|-------|--------|
| `true` or `'actions'` (default) | Every button action that is down at the change reads not pressed (`isPressed`, `isJustTriggered` and `isJustReleased` all `false`) until its source is released and pressed again. This holds whatever the binding: a key, a mouse button or a gamepad button. Each held key of a composite waits alone, until it is released once, and the other keys act: with D held, W starts the action at once; with A and D held, D starts nothing when A is let go. Every registered context is covered, active or not. Axis actions keep their value; with `Smooth`, those of a context that opens again start from 0. Raw device reads (`useKeyboard`, `useMouse`, `useGamepad`) are unchanged. |
| `'all'` | The same, and every keyboard key and mouse button that is down reads idle (`useKeyboard().isPressed`, `useMouse().isButtonPressed`, and every action bound to them, axes included) until released and pressed again. OS key auto-repeat does not unlock; a window blur clears the lock. Only keyboard keys and mouse buttons: gamepad raw reads, touch and virtual controls are not locked. Side effect: a movement axis held through a door reads 0 until its key is pressed again. |
| `false` | Nothing is locked: a button held across the change reads pressed in the next scene. In a context that a scene opened, a button let go while the scene was covered or asleep is at rest when the scene comes back, with no `isJustReleased`, unless it is down again. A context that the game opens by hand still asks for the release (see [Input Contexts](./contexts.md)). |

Example: on the title scene the player presses gamepad button A (`GamepadButtons.South`) to start. With the default, a `Fire` action bound to `GamepadButtons.South` reads not pressed in the level while A stays down; it fires again, with its `isJustTriggered` frame, once A is released and pressed again. The same goes for a pause overlay opened then closed with the button held. Set `lockHeldOnSceneChange: false` to keep the held button firing through the change.

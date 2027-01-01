# Interactions & Processors

Interactions and processors modify how a binding behaves — interactions control **when** an action triggers, processors transform the **value** before it reaches your system.

Both are passed as arrays in the `bind()` options:

```typescript
bind(Action, Source, {
  interactions: [...],
  processors: [...],
})
```

`bind()` gives an empty array for the one that you leave out. A binding that you write by hand, with no `bind()`, needs both: `[]` for none. Take its action from `defineAction()`: an action with no `name` is refused, because `exportBindings()` saves the name.

An entry that is no interaction or no processor is refused when `gwen.config.ts` loads, or when the game starts, such as `Press` in place of `Press()`, or `DeadZone(0.15)` in `interactions`. The error gives its place: `contexts.gameplay.bindings.0.interactions.0`.

---

## Interactions

Interactions gate `isJustTriggered` / `isPressed` / `isJustReleased` semantics on a binding.  
By default (no interaction), a button fires `isJustTriggered` on every press, even a press that starts and ends between two frames. In that frame `isJustReleased` is `true` too, and `isPressed` is `false`. Two whole presses before the same frame fire it once: ten presses during a picture frozen for 500 ms give one. A key of a composite follows the same rule. When its opposite key is held, a short press reads as a longer one does: the action ends and starts again, in one frame.

On this page, a frame is one step of the simulation: one run of `onUpdate`. By default a game runs 60 steps a second, whatever the rate of the screen, so one picture of the screen runs 0, 1 or several frames. With `physicsHz: 0`, a frame is a picture.

Multiple interactions can be combined in the array — they are evaluated in order.

### Press *(default)*

Fires `isJustTriggered` on the first frame the button is down. `isPressed` while held.

```typescript
import { Press } from '@gwenjs/input'

bind(Fire, Keys.Space, { interactions: [Press()] })
```

This is the implicit default and rarely needs to be spelled out.

---

### Release

Fires `isJustTriggered` on the frame the button is **released** (not on press).

```typescript
import { Release } from '@gwenjs/input'

bind(Confirm, Keys.Enter, { interactions: [Release()] })
```

---

### Tap

Fires `isJustTriggered` if the button is released within `maxDuration` seconds.  
Long presses are ignored.

```typescript
import { Tap } from '@gwenjs/input'

bind(Dash, GamepadButton.South, { interactions: [Tap({ maxDuration: 0.2 })] })
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `maxDuration` | `number` | `0.3` | Max hold duration (seconds) for a tap to register. |

---

### Hold

Fires `isJustTriggered` once the button has been held for `holdTime` seconds.  
`isPressed` remains true until the button is released.

```typescript
import { Hold } from '@gwenjs/input'

bind(Sprint, Keys.ShiftLeft, { interactions: [Hold({ holdTime: 0.3 })] })
bind(OpenMenu, GamepadButton.Options, { interactions: [Hold({ holdTime: 0.5 })] })
```

| Option | Type | Description |
|--------|------|-------------|
| `holdTime` | `number` | Required hold duration in seconds. |

---

### DoubleTap

Fires `isJustTriggered` when two taps occur within `maxGap` seconds of each other.

```typescript
import { DoubleTap } from '@gwenjs/input'

bind(RollDodge, Keys.ArrowLeft, { interactions: [DoubleTap({ maxGap: 0.25 })] })
bind(RollDodge, Keys.ArrowRight, { interactions: [DoubleTap()] }) // default 0.3s
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `maxGap` | `number` | `0.3` | Max time between the two taps (seconds). |

---

### Toggle

Toggles `isPressed` on each press. First press → on, second press → off.

- `isJustTriggered` fires when toggling **on**.
- `isJustReleased` fires when toggling **off**.

```typescript
import { Toggle } from '@gwenjs/input'

bind(Crouch, Keys.ControlLeft, { interactions: [Toggle()] })
bind(Aim, GamepadButton.LeftTrigger, { interactions: [Toggle()] })
```

---

### Repeat

Fires `isJustTriggered` repeatedly while the button is held, like keyboard auto-repeat.

- First trigger fires immediately on press.
- The first repeat fires `delay` seconds after the press, the next ones every `interval` seconds.
- When a frame longer than `interval` fires, a full `interval` passes before the next one: the late repeats do not come in a burst.

```typescript
import { Repeat } from '@gwenjs/input'

bind(SelectNext, Keys.ArrowDown, {
  interactions: [Repeat({ interval: 0.1, delay: 0.4 })]
})
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `interval` | `number` | *(required)* | Time between repeated triggers (seconds). |
| `delay` | `number` | same as `interval` | Time from the press to the first repeat (seconds). `0` is the same as no `delay`. |

---

### AllOf — Key Chords {#allof}

Fires only when **all specified keys** are simultaneously held.  
Designed for keyboard shortcuts like <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>.

```typescript
import { AllOf } from '@gwenjs/input'

bind(Undo, Keys.Z, {
  interactions: [AllOf(Keys.ControlLeft, Keys.ShiftLeft)]
})
bind(SelectAll, Keys.A, {
  interactions: [AllOf(Keys.ControlLeft)]
})
```

The bound key (`Keys.Z`) is the main trigger; the keys passed to `AllOf` are the required modifiers. A mouse button works too: `[AllOf(MouseButton.Right)]`.

The main trigger waits, the modifiers do not. A key, a button or a stick that is held already starts nothing until it is released once, even if the modifiers are pressed later. This applies:

- when its context opens;
- when `rebind()`, a reset or an import of the bindings gives this source to the action;
- when [`assignDevice()`](./multiplayer.md#gamepads) gives a gamepad to another player, for a binding that reads this gamepad;
- [at a scene change](./actions.md#buttons-held-across-a-scene-change), unless `lockHeldOnSceneChange` is `false`.

A modifier that is held at that moment counts at once. One exception: at a scene change with `lockHeldOnSceneChange: 'all'`, every held key and mouse button waits, the modifiers too.

So for a sprint, bind the key that the player presses last. With `bind(Sprint, Keys.W, { interactions: [AllOf(Keys.ShiftLeft)] })`, a player who holds W through a door has to release W before Shift works again. With `bind(Sprint, Keys.ShiftLeft, { interactions: [AllOf(Keys.W)] })`, they only press Shift (with `'all'`, W waits too).

A source that never reads 0, such as a gyroscope axis in a hand, is never released: give it a [`DeadZone`](#deadzone). For the gyroscope its threshold is in degrees: `DeadZone(10)`.

Alone, `AllOf` starts a `button` action as `Press()` does. Add another interaction, such as `Repeat()`, to change this.

---

### ChordedWith — Cross-Action Chord

Fires only when another **action** satisfies a condition.  
Useful for gameplay combos without polluting system logic.

```typescript
import { ChordedWith } from '@gwenjs/input'

// Drift only fires while Jump is held
bind(Drift, GamepadStick.LeftX, {
  interactions: [ChordedWith(Jump, 'isPressed')]
})

// Parry fires only on the first frame Sprint triggers
bind(Parry, Keys.P, {
  interactions: [ChordedWith(Sprint, 'isJustTriggered')]
})
```

| Argument | Type | Description |
|----------|------|-------------|
| `actionRef` | `ActionRef` | The action that must satisfy `condition`. |
| `condition` | `'isPressed' \| 'isJustTriggered'` | The required state of that action. |

Alone, `ChordedWith` starts a `button` action as `Press()` does, like `AllOf`. An `axis1d` or `axis2d` action reads no interaction.

The named action can have a `ChordedWith` too, and the order of the bindings does not matter, unless two actions wait for each other. Two actions that name each other do not work both ways: one of them never starts with the other.

---

## Processors

Processors transform the **value** of a binding before it is read by systems.  
They apply to axis sources (`axis1d`, `axis2d`) and some also to buttons.

Processors are applied in order — chain them to combine effects:

```typescript
bind(Move, GamepadStick.Left, {
  processors: [DeadZone(0.15), Normalize(), Scale(1.5)]
})
```

---

### DeadZone

Zeroes out values below a threshold. Prevents stick drift.

- `axis1d`: if `|value| < threshold` → `0`
- `axis2d`: circular deadzone on the magnitude

```typescript
import { DeadZone } from '@gwenjs/input'

bind(Move, GamepadStick.Left, { processors: [DeadZone(0.15)] })
```

| Argument | Type | Description |
|----------|------|-------------|
| `threshold` | `number` | Deadzone threshold (0–1). |

---

### Scale

Multiplies the value by a factor.

```typescript
import { Scale } from '@gwenjs/input'

bind(Move, GamepadStick.Left, { processors: [Scale(2)] })    // 2x sensitive
bind(Look, MouseDelta(), { processors: [Scale(0.5)] })        // half speed
```

---

### Invert / InvertX / InvertY

Flips axis direction.

```typescript
import { Invert, InvertX, InvertY } from '@gwenjs/input'

bind(Look, MouseDelta(), { processors: [InvertY()] })          // inverted flight
bind(Move, GamepadStick.Left, { processors: [InvertX()] })     // invert X only
bind(Throttle, GamepadAxis.LeftTrigger, { processors: [Invert()] }) // axis1d
```

| Function | Applies to | Effect |
|----------|-----------|--------|
| `Invert()` | `axis1d`, `axis2d` | Multiply all axes by `-1` |
| `InvertX()` | `axis2d` only | Multiply X by `-1` |
| `InvertY()` | `axis2d` only | Multiply Y by `-1` |

---

### Clamp

Clamps value to `[min, max]`. For `axis2d`, each axis is clamped independently.

```typescript
import { Clamp } from '@gwenjs/input'

bind(Move, GamepadStick.Left, { processors: [Clamp(-0.8, 0.8)] })
```

---

### Normalize

Normalizes a 2D vector to unit magnitude (length ≤ 1). No effect on `axis1d` or buttons.

```typescript
import { Normalize } from '@gwenjs/input'

bind(Move, GamepadStick.Left, { processors: [Normalize()] })
```

Use after `DeadZone` to re-expand the usable range:

```typescript
processors: [DeadZone(0.15), Normalize()]
```

---

### Smooth

Smooths value changes using a lerp per frame.  
`factor = 1` means instant (no smoothing). Default: `0.1`.

```typescript
import { Smooth } from '@gwenjs/input'

bind(Move, GamepadStick.Left, { processors: [Smooth(0.08)] })
bind(Look, MouseDelta(), { processors: [Smooth(0.15)] })
```

::: info Per-binding state
Each binding maintains its own smooth state — multiple bindings on the same source each get their own smoothed value.
:::

`Smooth` starts from 0 when its context opens, and when a scene that was covered or asleep comes back. A key that the player let go in between leaves nothing: the hero does not walk alone. An axis of a context that stays open keeps its smoothing, unless a context above takes all its keys.

On a button action, a stick that is held when its context opens is no press, even while its smoothed value is still small: the action waits until the stick is released once. With `lockHeldOnSceneChange: false`, a button that is still held when a scene opens its context, or comes back, [goes on](./contexts.md#a-key-held-while-a-context-opens-or-closes).

---

### SwizzleXY

Swaps X and Y components of a 2D axis. No effect on `axis1d` or buttons.

```typescript
import { SwizzleXY } from '@gwenjs/input'

bind(Look, GamepadStick.Right, { processors: [SwizzleXY()] })
```

---

## Combining Interactions & Processors

Interactions and processors can be used together on the same binding:

```typescript
// Sprint: hold for 0.3s, with stick smoothed and deadzoned
bind(Sprint, GamepadStick.Left, {
  interactions: [Hold({ holdTime: 0.3 })],
  processors: [DeadZone(0.1), Smooth(0.12)],
})

// Undo: Ctrl+Shift+Z, with auto-repeat
bind(Undo, Keys.Z, {
  interactions: [AllOf(Keys.ControlLeft, Keys.ShiftLeft), Repeat({ interval: 0.15, delay: 0.5 })],
})
```

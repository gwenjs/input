# Multiplayer

`@gwenjs/input` supports up to 4 local players. Each player gets an independent `PlayerInput` instance with its own context stack, binding overrides, and device assignment.

## Configuration

Set the player count in the plugin config:

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { GameplayContext } from './src/contexts'

export default defineConfig({
  modules: [
    input({
      players: 2, // 1–4 players
      contexts: { gameplay: GameplayContext },
      defaultActiveContexts: ['gameplay'],
    }),
  ],
})
```

## Accessing PlayerInput

### usePlayer(index)

```ts
import { usePlayer } from '@gwenjs/input'

const p1 = usePlayer(0)   // player 1
const p2 = usePlayer(1)   // player 2
```

### Via InputService

```ts
import { useInput } from '@gwenjs/input'

const input = useInput()
const p1 = input.player(0)
const p2 = input.player(1)

// Shorthand for player 0, read inside onUpdate
onUpdate(() => {
  const jump = input.action(Jump)  // same as input.player(0).action(Jump)
})
```

### Via engine injection

```ts
const p1 = engine.inject('player:0')
const p2 = engine.inject('player:1')
```

## Per-player actions

Pass the player index as the second argument to `useAction()`:

```ts
import { useAction } from '@gwenjs/input'

onUpdate(() => {
  const p1Jump = useAction(Jump, 0)   // player 0
  const p2Jump = useAction(Jump, 1)   // player 1
})
```

## Per-player contexts

Each player maintains its own context stack:

```ts
const p1 = usePlayer(0)
const p2 = usePlayer(1)

// Player 1 is in the pause menu, player 2 keeps playing
p1.activateContext('menu')
// p2's contexts are unaffected
```

## Gamepads

A gamepad moves one player:

1. the player that is assigned to its slot with the type `"gamepad"`;
2. else player 0, when it has this slot.

| At the start | Type | Slot |
|---|---|---|
| Player 0 | `"keyboard+mouse"` | 0 |
| Player 1 | `"gamepad"` | 0 |
| Player 2 | `"gamepad"` | 1 |
| Player 3 | `"gamepad"` | 2 |

So with one player, the first gamepad belongs to player 0. With two players, it belongs to player 1, plugged in or not, and player 0 plays with the keyboard. To give it to player 0, write `usePlayer(1).assignDevice('keyboard+mouse')`.

For two people with a gamepad each, `assignDevice()` gives the slots:

```ts
usePlayer(0).assignDevice('gamepad', 0)
usePlayer(1).assignDevice('gamepad', 1)
```

When two players have the type `"gamepad"` and the same slot, the last one assigned reads the gamepad, and the other one reads none. A dev build warns about it. When the last one leaves the slot, the gamepad belongs to the other one again.

A gamepad can change hands while a button is held. For the new player, it counts as a press only after it was released once. The other buttons of a composite count at once. A button in an [`AllOf`](./interactions.md#allof) counts at once: there, the source of the binding waits. The actions of the old player end, with no `isJustReleased`, as when a context closes. A `Toggle` is off again. An unplugged gamepad still belongs to its player, and reads as if nothing is pressed: there, a held button gives `isJustReleased`.

## Two players on one keyboard

The keyboard and the mouse are shared: every player reads them, whatever its type. Write a context for each player, with its own keys. No context is active at the start, and the scene opens one for each player:

```ts
// src/keyboard.ts
import { bind, Composite2D, defineAction, defineInputContext, Keys } from '@gwenjs/input'

export const Move = defineAction('Move', { type: 'axis2d' })

const wasd = Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })
const arrows = Composite2D({ up: Keys.ArrowUp, down: Keys.ArrowDown, left: Keys.ArrowLeft, right: Keys.ArrowRight })

export const LeftKeys = defineInputContext('left-keys', { priority: 0, bindings: [bind(Move, wasd)] })
export const RightKeys = defineInputContext('right-keys', { priority: 0, bindings: [bind(Move, arrows)] })
```

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { LeftKeys, RightKeys } from './src/keyboard'

const contexts = { 'left-keys': LeftKeys, 'right-keys': RightKeys }

export default defineConfig({
  modules: [input({ players: 2, contexts, defaultActiveContexts: [] })],
})
```

```ts
// src/scenes/duel.ts
import { defineScene } from '@gwenjs/core/scene'
import { usePlayer } from '@gwenjs/input'

export const Duel = defineScene('Duel', () => {
  usePlayer(0).activateContext('left-keys')
  usePlayer(1).activateContext('right-keys')
})
```

## forPlayers

Use `forPlayers` to register a system once per player without duplicating logic:

```ts
// src/scenes/level.ts
import { defineScene, useSystem } from '@gwenjs/core/scene'
import { forPlayers } from '@gwenjs/input'
import { CameraSystem, MovementSystem } from '../systems'

export const Level = defineScene('Level', () => {
  for (const system of forPlayers(2, MovementSystem)) useSystem(system)
  for (const system of forPlayers(2, CameraSystem)) useSystem(system)
})
```

`forPlayers(count, factory)` calls `factory(0)`, `factory(1)`, …, `factory(count - 1)` and returns the results as an array.

## Per-player rebinding

Each player can have independent binding overrides. This enables custom control schemes per player or per accessibility profile:

```ts
const p2 = usePlayer(1)

// Remap Jump for player 2 to a different key
p2.rebind(Jump, 0, Keys.Z)

// Apply a named accessibility profile
p2.activateAccessibilityProfile('one-handed-left')
```

### The names in a controls menu

`getRemappableActions()` gives each binding with a `displayName` to show to the player:

```ts
for (const { name, bindings } of p2.getRemappableActions())
  for (const { displayName } of bindings) addRow(name, displayName) // "Jump", "Left Shift"
```

| Source | Name |
|--------|------|
| `Keys.W`, `Keys.Digit1`, `Keys.Semicolon` | `W`, `1`, `;` |
| `Keys.Space`, `Keys.ArrowUp`, `Keys.ShiftLeft`, `Keys.PageUp` | `Space`, `Up Arrow`, `Left Shift`, `Page Up` |
| `Keys.Numpad0`, `Keys.NumpadAdd` | `Numpad 0`, `Numpad +` |
| `MouseButton.Left`, `MouseWheel()` | `Left Button (Mouse)`, `Mouse Wheel` |
| `GamepadButtons.South`, `GamepadButtons.DPadUp` | `South (Gamepad)`, `DPad Up (Gamepad)` |
| `GamepadStick.Left`, `GamepadStick.LeftX` | `Left Stick (Gamepad)`, `Left Stick X (Gamepad)` |
| `GyroAxis.RotationRate`, `MotionGesture.Shake()` | `Gyro Rotation Rate`, `Shake` |
| `Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D })` | `W / S / A / D` |

The names are in English. The keys of this table are named as on a US keyboard. A code is a place on the keyboard, and what is on this place depends on the keyboard of the player. With the French AZERTY layout:

| Browser | `Keys.W` | `Keys.Semicolon` | `Keys.M` | `Keys.Digit1` |
|---------|------|------|------|------|
| Chrome, Edge, Opera | `Z` | `M` | `,` | `1` |
| Firefox, Safari | `W` | `;` | `M` | `1` |

- Chrome, Edge and Opera give the character that the key writes with no Shift: a letter, shown as a capital, or a sign. `ß` stays as it is, because JavaScript makes `SS` of it.
- A digit stays a digit. On this keyboard the key 1 writes `&` with no Shift, but a player says "the key 1".
- The layout is the one of the system, not what is printed on the keys. For a layout that writes no Latin letter, such as Russian, the browser gives the letters of another layout of the system that writes them, if there is one.
- The browser needs an HTTPS page or `localhost`. For a game in an iframe of another site, that site must write `<iframe allow="keyboard-map">`. Without it, the names are the ones of a US keyboard.
- The browser answers just after the plugin starts. A menu that is open before the answer shows the names of a US keyboard. Call `getRemappableActions()` each time the menu opens: do not keep the names.
- The layout is read once. A player who changes it during the game sees the new names after a reload.
- A key that is not in `Keys` shows its code when the browser says nothing of it.

## Persisting bindings

Use `exportBindings` and `importBindings` to save and restore per-player settings:

```ts
// Save player 0's bindings to localStorage
const snapshot = p1.exportBindings()
localStorage.setItem('bindings-p0', JSON.stringify(snapshot))

// Restore on next boot. With the module, call `importBindings()` in the game: see below.
// Without it, `InputPlugin` takes the saved keys
await engine.use(InputPlugin({
  initialBindings: [JSON.parse(localStorage.getItem('bindings-p0') ?? 'null')],
}))
```

The player can hold a key while the game loads or resets the bindings. It is not a press of the action that gets it: see [`resetBindings()`](/api/player-input#resetbindings).

### Telling the player what was left out

A saved file can be old or damaged. `importBindings()` applies what it can and returns the rest, for a settings screen. `initialBindings` only warns in the console: call `importBindings()` when the game wants the list.

```ts
import type { BindingImportIssue, PlayerInput } from '@gwenjs/input'

function restoreKeys(player: PlayerInput, tell: (text: string) => void): void {
  const saved = localStorage.getItem('bindings-p0')
  if (saved === null) return // first start: nothing to restore, and nothing to tell

  let file
  try {
    file = JSON.parse(saved)
  } catch {
    // a text that is no JSON: `file` stays undefined, and the reason is 'not-a-snapshot'
  }
  for (const issue of player.importBindings(file)) tell(describe(issue))
}

function describe(issue: BindingImportIssue): string {
  switch (issue.reason) {
    // The file is refused as a whole: no key changes.
    case 'unsupported-version':
      return 'Your keys come from another version of the game. They are not restored.'
    case 'not-a-snapshot':
      return 'Your saved keys cannot be read. They are not restored.'
    // Some keys only: the others are restored.
    case 'unknown-action':
      return `The game has no action ${issue.actionId} any more.`
    case 'unknown-binding':
      return `A saved key of ${issue.actionId} is for a part of the game that is gone.`
    case 'incomplete-entry':
      return `A saved key of ${issue.actionId ?? 'an action'} is damaged. It is back to its default.`
    case 'unreadable-source':
    case 'wrong-axes':
      return `One key of ${issue.actionId} is back to its default.`
  }
}
```

The `switch` has no `default`: TypeScript shows the place to change if a reason is added.

See [`PlayerInput`](/api/player-input) for the full rebinding API.

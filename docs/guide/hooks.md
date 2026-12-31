# Hooks

The package tells the game what happens through hooks. Listen with `useHook()` in a scene, a system or an actor: the listener ends with it.

| Hook | Arguments | When |
|---|---|---|
| `input:deviceChanged` | `type`, `event`, `slot`, `player` | A gamepad connects or disconnects. |
| `input:contextActivated` | `name`, `priority`, `player` | `activateContext()` is called, also for a context that is open. Not for the ones open from the start. |
| `input:contextDeactivated` | `name`, `player` | `deactivateContext()` is called, also for a context that is closed, or the scene that opened it ends. |
| `input:bindingChanged` | `player`, `action`, `index` | `rebind()` returns `true`, or `resetBinding()` is called for an action that has a rebound binding. For `resetBindings()`, `importBindings()` and `activateAccessibilityProfile()`: once for each binding that is not the same as before. Not for `initialBindings`. |
| `input:recordingState` | `state` | A recording starts (`'started'`) or stops (`'stopped'`). A playback gets `play()` (`'playing'`), `pause()` (`'paused'`) or `stop()` (`'stopped'`), or reaches its end (`'stopped'`), or a `load()` replaces it (`'stopped'`). When no playback runs or is paused, `stop()` and `load()` tell nothing. To play again at the end, use `playback.onComplete()`. The `recording` option starts its playback before the first scene: no scene hears its `'playing'`. |

## input:deviceChanged

| Argument | Value |
|---|---|
| `type` | `'gamepad'`: no other device is told today. |
| `event` | `'connected'` or `'disconnected'`. |
| `slot` | The slot of the gamepad, from 0. |
| `player` | The player that [has this gamepad](/guide/multiplayer#gamepads), or `undefined` when no player has it. |

A browser tells the page about gamepads only after a button of one of them was pressed once. A build of a game that uses no gamepad has no code for it: this hook then says nothing.

## Pausing when a gamepad is unplugged

An unplugged gamepad still belongs to its player, and nothing takes its place: the game has to pause. The level keeps the slots that lost the gamepad of a player, and opens a modal scene until each one has a gamepad again:

```ts
// src/scenes/level.ts
import { useHook } from '@gwenjs/core'
import { defineScene, useScenes } from '@gwenjs/core/scene'

export const Level = defineScene('Level', () => {
  const scenes = useScenes()
  const missing = new Set<number>()
  useHook('input:deviceChanged', (_type, event, slot, player) => {
    if (event === 'connected') missing.delete(slot)
    else if (player !== undefined) missing.add(slot)
    if (missing.size > 0) scenes.push('Pause')
    else scenes.close('Pause')
  })
})
```

```ts
// src/scenes/pause.ts
import { defineScene } from '@gwenjs/core/scene'

export const Pause = defineScene('Pause', () => {
  // Show "connect the gamepad again" here.
}, { overlay: 'modal' })
```

The level hears the hook while the pause covers it. A `keepAlive` scene that sleeps does not hear it: call `missing.clear()` in its `onEnter()`.

The pause waits for the gamepad, also when its player goes on with the keyboard after `assignDevice('keyboard+mouse')`. The game then has to take the slot out of `missing`, and to close the pause when no slot is left in it.

With one player, the first gamepad belongs to player 0, even when they play with the keyboard: to unplug it pauses the game too.

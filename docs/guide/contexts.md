# Input Contexts

Input contexts let you switch the active set of bindings at runtime without modifying systems. A gameplay context, a pause-menu context, and a cutscene context can all be registered at once — only the active ones are evaluated each frame.

## defineInputContext

```ts
function defineInputContext(name: string, config: InputContextConfig): InputContextDef
```

Defines a named, prioritized set of action bindings.

```ts
import { defineInputContext, bind } from '@gwenjs/input'
import { Jump, Move, Confirm, Back } from './actions'
import { Keys, GamepadButtons } from '@gwenjs/input/constants'

export const GameplayContext = defineInputContext('gameplay', {
  priority: 0,
  bindings: [
    bind(Jump, Keys.Space),
    bind(Jump, GamepadButtons.South),
  ],
})

export const MenuContext = defineInputContext('menu', {
  priority: 10,  // takes its keys from gameplay
  bindings: [
    bind(Confirm, Keys.Enter),
    bind(Back, Keys.Escape),
  ],
})
```

### InputContextConfig

| Field | Type | Description |
|-------|------|-------------|
| `priority` | `number` | An active context takes its inputs from those of a lower priority. Typical: gameplay = 0, in-vehicle = 1, menu = 10, cutscene = 20. |
| `bindings` | `BindingEntry[]` | All bindings for this context, created with `bind()`. |

## Activating and deactivating contexts

Use `activateContext` and `deactivateContext` on a `PlayerInput` instance:

```ts
import { usePlayer } from '@gwenjs/input'

const player = usePlayer(0)

// When entering the pause menu
player.activateContext('menu')

// When leaving the pause menu
player.deactivateContext('menu')
```

### A key held while a context opens or closes

The key that opens or closes a menu acts once. The player can hold it: it does nothing in the next context.

- When a context opens, a key or a button that is already down is not a press of its button actions. They read rest, with no edge, until it is released once. So Enter that closes the menu does not make the hero jump. A `ChordedWith` on such an action waits for the new press too; `AllOf` reads the key itself. A key, a button or a stick waits also when its `AllOf` is not met yet: see [AllOf](./interactions.md#allof).
- When a context closes, its actions end. A key released later gives no `isJustReleased` when the context opens again. What a `Toggle` turned on stays on.
- An axis action reads its value at once: a player who still holds D when the menu closes walks again. With [`Smooth`](./interactions.md#smooth), it starts again from 0.

A context that a scene opens as it starts follows `lockHeldOnSceneChange`: with `false`, a held key is a press for it, unless it already waits for its release. A key that was down when the context closed, and is down when it opens, goes on: `isPressed`, with no new `isJustTriggered`. See [Buttons held across a scene change](./actions.md#buttons-held-across-a-scene-change). A context opened by hand always asks for the release. Each key of a composite counts, or waits alone until it is released once: a button action reads the composite of the keys that count.

## Context priority

Several contexts can be active at the same time. An active context **takes** each input that it binds from the active contexts of a lower `priority`: they read it at rest, not pressed or 0. All the other inputs still reach them.

```
Key:                 Enter    Escape    W A S D    Space
                     ─────────────────────────────────────
dialog (20)          takes
menu (10)            rest     takes
gameplay (0)         rest     rest      reads      reads
```

- An input is a key, a button, one axis of a stick or a gesture. If the menu binds W, `Move` keeps A, S, D and the arrows. If it binds `GamepadStick.LeftX`, the game still reads Y.
- Two contexts of the same priority both answer, and so do two actions of one context.
- One action with a key in two contexts answers to both keys.
- `AllOf` and `ChordedWith` are conditions: Ctrl+S in the menu takes S while Ctrl is held, and never takes Ctrl. If the player lets Ctrl go first, S counts again in the game once it is released. If the menu takes Ctrl, Ctrl+S of the game does not start. With `ChordedWith`, a `Tap` or a `Release` of the game can start on its own when a menu closes and had the held key of the named action, if that action also has a key in another open context, or a `ChordedWith` that leads to an action of the menu. Write `AllOf` in its place: one binding for each key of the named action, or one `AllOf` with all the keys of a chain. Or give the named action all its keys in one context, and no `ChordedWith`.
- The keys chosen with `rebind()` count, not those that they replace.
- The action that loses a held key ends as if the player let it go, but a `Tap` or a `Release` does not start, and a `DoubleTap` does not count this press. When the menu closes, the key counts again once it is released, and an action that another key holds goes on. When a scene closes the menu with `lockHeldOnSceneChange: false`, the key counts at once. What a `Toggle` turned on stays on.
- When the player holds two opposite keys of a composite, such as A and D, and a menu takes A, D is no press of a button action until it is released once, unless a scene opens the menu with `lockHeldOnSceneChange: false`. With `ChordedWith` on an action of that menu, D waits even then: write `AllOf` with the key of that action. The other keys act. An axis action reads D at once.
- A context that is covered by a modal or asleep takes nothing. Raw reads (`usePointer()`, `useKeyboard()`) always see every input of the game.

A menu that must stop the whole game also turns the gameplay context off, with `deactivateContext()`, or opens as a modal scene.

## Registering contexts

Contexts are declared once, by name, in `input({ contexts })` of `gwen.config.ts`. The key is the name of the context: another key, or two contexts with one name, is an error that names them. A context is JSON data: its actions are known by name.

### In gwen.config.ts

```ts
// gwen.config.ts
import { defineConfig } from '@gwenjs/app'
import input from '@gwenjs/input/module'
import { CutsceneContext, GameplayContext, MenuContext } from './src/contexts'

export default defineConfig({
  modules: [
    input({
      contexts: {
        gameplay: GameplayContext,
        menu: MenuContext,
        cutscene: CutsceneContext,
      },
      defaultActiveContexts: ['gameplay'],
    }),
  ],
})
```

`defaultActiveContexts` lists which contexts are active from frame 1. If omitted, every declared context is active. A name that is not in `contexts` is a TypeScript error, and the config load fails on `defaultActiveContexts.<i>`.

Write it as soon as you have more than one context. Without it, a menu of a higher priority would take its keys from the game with no menu on the screen, so it is an error. The error names the key, the action and the two contexts, and gives the line to write:

```
contexts.menu takes Enter from the action "Jump" of contexts.gameplay
write defaultActiveContexts: ["gameplay"]
```

To keep both active from the start, write both names. The config load finds this mistake, and `InputPlugin()` in development. A production build does not look for it. While `contexts` has another mistake, this one waits: you see it once the other is fixed.

The config load checks the types of the other options too: the numbers of `gyro` and `devOverlay`, the corner of `devOverlay`, and the virtual controls of `touch`. The error gives the place and what it takes: `"modules.0.gyro.smoothing" expected a number, received string`. All the mistakes are in one error. `InputPlugin()` in code gives the same error in development, for `"gyro.smoothing"`. A production build checks the players, the clock, the contexts and the bindings only.

### Contexts of a package

A package exports its contexts under its own names. Spread them beside yours: both are registered.

```ts
import { controls } from 'my-kit' // { platformer: PlatformerContext }

input({
  contexts: { menu: MenuContext, ...controls },
  defaultActiveContexts: ['platformer'],
})
```

Write your contexts before the spread. If the package also has a `menu`, TypeScript then reports yours as overwritten. After the spread, yours replaces it with no error, and so does a second package: when two spreads share a key, the last one wins. So a package gives its contexts names of its own, such as `platformer`, never `menu`.

A package also puts its name in front of the names of its actions, such as `platformer:jump`. Two actions of the same name and type are one action, and it answers to the keys of the active contexts. With two types, it is an error that names the action, the types and the contexts.

A package that calls `input()` for the game types its options with `InputModuleConfig`, from `@gwenjs/input/module`.

No context is added at runtime: declare them all, then activate them per player with `player.activateContext(name)`.

## defineInputSchema for multi-context schemas

When you want to define actions alongside their context, use `defineInputSchema`. This is the recommended pattern for most games:

```ts
import { defineInputSchema, Composite2D } from '@gwenjs/input'
import { Keys, GamepadButtons, GamepadStick } from '@gwenjs/input/constants'

// One schema per game state
export const { actions: GameActions, context: GameplayContext } =
  defineInputSchema('gameplay', {
    priority: 0,
    actions: {
      Jump: { type: 'button', bindings: [Keys.Space, GamepadButtons.South] },
      Move: { type: 'axis2d', bindings: [
        Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
        GamepadStick.Left,
      ]},
    },
  })

export const { actions: MenuActions, context: MenuContext } =
  defineInputSchema('menu', {
    priority: 10,
    actions: {
      Confirm: { type: 'button', bindings: [Keys.Enter, GamepadButtons.South] },
      Back:    { type: 'button', bindings: [Keys.Escape, GamepadButtons.East] },
    },
  })
```

Register both contexts with the plugin and activate them as needed.

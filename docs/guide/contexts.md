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
  priority: 10,  // higher priority — overrides gameplay
  bindings: [
    bind(Confirm, Keys.Enter),
    bind(Back, Keys.Escape),
  ],
})
```

### InputContextConfig

| Field | Type | Description |
|-------|------|-------------|
| `priority` | `number` | Higher values take precedence. Typical: gameplay = 0, in-vehicle = 1, menu = 10, cutscene = 20. |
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

- When a context opens, a key or a button that is already down is not a press of its button actions. They read rest, with no edge, until it is released once. So Enter that closes the menu does not make the hero jump. A `ChordedWith` on such an action waits for the new press too; `AllOf` reads the key itself.
- When a context closes, its actions end. A key released later gives no `isJustReleased` when the context opens again. What a `Toggle` turned on stays on.
- An axis action reads its value at once: a player who still holds D when the menu closes walks again.

A context that a scene opens as it starts follows `lockHeldOnSceneChange`: with `false`, a held key is a press for it, unless it already waits for its release. A key that was down when the context closed, and is down when it opens, goes on: `isPressed`, with no new `isJustTriggered`. See [Buttons held across a scene change](./actions.md#buttons-held-across-a-scene-change). A context opened by hand always asks for the release.

## Context priority stacking

Multiple contexts can be active simultaneously. When the same action is bound in multiple active contexts, the context with the highest `priority` wins. On ties, the most recently activated context wins.

```
Active contexts:        gameplay (0)   vehicle (1)   menu (10)
                        ──────────────────────────────────────
Evaluated first: ────────────────────────────────▶  menu (10)
If not consumed: ───────────────────────▶  vehicle (1)
Fallback: ──────────────▶  gameplay (0)
```

This means a menu context can override gameplay inputs without you needing to deactivate the gameplay context. When the menu is dismissed, deactivate the menu context and gameplay bindings are automatically restored.

## Registering contexts

Contexts are declared once, by name, in `input({ contexts })` of `gwen.config.ts`. The key is the name of the context: another key, or two contexts with one name, is an error that names them. A context is JSON data: its actions are known by name.

### In gwen.config.ts

```ts
// gwen.config.ts
import input from '@gwenjs/input/module'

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

Write it as soon as you have more than one context. Without it, the gameplay context stays active behind an open menu or dialogue, and the hero still moves.

The config load checks the types of the other options too: the numbers of `gyro` and `devOverlay`, the corner of `devOverlay`, and the virtual controls of `touch`. The error gives the place and what it takes: `"modules.0.gyro.smoothing" expected a number, received string`. All the mistakes are in one error. `InputPlugin()` in code gives the same error in development, for `"gyro.smoothing"`. A production build checks the players, the clock, the contexts and the bindings only.

### Contexts of a package

A package exports its contexts under its own names. Spread them beside yours: both are registered, and the actions of both answer.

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

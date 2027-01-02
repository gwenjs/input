# PlayerInput

Per-player input state manager. Manages a context stack, device assignment, per-frame action evaluation, runtime rebinding, and binding snapshot import/export.

Obtained via `usePlayer(index)` or `useInput().player(index)`.

```ts
class PlayerInput {
  readonly index: number   // zero-based player slot
}
```

## Context management

### activateContext

```ts
activateContext(name: string): void
```

Activates a registered input context by name. A key or a button that is already down is not a press of its button actions before it is released once.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Context name as defined in `defineInputContext()`. |

**Throws** `Error` if the context was never registered.

```ts
player.activateContext('gameplay')
player.activateContext('ui-pause-menu')
```

### deactivateContext

```ts
deactivateContext(name: string): void
```

Deactivates an input context by name. No-op if not currently active. Its actions end, with no later edge.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Context name to deactivate. |

### getActiveContexts

```ts
getActiveContexts(): string[]
```

Returns the names of all currently active contexts for this player, sorted by descending priority.

## Device assignment

### assignDevice

```ts
assignDevice(type: DeviceType, slot?: number): void
```

Says which gamepad moves the player. See [Gamepads](/guide/multiplayer#gamepads).

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `type` | `'keyboard+mouse' \| 'gamepad' \| 'touch'` | — | `'gamepad'` takes the gamepad of `slot`. |
| `slot` | `number` | `0` | Gamepad slot (0–3). |

With another type, player 0 still reads the gamepad of `slot` when no player of type `'gamepad'` has it.

`player.assignedDevice` gives back the `type` and the `slot`.

## Reading actions

### action

```ts
action<T extends ActionType>(ref: ActionRef<T>): ActionState<T>
```

Returns the current per-frame state of an action for this player.

| Parameter | Type | Description |
|-----------|------|-------------|
| `ref` | `ActionRef<T>` | The action reference from `defineAction()` or `defineInputSchema()`. |

```ts
onUpdate(() => {
  const jump = player.action(Jump)   // ButtonActionState
  const move = player.action(Move)   // Axis2DActionState

  jump.isPressed         // true while held
  jump.isJustTriggered   // first frame activated
  jump.isJustReleased    // first frame released
  jump.holdTime          // seconds held

  move.value             // { x, y } processed
  move.rawValue          // { x, y } before processors
  move.magnitude         // Euclidean length
})
```

## Runtime rebinding

### rebind

```ts
rebind(action: ActionRef<ActionType>, bindingIndex: number, newSource: BindingSource): boolean
```

Replaces a specific binding for this player. Does not affect other players.

| Parameter | Type | Description |
|-----------|------|-------------|
| `action` | `ActionRef<ActionType>` | The action to rebind. |
| `bindingIndex` | `number` | The place of the binding among all those of the action, from 0, in the order of the declared contexts. A context that opens or closes does not move it. `getRemappableActions()` gives it as `index`. |
| `newSource` | `BindingSource` | The new input source. |

```ts
// Remap Jump binding 0 from Space to KeyZ for this player
player.rebind(Jump, 0, Keys.Z)
```

Returns `true` when the binding changed. Returns `false` when it did not, with the reason in a warning: there is no such binding, or the source cannot drive the action. A whole stick on an `axis1d` action is an example: bind `GamepadStick.LeftX`. What is no source, such as `null`, is refused on every action.

`rebind()` and `importBindings()` do not check the code of a key: `'Q'` passes with no message and never answers, the code is `Keys.Q`. For a key, `captureNextInput()` gives its code.

When the key, the button or the stick of `newSource` is held, a button action does not read it until it is released once. The press that chooses a control in a menu is not a press of the action, even when the menu calls `rebind()` some frames later. This applies to keys, mouse buttons, gamepad buttons, virtual buttons and sticks, in a game with or without scenes. Each held key of a composite waits alone, and the other keys act. An axis action waits for a key or a button too, and its composite reads 0 until none of its keys is down. An axis action reads a stick at once. For a button action, a source that never reads 0, such as a gyroscope axis in a hand, needs a `DeadZone` ([why](../guide/interactions.md#allof)). For a key or a button, get the source from `captureNextInput()`: a DOM listener of your own can run before the input plugin knows the key.

### resetBinding

```ts
resetBinding(action: ActionRef<ActionType>, bindingIndex: number): void
```

Restores the default source of one binding. The number is the one of `rebind()`. A key that is held then is not a press of the action that gets it: see [`resetBindings()`](#resetbindings).

### resetBindings

```ts
resetBindings(): void
```

Clears all per-player binding overrides, restoring context defaults.

A button action that gets a key, a button or a stick that is held reads rest, with no edge, until it is released once. A binding that keeps its source goes on, with no second press. An axis reads its value at once. It is the same for `resetBinding()`, `importBindings()` and `activateAccessibilityProfile()`.

### captureNextInput

```ts
captureNextInput(options?: { timeout?: number }): Promise<BindingSource | null>
```

Waits for the next key, mouse button or button of this player's gamepad and returns it as a `BindingSource`: a click gives `MouseButton.Left`, a gamepad button gives its number. Returns `null` on timeout.

| Parameter | Type | Description |
|-----------|------|-------------|
| `options.timeout` | `number` | Milliseconds to wait before resolving `null`. Default: `5000`. |

Use this to implement a "press a key to rebind" UI. Compare with `null`: the first gamepad button is `0`.

```ts
const source = await player.captureNextInput({ timeout: 5000 })
if (source !== null) player.rebind(Jump, 0, source)
```

A click on a button of a menu is for the menu, and `captureNextInput()` does not see it. In a menu, give it a zone with `data-gwen-input="on"` to click on: see [A menu over the game](../guide/devices.md#a-menu-over-the-game).

Some virtual keyboards press a key and give it no name. Such a key cannot be bound: `captureNextInput()` leaves it out and goes on waiting. For "press any key", read `input.keyboard.getJustPressedKeys()` each frame, with `input = useInput()`: it sees a key with no name too, as `""`.

A virtual keyboard opens for a text field, and a key typed in a field is for the field. To read it in these two ways, write `data-gwen-input="on"` on this field.

## Binding import/export

### exportBindings

```ts
exportBindings(): BindingsSnapshot
```

Returns a serializable snapshot of all per-player binding overrides.

```ts
player.rebind(Jump, 0, Keys.J)
player.exportBindings()
// { version: 2, player: 0, overrides: [
//   { actionId: 'Jump', context: 'gameplay', bindingIndex: 0, newBinding: 'KeyJ' }
// ] }
```

Here, `bindingIndex` is the place of the binding among those of the action **in its context**. An update of the game can add a context, or a binding of another action: the keys of the players stay in place. If you rename a context, or add, remove or move a binding of the same action in its context, a saved key can lose its binding, or find another one. Add a new binding after the others.

### importBindings

```ts
importBindings(snapshot: BindingsSnapshot): readonly BindingImportIssue[]
```

Restores bindings from a previously exported snapshot. Returns what it left out, in the order of the file, and `[]` when all applied. What is held then is no press: see [`resetBindings()`](#resetbindings).

| Parameter | Type | Description |
|-----------|------|-------------|
| `snapshot` | `BindingsSnapshot` | Snapshot from `exportBindings()`. |

A source that cannot drive its action is left out, with a warning. That binding keeps its default, and the others are restored: a damaged file of saved keys does not stop the other actions. It is the same for an action, a context or a place that the game does not have any more.

A snapshot of version 1 did not say the context of a binding. It is refused, with a warning: the bindings do not change. It is the same for a version that this game does not know yet, and for what is no snapshot.

Each item has a `reason`, a stable value to test and to translate:

| `reason` | What happened | Fields |
|----------|---------------|--------|
| `"unknown-action"` | The game has no such action. | `actionId`, `context`, `bindingIndex` |
| `"unknown-binding"` | The action has no binding at this place of this context. | `actionId`, `context`, `bindingIndex` |
| `"unreadable-source"` | The control is missing or damaged. | `actionId`, `context`, `bindingIndex` |
| `"wrong-axes"` | The control cannot drive the action, such as a whole stick for one axis. | `actionId`, `context`, `bindingIndex` |
| `"incomplete-entry"` | The action, the context or the place lacks or has another type. | the same three, `undefined` for the one that cannot be read |
| `"unsupported-version"` | Another version of the game saved the file. It is refused as a whole. | none |
| `"not-a-snapshot"` | It is no file of `exportBindings()`. It is refused as a whole. | none |

A file refused as a whole gives one item. A key whose code does not exist, such as `'Q'`, applies and gives no item: see [`rebind()`](#rebind). See [a settings screen that tells the player](/guide/multiplayer#telling-the-player-what-was-left-out).

## Accessibility

### activateAccessibilityProfile

```ts
activateAccessibilityProfile(name: string): void
```

Applies a named accessibility profile (a `BindingsSnapshot` preset registered via `InputPlugin({ accessibilityProfiles: {...} })`). What is held then is no press: see [`resetBindings()`](#resetbindings).

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Profile name as registered in plugin config. |

### getRemappableActions

```ts
getRemappableActions(): RemappableAction[]
```

Returns a list of all remappable actions with their current effective bindings, of every declared context, active or not. Useful for building a rebinding UI: group the bindings by `context`.

Each `RemappableAction` has:
- `name: string` — human-readable action name
- `type: ActionType` — `'button'` | `'axis1d'` | `'axis2d'`
- `bindings: Array<{ index, context, source, displayName, isOverridden }>`: `displayName` is the name to show to the player, see [the names in a controls menu](/guide/multiplayer#the-names-in-a-controls-menu)

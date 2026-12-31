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

Activates a registered input context by name.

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

Deactivates an input context by name. No-op if not currently active.

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Context name to deactivate. |

### getActiveContexts

```ts
getActiveContexts(): string[]
```

Returns the names of all currently active contexts for this player, sorted by descending priority.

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
| `bindingIndex` | `number` | Zero-based index into the binding list for this action. |
| `newSource` | `BindingSource` | The new input source. |

```ts
// Remap Jump binding 0 from Space to KeyZ for this player
player.rebind(Jump, 0, Keys.Z)
```

Returns `true` when the binding changed. Returns `false` when it did not, with the reason in a warning: there is no such binding, or the source cannot drive the action. A whole stick on an `axis1d` action is an example: bind `GamepadStick.LeftX`.

`rebind()` and `importBindings()` do not check the code of a key: `'Q'` passes with no message and never answers, the code is `Keys.Q`. For a key, `captureNextInput()` gives its code.

When the key or the button of `newSource` is down, the action does not read it until it is released once. The press that chooses a control in a menu is not a press of the action, even when the menu calls `rebind()` some frames later. This applies to keys, mouse buttons, gamepad buttons and virtual buttons, in a game with or without scenes. A composite reads 0 until none of its keys is down. Get the source from `captureNextInput()`: a DOM listener of your own can run before the input plugin knows the key.

### resetBindings

```ts
resetBindings(): void
```

Clears all per-player binding overrides, restoring context defaults.

### captureNextInput

```ts
captureNextInput(options?: { timeout?: number }): Promise<BindingSource | null>
```

Waits for the next key, mouse button or gamepad button and returns it as a `BindingSource`: a click gives `MouseButton.Left`, a gamepad button gives its number. Returns `null` on timeout.

| Parameter | Type | Description |
|-----------|------|-------------|
| `options.timeout` | `number` | Milliseconds to wait before resolving `null`. Default: `5000`. |

Use this to implement a "press a key to rebind" UI. Compare with `null`: the first gamepad button is `0`.

```ts
const source = await player.captureNextInput({ timeout: 5000 })
if (source !== null) player.rebind(Jump, 0, source)
```

Some virtual keyboards press a key and give it no name. Such a key cannot be bound: `captureNextInput()` leaves it out and goes on waiting. For "press any key", read `input.keyboard.getJustPressedKeys()` each frame, with `input = useInput()`: it sees a key with no name too, as `""`.

## Binding import/export

### exportBindings

```ts
exportBindings(): BindingsSnapshot
```

Returns a serializable snapshot of all per-player binding overrides.

### importBindings

```ts
importBindings(snapshot: BindingsSnapshot): void
```

Restores bindings from a previously exported snapshot.

| Parameter | Type | Description |
|-----------|------|-------------|
| `snapshot` | `BindingsSnapshot` | Snapshot from `exportBindings()`. |

A source that cannot drive its action is left out, with a warning. That binding keeps its default, and the others are restored.

### getBinding

```ts
getBinding(action: ActionRef<ActionType>, bindingIndex: number): BindingSource
```

Returns the effective source for a given binding (override or default).

| Parameter | Type | Description |
|-----------|------|-------------|
| `action` | `ActionRef<ActionType>` | The action to inspect. |
| `bindingIndex` | `number` | Zero-based binding index. |

## Accessibility

### activateAccessibilityProfile

```ts
activateAccessibilityProfile(name: string): void
```

Applies a named accessibility profile (a `BindingsSnapshot` preset registered via `InputPlugin({ accessibilityProfiles: {...} })`).

| Parameter | Type | Description |
|-----------|------|-------------|
| `name` | `string` | Profile name as registered in plugin config. |

### getRemappableActions

```ts
getRemappableActions(): RemappableAction[]
```

Returns a list of all remappable actions with their current effective bindings. Useful for building a rebinding UI.

Each `RemappableAction` has:
- `name: string` — human-readable action name
- `type: ActionType` — `'button'` | `'axis1d'` | `'axis2d'`
- `bindings: Array<{ index, source, displayName, isOverridden }>`

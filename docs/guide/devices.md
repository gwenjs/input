# Devices

`@gwenjs/input` provides five device classes that track raw hardware state each frame. In most cases you should use `useAction()` rather than reading devices directly — devices are for escape-hatch access and advanced use cases.

On this page, a frame is one step of the simulation: one run of `onUpdate`. By default a game runs 60 steps a second, whatever the rate of the screen, so one picture of the screen runs 0, 1 or several frames. With `physicsHz: 0`, a frame is a picture.

Access devices via `InputService`:

```ts
const input = useInput()
input.keyboard   // KeyboardDevice
input.mouse      // MouseDevice
input.gamepad    // GamepadDevice
input.touch      // TouchDevice
input.gyro       // GyroDevice
```

Or use the dedicated composables: `useKeyboard()`, `useMouse()`, `useGamepad()`, `useTouch()`, `useGyroscope()`.

## KeyboardDevice

Tracks per-key state using a 4-state machine: `idle → justPressed → held → justReleased → idle`.

```ts
import { useKeyboard } from '@gwenjs/input'

const kb = useKeyboard()

kb.isJustPressed('Space')   // true on the first frame the key goes down
kb.isPressed('KeyW')        // true while held (justPressed or held)
kb.isHeld('ShiftLeft')      // true after the first frame (excludes justPressed)
kb.isJustReleased('Escape') // true on the first frame after release
kb.getState('KeyA')         // 'idle' | 'justPressed' | 'held' | 'justReleased'
```

A key pressed and released between two frames is not lost. In that frame `isJustPressed` and `isJustReleased` are both `true`, `isPressed` is `false`, and `getState` says `'justReleased'` (the state is where the key ended). Read `isJustPressed` to see the press. A key released and pressed again between two frames reads `'justPressed'`, with `isJustReleased` also `true`. Two whole presses of a key before the same frame count as one: `isJustPressed` is `true` in one frame. Example: a picture freezes for 500 ms and the player presses Space ten times during it. The game sees one press. A key held through a lost focus must be pressed again: the OS repeat that follows is not a press.

Key codes follow the [W3C KeyboardEvent.code](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code) spec. Use `Keys` constants from `@gwenjs/input/constants` for autocomplete:

```ts
import { Keys } from '@gwenjs/input/constants'
// Keys.Space, Keys.W, Keys.ArrowUp, Keys.ShiftLeft, Keys.Enter, …
```

The keyboard device registers a `blur` listener on `window` and resets all states when the page loses focus, preventing stuck keys.

A key typed in a text field of the page (`<input>`, `<textarea>`, `<select>`, `contenteditable`) is for the field: a name with a space in it does not make the hero jump. Its release always reaches the game. A `<button>` keeps no key: after a click on it, the hero goes on walking. To give the keys of a field to the game, write `data-gwen-input="on"` on it.

A field keeps the focus, and the keys, after the player has finished with it. If it stays on the page, call `blur()` on it then.

A browser clicks the button that has the focus when the player presses Space or Enter. If the game uses these keys, call `button.blur()` in the click of the button.

## The point of the game under the pointer

`usePointer().position`, `useMouse().position` and the `position` of a finger are points of the game. They are in the CSS pixels that `useScreen()` gives, from the top left corner of the game. This holds wherever the game is in the page, and when its picture is stretched. There is no option to set.

- `delta` is in the same pixels. In a game of 640 pixels shown on 320, a move of 5 pixels of the page gives a `delta` of 10. A camera turned by the mouse turns the same for the same way across the picture. It also holds while the mouse is locked. It is the move of the mouse or of the finger only: a scroll of the page adds nothing.
- `screenX` and `screenY` of the mouse stay in pixels of the page. So do the distances of a tap, a swipe and a pinch, the angle of a rotation, and the virtual controls: a gesture asks the same of the fingers at any size of the game.
- The option `canvas` of `InputPlugin()` is for a canvas of your own, such as a map beside the game: the positions then start from its corner, in pixels of the page. The canvas of a GWEN renderer is ignored there.
- With no screen service in the engine, or with one of yours that has no `toGamePoint`, the positions are in pixels of the page: from the corner of `canvas`, or of the window.

## A menu over the game

A click or a finger on a button of a menu made in HTML is for the menu: the game does not see it. So is the wheel. There is no option to set.

- This holds for a `<button>`, a link, `<input>`, `<select>`, `<textarea>`, `<label>`, `<summary>`, `<dialog>`, a `contenteditable` element, and the roles `button`, `menu` and `dialog`.
- Anything else, such as a score written over the game, lets the click through. So does a `<div>` with an `onclick`, and a finger then gives it no `click`: use a `<button>`.
- To keep the clicks of a whole panel, its background and its texts too, write `data-gwen-input="off"` on it:

```html
<div class="pause" data-gwen-input="off">
  <h2>Paused</h2>
  <button>Resume</button>
</div>
```

- To give a button to the game, such as a card that the game plays itself, write `data-gwen-input="on"` on it, or on an element around it:

```html
<div class="hand" data-gwen-input="on">
  <button>Knight</button>
  <button>Dragon</button>
</div>
```

The nearest mark wins. Only the start counts: a press in the game that ends on a menu is released, and a finger stays where it began until it is up. The position of the mouse keeps moving over a menu: read a press, not the position alone.

A browser can give no `click` to a second finger, when the first one holds a virtual stick for example. For a button used during the action, listen to `pointerdown`, and call `event.preventDefault()` in it: without this, a button that hides its menu lets the click fall in the game.

When the game itself is shown in a dialog (`<dialog>` or `role="dialog"`), write `data-gwen-input="on"` on the element around the game and its texts, and `"off"` on each menu in it.

## MouseDevice

Tracks button states, cursor position, frame delta, and mouse wheel.

```ts
import { useMouse } from '@gwenjs/input'

const mouse = useMouse()

// The point of the game under the mouse, in CSS pixels of the game
mouse.position.x
mouse.position.y
mouse.position.screenX   // in the window, in pixels of the page
mouse.position.screenY

// Frame delta in pixels of the game (accumulated movementX/movementY, reset each frame)
mouse.delta.x
mouse.delta.y

// Wheel (accumulated ticks this frame, positive = scroll down)
mouse.wheel

// Button states (0 = left, 1 = middle, 2 = right)
mouse.isButtonJustPressed(0)
mouse.isButtonPressed(0)
mouse.isButtonJustReleased(0)
mouse.getButtonState(0)   // 'idle' | 'justPressed' | 'held' | 'justReleased'
```

A button pressed and released between two frames follows the same rule as a key: `isButtonJustPressed(0)` and `isButtonJustReleased(0)` are both `true`, and `getButtonState(0)` says `'justReleased'`.

These methods take the number of the button or `MouseButton.Left`, `Middle`, `Right`, `Back`, `Forward`. An action takes only the second form: `bind(Attack, MouseButton.Left)`. A plain number in `bind()` is a gamepad button.

### The place of a click

The mouse can move between a click and the step that reads it. `position` is then where the mouse is now. These two give the place of the click, in pixels of the game:

```ts
mouse.getPressPosition(MouseButton.Left)     // where it was last pressed
mouse.getReleasePosition(MouseButton.Left)   // where it was last released
```

They are `0, 0` before the first click. The place of the press stays during a drag: it is where the drag began. When a button is clicked two times in one step, the last click is kept.

A recording holds actions only. For a place that a replay gives back, bind it to an `axis2d` action, with no other source on this action:

```ts
bind(Order, MouseButton.Right)
bind(OrderAt, MousePressPosition(MouseButton.Right))   // or MouseReleasePosition(…)
```

The replay has the same limit as for each button: [a press shorter than one frame](/guide/recording#notes) is not in the recording. Its place is.

If the player can change the button of `Order`, change the one of `OrderAt` with it.

### The menu of the right click

A right click opens the menu of the browser. The plugin stops it on the game when an action has the right button, or while the player chooses a button with `captureNextInput()`. It follows a binding that the player changes. Beside the element of the game (your `canvas`, or the `container` of the renderer), and on the buttons and the text fields of the page, the menu opens as usual. With no `container`, the game is the whole page.

```ts
InputPlugin({ mouse: { contextMenu: false } })   // never on the game
InputPlugin({ mouse: { contextMenu: true } })    // always
```

Write `false` in a game that reads the right button with `useMouse()` only: the plugin cannot see it.

## GamepadDevice

Wraps the Web Gamepad API with per-frame snapshotting. It reads every gamepad; an action reads the one of its player only: see [Gamepads](/guide/multiplayer#gamepads). `navigator.getGamepads()` is called once per frame; button states are compared between frames for edge detection.

```ts
import { useGamepad } from '@gwenjs/input'

const gp = useGamepad()

// Button states — padIndex = gamepad slot (0–3)
gp.isButtonPressed(0, 0)       // pad 0, button 0 — held
gp.isButtonJustPressed(0, 0)   // rising edge
gp.isButtonJustReleased(0, 0)  // falling edge
gp.getButtonValue(0, 0)        // analog value 0–1 (for triggers)

// Axes — a dead zone of 0.15 is applied. For a larger one, put DeadZone() on the binding
gp.getAxis(0, 0)               // pad 0, axis index 0
gp.getLeftStick(0)             // { x, y } — axes 0 and 1
gp.getRightStick(0)            // { x, y } — axes 2 and 3

// Connection
gp.isConnected(0)
gp.connectedCount()
gp.getConnectedIndices()       // [0, 2] if pads 0 and 2 are connected
```

Use `GamepadButtons` constants for readable button indices:

```ts
import { GamepadButtons, GamepadStick } from '@gwenjs/input/constants'
// GamepadButtons.South (0), .East (1), .West (2), .North (3)
// GamepadButtons.L1, .R1, .L2, .R2, .L3, .R3
// GamepadStick.Left, GamepadStick.Right
```

## TouchDevice

Tracks multi-touch points and virtual on-screen control state.

```ts
import { useTouch } from '@gwenjs/input'

const touch = useTouch()

touch.isTouching()         // true if any touch point is active
touch.points               // Map<number, TouchPoint> — keyed by touch identifier

for (const point of touch.points.values()) {
  point.position            // { x, y } — in CSS pixels of the game
  point.deltaPosition       // { x, y } — last move; { x: 0, y: 0 } once a frame has run
  point.phase               // 'began' | 'moved' | 'stationary' | 'ended' (a frame turns began and moved into stationary)
}
```

In a system, `deltaPosition` reads `{ x: 0, y: 0 }` and `phase` reads `stationary` after a move: each frame turns `began` and `moved` into `stationary` before the game reads it. For the move of a finger in a frame, read `usePointer().delta`: the sum of the moves of the finger since the last frame.

A finger is seen in the frame that follows it. `usePointer()` reads the oldest finger down: `isJustPressed` is `true` for one frame, then `isPressed`, then `isJustReleased` for one frame. A finger that comes and goes between two frames gives `isJustPressed` and `isJustReleased` together, with `isPressed` `false`. A finger cancelled by the system is a release. A finger that begins on a virtual control is not read by `usePointer()`.

A lost focus (`blur`) or `reset()` drops every finger: no press follows. A scene change drops a finger that came and went with no frame to see it, as it does for a key, in both `lockHeldOnSceneChange` modes. A finger still down is kept.

Gestures wait for the next frame too. A tap or a swipe starts its action once, whatever the number of taps in that frame; a tap in each of two frames in a row starts it twice. A pinch or a rotation gives the whole move made since the last frame, summed, and a gesture that ends between two frames keeps its last move. They measure the two oldest fingers down. When a finger comes or goes, the pair is measured again and nothing is added for that change. A lost focus (`blur`) or a scene change drops a gesture no frame has seen, in both `lockHeldOnSceneChange` modes. A finger that begins on a virtual control makes no gesture: no tap, no swipe, and it is not one of the two fingers of a pinch or a rotation, nor one of the fingers counted for a tap beside it. The screen beside the control still gives gestures. A finger that is down at a scene change gives no tap and no swipe when it lifts in the next scene, as a held key gives no press.

Read the state of a frame in a system. Outside a frame (a DOM handler, for example), `isGestureActive()` and `getGestureValue()` also see what the events gave since the last frame.

Virtual joysticks and buttons configured in `InputPlugin({ touch: { virtualJoysticks, virtualButtons } })` are automatically mapped to binding sources you can use with `bind()`.

A virtual button follows the rule of a key: a tap between two frames starts its action once, and a button held reads pressed until the finger lifts. A finger that begins on a virtual control makes no gesture (see above). A finger cancelled on a button before a frame saw it starts nothing, and a tap made just before it in the same frame stays. A lost focus (`blur`), `reset()` or removing the overlay releases every button held. A scene change drops a tap on a button that no frame has seen. A button that a frame has seen held reads released in the next scene until the finger lifts and presses again. A button that is still down and that no frame has seen is read by the next scene as a new press, as a key is.

This example starts `Jump` once from a tap anywhere and once from a tap on the `jump` button:

```ts
import { bind, defineAction, defineInputContext, TouchGesture, VirtualButton } from '@gwenjs/input'

const Jump = defineAction('Jump', { type: 'button' })
const Gameplay = defineInputContext('gameplay', {
  priority: 0,
  bindings: [
    bind(Jump, TouchGesture.Tap()),
    // the button is declared in InputPlugin({ touch: { virtualButtons: [{ id: 'jump', ... }] } })
    bind(Jump, VirtualButton('jump')),
  ],
})
```

To read no touch, write `input({ touch: { enabled: false } })`: the gestures and the virtual controls are off too. The browser then does as on any page: a tap is a left click, which the mouse reads, and a finger that moves can scroll the page.

## GyroDevice

Reads device orientation (roll, pitch, yaw) and rotation rate from the `DeviceOrientationEvent` API.

```ts
import { useGyroscope } from '@gwenjs/input'

const gyro = useGyroscope()

// Check availability before reading (becomes true after first DeviceOrientationEvent)
if (gyro.isAvailable) {
  gyro.orientation.roll    // degrees
  gyro.orientation.pitch
  gyro.orientation.yaw
}
```

On iOS 13+, the `DeviceOrientationEvent` API requires an explicit user permission grant. Request it from a user gesture:

```ts
button.onclick = async () => {
  const result = await useInput().requestMotionPermission()
  if (result === 'granted') enableGyroAim()
}
```

See [`InputService.requestMotionPermission()`](/api/input-service#requestmotionpermission) for details.

To read no gyroscope, write `input({ gyro: { enabled: false } })`: the motion gestures are off too, and the player is not asked for the permission.

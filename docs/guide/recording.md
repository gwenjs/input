# Recording & Playback

`@gwenjs/input` includes a built-in recording and playback system. Records are delta-encoded per-frame action state snapshots that can be replayed at any speed.

## Use cases

- **Deterministic replays** — ship replay files for speedrun validation or highlight reels.
- **Automated testing** — record a session once, replay it in CI to assert game outcomes.
- **Bug reproduction** — let players export a recording when they hit a bug, import it to reproduce exactly.
- **Tutorial playback** — pre-record a tutorial sequence and play it back as a ghost.

## Recording

Obtain the recorder via `useInputRecorder()` or `useInput().recorder`:

```ts
import { useInputRecorder } from '@gwenjs/input'

const recorder = useInputRecorder()

// Start recording
recorder.start()

// … play through the scenario …

// Stop and export
recorder.stop()
const recording = recorder.export()

// Serialize to JSON for storage
const json = JSON.stringify(recording)
localStorage.setItem('my-recording', json)
```

### Recorder API

| Method / Property | Description |
|-------------------|-------------|
| `start()` | Begin recording. Clears previous data. Throws if already recording. |
| `stop()` | End recording. The captured data is available via `export()`. |
| `export()` | Returns the `InputRecording` object. |
| `state` | Current state: `'idle'` or `'recording'`. |
| `frameCount` | Number of frames captured so far. |

## Playback

Obtain the playback instance via `useInputPlayback()` or `useInput().playback`:

```ts
import { InputRecording, useInputPlayback } from '@gwenjs/input'

const playback = useInputPlayback()

// Load a recording
const json = localStorage.getItem('my-recording')
if (json) {
  playback.load(InputRecording.fromJSON(JSON.parse(json)))
  playback.play()
}
```

`InputRecording.fromJSON()` throws an error if the file is not a recording, or if a number in it is not finite.

### Playback API

| Method / Property | Description |
|-------------------|-------------|
| `load(recording)` | Load a recording and reset the playback head to frame 0. |
| `play()` | Begin playback. Overrides live device input for all players. The next step shows the first frame. |
| `pause()` | Pause playback at the current frame. |
| `stop()` | Stop playback and restore live device input. |
| `seek(frame)` | Jump to a specific frame index. Playback goes on from there. |
| `state` | Current state: `'idle'`, `'playing'`, or `'paused'`. |
| `isPlaying` | `true` while playback is active and not paused. |
| `currentFrame` | Integer frame index of the current playback head. |
| `frameCount` | Total frames in the loaded recording. |
| `loop` | When `true`, playback restarts after the last frame. Default: `false`. |
| `speed` | Playback speed multiplier. `1` = real-time, `0.5` = half speed, `2` = double. Default: `1`. |
| `onFrame(cb)` | Register a callback fired with the index of each new frame that is shown, the first and the last ones too. |
| `onComplete(cb)` | Register a callback fired once when playback finishes, at the step after the last frame. |

### Seeking

```ts
// Jump to frame 120 (2 seconds into a 60 fps recording)
playback.seek(120)
```

### Speed control

```ts
// Half speed for dramatic replay
playback.speed = 0.5
playback.play()
```

### First and last frames

The game sees the first recorded frame and the last one, each for at least one step, at any speed. At the step after the last frame, the live input comes back and `onComplete` fires.

A press that took place in the first frame is reported on the first step. A button that was already down when the recording started reads as held, with no press reported. A recording made before this difference was written reads as held too: record it again to get the press.

`play()` after the end or after `stop()` starts again from the first frame. To go back to the start during a playback, call `stop()` then `play()`: after `seek(0)`, the next step already goes on from frame 0.

### Presses and releases

`isJustTriggered` and `isJustReleased` are true for one step for each recorded press and release, at any speed. Nothing new is reported while the playback is paused: a held button stays held.

Above a speed of 1, the playback skips recorded frames. A press that starts and ends in skipped frames is not seen, and neither is its release.

After `seek()`, the buttons take their recorded values with no press and no release reported. It is the same when a loop goes back to the first frame, except for a press that took place in that frame. A `load()` during a playback makes them read as up until `play()`, and `stop()` gives the live input back.

### An action that changed since

A recording holds the values, not the types of the actions. If an action has another type now, or a value is damaged, the playback ignores the value: the action is at rest, and the others play. An action that the game no longer has is ignored too. One warning for each action says why. Record the file again to get the action back.

## Auto-play on boot

Pass a recording of `InputRecording.fromJSON()` to `input({ recording })` in `gwen.config.ts`, or to `InputPlugin` in code, to start playback immediately when the engine boots. In `gwen.config.ts`, the recording goes into the code of the game: keep it short.

```ts
import { InputPlugin, InputRecording } from '@gwenjs/input'
import myRecording from './recordings/tutorial.json'

await engine.use(InputPlugin({ recording: InputRecording.fromJSON(myRecording) }))
```

## Notes

- `holdTime` is not recorded or replayed. Systems depending on exact hold duration during playback will see `holdTime: 0`.
- The recording format is delta-encoded: only changed values are stored each frame, keeping file sizes small.
- Recordings are valid JSON and can be committed alongside test fixtures.
- A press shorter than one frame is not recorded or replayed: the recording keeps one value per action and frame, so a key pressed and released between two frames leaves no trace in it.

# Changelog

## [0.2.0](https://github.com/gwenjs/input/compare/input-v0.1.2...input-v0.2.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* **module:** declare input contexts through the module options
* **module:** a top-level input section in gwen.config.ts no longer type-checks; pass the options to input(...) in modules.
* engine.use(InputPlugin({ players: 5 })) rejects CORE:PLUGIN_OPTIONS_INVALID.
* @gwenjs/input now requires the hook-only core line (@gwenjs/core and @gwenjs/kit ^1.0.0-alpha.0, @gwenjs/schema ^0.1.1) as peers; the plugin installs through engine:tick and engine:afterTick; the 0.2.x core is no longer supported

### Features

* declare the input hooks with defineHooks and validate the options ([1f2e7ff](https://github.com/gwenjs/input/commit/1f2e7ffd966ebc74a8cb6b9012c2f2a117e762d7))
* let gwen.config.ts configure the input module through the input key ([3e72893](https://github.com/gwenjs/input/commit/3e72893436a2547b162975b3465a53c9c00f77bd))
* **module:** declare input contexts through the module options ([eb893cf](https://github.com/gwenjs/input/commit/eb893cfc786166df0f5fb5a0878a4485c961f951))
* **module:** declare the five input features with their flags and rules ([#30](https://github.com/gwenjs/input/issues/30)) ([6031e60](https://github.com/gwenjs/input/commit/6031e60beaf9a9477acffb008cd2220a79e4e0cf))
* **module:** module options are an imported value ([08426a2](https://github.com/gwenjs/input/commit/08426a2dc98c1c34a6451dad4a1c6705758540ab))
* **players:** input contexts owned by a scene, suspended when covered or asleep ([#27](https://github.com/gwenjs/input/issues/27)) ([db4a91a](https://github.com/gwenjs/input/commit/db4a91a70ae90524bf886a7788752a1617460166))
* **plugin:** cut the gamepad, touch, gyroscope, virtual controls and recording by their module flags ([#30](https://github.com/gwenjs/input/issues/30)) ([7d8b631](https://github.com/gwenjs/input/commit/7d8b6312516b79a967b9d0ad70ae55a3b003a19c))
* **plugin:** lock held button actions when the scene stack changes ([#26](https://github.com/gwenjs/input/issues/26)) ([836714d](https://github.com/gwenjs/input/commit/836714df0d619d202817d28bd9e8624613efee71))
* **plugin:** lock raw keys and mouse buttons held across a scene change with "all" ([#29](https://github.com/gwenjs/input/issues/29)) ([4b11b85](https://github.com/gwenjs/input/commit/4b11b855746c4db6f6850ca8404080fd4e001045))
* **plugin:** run input interaction durations on the real clock ([#28](https://github.com/gwenjs/input/issues/28)) ([6c82b7e](https://github.com/gwenjs/input/commit/6c82b7e2f90ac3979bf9782d1f399acd9af01f7e))


### Bug Fixes

* drive the input frame from engine:tick and engine:afterTick ([b9ac86d](https://github.com/gwenjs/input/commit/b9ac86dced3063ddb579cc70314d8a3da1aa564f))
* drop the local registry url from the lockfile ([5b4b88b](https://github.com/gwenjs/input/commit/5b4b88bb6aa8944430243064c8471d312040a631))
* **module:** keep the InputModule type out of the public API ([79922ca](https://github.com/gwenjs/input/commit/79922ca2975cda1bd59cc3f35840403657740795))
* name the composable in the context error of every use function ([460e117](https://github.com/gwenjs/input/commit/460e117cd5def6d5086bff7c66fbd8e2d13709b7))
* write the core module of each #gwen entry in the declarations ([4807dd1](https://github.com/gwenjs/input/commit/4807dd1d88dd50f3e8bc5984f17e0fe157da0ea3))

## [0.1.2](https://github.com/gwenjs/input/compare/input-v0.1.1...input-v0.1.2) (2026-04-11)


### Bug Fixes

* resolve option break on node side ([ec6f8e1](https://github.com/gwenjs/input/commit/ec6f8e1f19806fd9f7873903bef66ca9fd8f57b1))

## [0.1.1](https://github.com/gwenjs/input/compare/input-v0.1.0...input-v0.1.1) (2026-04-10)


### Bug Fixes

* **ci:** add npm to login during publish ([e1e0929](https://github.com/gwenjs/input/commit/e1e09299d4363158fd7dd38629c7b84bae454098))

## [0.1.0](https://github.com/gwenjs/input/commits/input-v0.1.0) (2026-04-09)

### Features

* scaffold @gwenjs/input package ([0c24daf](https://github.com/gwenjs/input/commit/0c24daf))
* **types:** add core action types, ActionState, ActionSchemaMap, RefsFromSchema ([eb4532e](https://github.com/gwenjs/input/commit/eb4532e))
* **constants:** add Keys, GamepadButtons, GamepadStick, GyroAxis constants ([ac77937](https://github.com/gwenjs/input/commit/ac77937))
* **actions:** add defineAction and defineInputSchema with const generic inference ([50eb8dc](https://github.com/gwenjs/input/commit/50eb8dc))
* **contexts:** add bind, BindingEntry, composite/mouse/touch/gyro sources ([49ab312](https://github.com/gwenjs/input/commit/49ab312))
* **plugin:** add InputPluginConfig, normalizeConfig, InputPlugin shell, InputPluginHooks ([47e8fc3](https://github.com/gwenjs/input/commit/47e8fc3))
* **module:** update augment, module, and index barrel exports ([4983bed](https://github.com/gwenjs/input/commit/4983bed))
* **processors:** add DeadZone, Scale, Invert, Clamp, Normalize, Smooth, SwizzleXY + ProcessorPipeline ([23c5151](https://github.com/gwenjs/input/commit/23c5151))
* **interactions:** add Press, Release, Tap, Hold, DoubleTap, AllOf, ChordedWith, Toggle, Repeat + InteractionPipeline ([447441e](https://github.com/gwenjs/input/commit/447441e))
* **devices:** add KeyboardDevice, MouseDevice, GamepadDevice, TouchDevice stub, GyroDevice ([31ae52e](https://github.com/gwenjs/input/commit/31ae52e))
* **players:** add PlayerInput, InputService, binding resolver, wire plugin provides ([b9b99e2](https://github.com/gwenjs/input/commit/b9b99e2))
* **composables:** add useAction, usePlayer, useKeyboard, useMouse, useGamepad, useTouch, useGyro, usePointer ([d10dbc5](https://github.com/gwenjs/input/commit/d10dbc5))
* **touch:** implement TouchDevice, TouchGesture, VirtualControls overlay ([2af2aa2](https://github.com/gwenjs/input/commit/2af2aa2))
* **recording:** add InputRecorder, InputPlayback, InputRecording format ([823b4e7](https://github.com/gwenjs/input/commit/823b4e7))
* **debug:** add InputDebugAPI, InputDebugSnapshot, DevOverlay ([6ffe0b9](https://github.com/gwenjs/input/commit/6ffe0b9))
* implement captureNextInput scan, usePointer touch, remove stubs ([9a807a2](https://github.com/gwenjs/input/commit/9a807a2))
* spec compliance — forPlayers, accessibility, gyro APIs, engine hooks, useGyroscope, README, type tests ([f224d90](https://github.com/gwenjs/input/commit/f224d90))
* add comprehensive tests for full branch coverage ([acf3f57](https://github.com/gwenjs/input/commit/acf3f57))

### Bug Fixes

* **plugin:** move config normalization to closure, fix SSR fallback, add provides/providesHooks ([ace896e](https://github.com/gwenjs/input/commit/ace896e))
* **module:** remove unimplemented useAction/usePlayer from auto-imports ([1a7c260](https://github.com/gwenjs/input/commit/1a7c260))
* **devices:** correct gyro roll/pitch mapping, reset cachedRect in mouse attach, optional device teardown ([1e1e791](https://github.com/gwenjs/input/commit/1e1e791))
* **interactions:** fix Tap double-fire, ChordedWith pre-pass suppression, Repeat delay carry-over ([ea7a076](https://github.com/gwenjs/input/commit/ea7a076))
* **players:** two-pass ChordedWith eval, AllOf gamepad support, SSR guard ([ebfca93](https://github.com/gwenjs/input/commit/ebfca93))
* **composables:** fix usePlayer default, usePointer touch stub, stale comment, slot naming ([0865e67](https://github.com/gwenjs/input/commit/0865e67))
* **touch:** began→stationary transition, changedTouches, swipe fingers+velocity, pinch JSDoc, export types ([f142661](https://github.com/gwenjs/input/commit/f142661))
* **recording:** relative frame index, loop state reset, O(n²) apply, fromJSON validation ([e8ea1e1](https://github.com/gwenjs/input/commit/e8ea1e1))
* **debug:** playback state in snapshot, recFrame during recording, device event semantics, splice→shift ([6a55052](https://github.com/gwenjs/input/commit/6a55052))
* **typecheck:** fix EventListener casts, implicit any, and test type errors ([1d19003](https://github.com/gwenjs/input/commit/1d19003))
* **lint:** resolve all oxlint warnings — dead code, stale comments, unused vars ([8f37ae8](https://github.com/gwenjs/input/commit/8f37ae8))
* **build:** externalize @gwenjs/kit subpaths in vite config ([30120e7](https://github.com/gwenjs/input/commit/30120e7))
* **deps:** upgrade to @gwenjs/core@^0.2.0 and @gwenjs/kit@^0.2.0 ([a450c57](https://github.com/gwenjs/input/commit/a450c57))
* **ci:** remove lock file from gitignore and add pnpm-lock ([a0d679f](https://github.com/gwenjs/input/commit/a0d679f))
* **ci:** remove NODE_AUTH_TOKEN, OIDC handles npm auth ([9fba403](https://github.com/gwenjs/input/commit/9fba403))

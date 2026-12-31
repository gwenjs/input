/**
 * What the tests of #47 share: a real engine (real WASM) with the real input plugin, DOM touch
 * events on its event target, and the public reads `usePointer()` and an action.
 */
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes } from "#gwen/scene";
import { InputPlugin, usePointer } from "../../src/index.js";
import type { ActionRef, InputContextDef, InputPluginConfig } from "../../src/index.js";

type Context = InputContextDef;

export const FRAME = 1 / 60;

export interface Finger {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}
export interface World {
  readonly handle: RealEngineHandle;
  readonly target: EventTarget;
  readonly scenes: ReturnType<typeof useScenes>;
  /** The scene to `replace` to. */
  readonly other: string;
  /** A modal scene: `scenes.push(modal)`, then `scenes.back()`. */
  readonly modal: string;
}

export const A: Finger = { id: 1, x: 100, y: 100 };
export const B: Finger = { id: 2, x: 300, y: 100 };
export const C: Finger = { id: 3, x: 100, y: 500 };

const opened: RealEngineHandle[] = [];
/** Call in `afterEach`: disposes every engine a test opened, and removes the overlay. */
export async function closeWorlds(): Promise<void> {
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  document.getElementById("gwen-input-overlay")?.remove();
  if (first !== undefined) throw first;
}

let seq = 0;
const scene = () => defineScene(`TW${(seq += 1)}`, () => {});
const overlay = () => defineScene(`TWO${(seq += 1)}`, () => {}, { overlay: "modal" });

export interface WorldOptions {
  readonly contexts?: Context[];
  readonly mode?: InputPluginConfig["lockHeldOnSceneChange"];
  /** The target of the touch events. A plain `EventTarget` by default. */
  readonly target?: EventTarget;
  /** Ids of virtual buttons to put on screen. */
  readonly buttons?: readonly string[];
  /** Ids of virtual joysticks to put on screen. */
  readonly joysticks?: readonly string[];
  /** Other options of the plugin. */
  readonly config?: InputPluginConfig;
}

export async function openWorld(options: WorldOptions = {}): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = options.target ?? new EventTarget();
  const contexts = options.contexts ?? [];
  const buttons = (options.buttons ?? []).map((id) => ({
    id,
    label: id,
    position: { x: 50, y: 50 },
  }));
  const joysticks = (options.joysticks ?? []).map((id) => ({
    id,
    side: "custom" as const,
    size: 80,
    position: { x: 20, y: 80 },
  }));
  await engine.use(
    InputPlugin({
      ...options.config,
      contexts: Object.fromEntries(contexts.map((context) => [context.name, context])),
      defaultActiveContexts: contexts.map((c) => c.name),
      eventTarget: target,
      lockHeldOnSceneChange: options.mode ?? "actions",
      ...(buttons.length > 0 || joysticks.length > 0
        ? {
            touch: {
              forceVirtualControls: true,
              virtualButtons: buttons,
              virtualJoysticks: joysticks,
            },
          }
        : {}),
    }),
  );
  await engine.startExternal();
  const first = scene();
  const next = scene();
  const modal = overlay();
  await startScenes(
    engine,
    (registry) => [first, next, modal].forEach((s) => registry.register(s)),
    first.sceneName,
  );
  return {
    handle,
    target,
    scenes: engine.run(() => useScenes()),
    other: next.sceneName,
    modal: modal.sceneName,
  };
}

/** A DOM touch event: the handlers read `touches`, `changedTouches` and `timeStamp`. */
export function touchEvent(
  type: string,
  changed: readonly Finger[],
  all: readonly Finger[],
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const list = (fingers: readonly Finger[]) =>
    fingers.map((f) => ({ identifier: f.id, clientX: f.x, clientY: f.y }));
  Object.defineProperties(event, {
    changedTouches: { value: list(changed) },
    touches: { value: list(all) },
  });
  return event;
}
/** `changed` fingers come down, `all` are down after. */
export const fire = (
  w: World,
  type: string,
  changed: readonly Finger[],
  all: readonly Finger[] = [],
): boolean => w.target.dispatchEvent(touchEvent(type, changed, all));
export const start = (w: World, ...all: Finger[]): boolean => fire(w, "touchstart", all, all);
export const move = (w: World, ...all: Finger[]): boolean => fire(w, "touchmove", all, all);
export const end = (w: World, ...gone: Finger[]): boolean => fire(w, "touchend", gone);
export const cancel = (w: World, ...gone: Finger[]): boolean => fire(w, "touchcancel", gone);
export const frame = (w: World): Promise<void> => w.handle.engine.advance(FRAME);
export const blur = (): boolean => window.dispatchEvent(new Event("blur"));

/** `<P|-><T|-><R|->`: pressed, triggered, released, as a game reads an action. */
export const read = (w: World, action: ActionRef<"button">): string => {
  const s = w.handle.engine.inject("input").player(0).action(action);
  return (
    (s.isPressed ? "P" : "-") + (s.isJustTriggered ? "T" : "-") + (s.isJustReleased ? "R" : "-")
  );
};
export const value = (w: World, action: ActionRef<"axis1d">): number =>
  w.handle.engine.inject("input").player(0).action(action).value;
/** `<type> <P|-><J|-><R|->`: what `usePointer()` says. */
export const pointer = (w: World): string => {
  const p = w.handle.engine.run(() => usePointer());
  return `${p.type} ${p.isPressed ? "P" : "-"}${p.isJustPressed ? "J" : "-"}${p.isJustReleased ? "R" : "-"}`;
};

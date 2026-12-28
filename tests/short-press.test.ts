/**
 * Ticket #46: a press shorter than one frame is seen. Real engine (real WASM), the real input
 * plugin, real DOM key and mouse events on its event target, and the public reads `useKeyboard()`,
 * `useMouse()` and an action.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createRealEngine, startScenes, type RealEngineHandle } from "@gwenjs/core/testing";
import { defineScene, useScenes } from "#gwen/scene";
import {
  AllOf,
  bind,
  ChordedWith,
  defineAction,
  defineInputContext,
  DoubleTap,
  Hold,
  InputPlugin,
  Keys,
  Press,
  Release,
  Repeat,
  Tap,
  Toggle,
  useKeyboard,
  useMouse,
} from "../src/index.js";
import type { ActionRef, InputPluginConfig, KeyboardDevice, MouseDevice } from "../src/index.js";

const FRAME = 1 / 60;
const jump = defineAction("SpJump", { type: "button" });
const rel = defineAction("SpRelease", { type: "button" });
const tap = defineAction("SpTap", { type: "button" });
const hold = defineAction("SpHold", { type: "button" });
const dbl = defineAction("SpDouble", { type: "button" });
const tog = defineAction("SpToggle", { type: "button" });
const rep = defineAction("SpRepeat", { type: "button" });
const dual = defineAction("SpDual", { type: "button" });
const dualRev = defineAction("SpDualRev", { type: "button" });
const mod = defineAction("SpMod", { type: "button" });
const click = defineAction("SpClick", { type: "button" });
const save = defineAction("SpSave", { type: "button" });
const gameplay = defineInputContext("sp-gameplay", {
  priority: 0,
  bindings: [
    bind(jump, Keys.Space),
    bind(rel, "KeyR", { interactions: [Release()] }),
    bind(tap, "KeyT", { interactions: [Tap()] }),
    bind(hold, "KeyH", { interactions: [Hold({ holdTime: 0.5 })] }),
    bind(dbl, "KeyD", { interactions: [DoubleTap()] }),
    bind(tog, "KeyG", { interactions: [Toggle()] }),
    bind(rep, "KeyP", { interactions: [Repeat({ delay: 0.5, interval: 0.1 })] }),
    bind(dual, "KeyA"),
    bind(dual, "KeyB"),
    bind(dualRev, "KeyB"),
    bind(dualRev, "KeyA"),
    bind(mod, "ShiftLeft"),
    bind(click, "KeyC", { interactions: [ChordedWith(mod, "isPressed"), Press()] }),
    bind(save, "KeyS", { interactions: [AllOf("ControlLeft"), Press()] }),
  ],
});
// A second context binds Space to the same action: one tap still counts once.
const second = defineInputContext("sp-second", {
  priority: 1,
  bindings: [bind(jump, Keys.Space)],
});

const opened: RealEngineHandle[] = [];
afterEach(async () => {
  let first: unknown;
  for (const handle of opened.splice(0).reverse()) {
    try {
      await handle.dispose();
    } catch (error) {
      first ??= error;
    }
  }
  if (first !== undefined) throw first;
});

interface World {
  readonly handle: RealEngineHandle;
  readonly target: EventTarget;
  readonly keyboard: KeyboardDevice;
  readonly mouse: MouseDevice;
  readonly read: (action: ActionRef<"button">) => string;
  readonly scenes: ReturnType<typeof useScenes>;
  /** The scene to `replace` to. */
  readonly other: string;
  /** A modal scene: `scenes.push(modal)`, then `scenes.back()`. */
  readonly modal: string;
}

let seq = 0;
const scene = () => defineScene(`SP${(seq += 1)}`, () => {});
const overlay = () => defineScene(`SPO${(seq += 1)}`, () => {}, { overlay: "modal" });

async function world(mode: InputPluginConfig["lockHeldOnSceneChange"] = "actions"): Promise<World> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  opened.push(handle);
  const { engine } = handle;
  const target = new EventTarget();
  await engine.use(
    InputPlugin({
      contexts: { "sp-gameplay": gameplay, "sp-second": second },
      defaultActiveContexts: ["sp-gameplay", "sp-second"],
      eventTarget: target,
      lockHeldOnSceneChange: mode,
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
  const input = engine.inject("input");
  return {
    handle,
    target,
    keyboard: engine.run(() => useKeyboard()),
    mouse: engine.run(() => useMouse()),
    read: (action) => {
      const s = input.player(0).action(action);
      return (
        (s.isPressed ? "P" : "-") + (s.isJustTriggered ? "T" : "-") + (s.isJustReleased ? "R" : "-")
      );
    },
    scenes: engine.run(() => useScenes()),
    other: next.sceneName,
    modal: modal.sceneName,
  };
}

const down = (w: World, code: string, repeat = false): boolean =>
  w.target.dispatchEvent(new KeyboardEvent("keydown", { code, repeat }));
const up = (w: World, code: string): boolean =>
  w.target.dispatchEvent(new KeyboardEvent("keyup", { code }));
const mouse = (w: World, type: "mousedown" | "mouseup"): boolean =>
  w.target.dispatchEvent(new MouseEvent(type, { button: 0 }));
const frame = (w: World): Promise<void> => w.handle.engine.advance(FRAME);

/** `<P|-><J|-><R|->`: pressed, just pressed, just released, as a game reads a raw key. */
const rawKey = (w: World, code: string): string =>
  (w.keyboard.isPressed(code) ? "P" : "-") +
  (w.keyboard.isJustPressed(code) ? "J" : "-") +
  (w.keyboard.isJustReleased(code) ? "R" : "-");
const rawButton = (w: World): string =>
  (w.mouse.isButtonPressed(0) ? "P" : "-") +
  (w.mouse.isButtonJustPressed(0) ? "J" : "-") +
  (w.mouse.isButtonJustReleased(0) ? "R" : "-");

/** A tap of `code`: down and up between two frames, then the frame. Returns what that frame reads. */
async function tapKey(w: World, code: string, read: () => string): Promise<string> {
  down(w, code);
  up(w, code);
  await frame(w);
  return read();
}

describe("a press shorter than one frame (#46)", () => {
  it("A1 key: down and up between two frames is just pressed for exactly one frame", async () => {
    const w = await world();
    const seen = [await tapKey(w, Keys.Space, () => rawKey(w, Keys.Space))];
    await frame(w);
    seen.push(rawKey(w, Keys.Space));
    await frame(w);
    seen.push(rawKey(w, Keys.Space));
    expect(seen).toEqual(["-JR", "---", "---"]);
  });

  it("A1 mouse button: down and up between two frames is just pressed for exactly one frame", async () => {
    const w = await world();
    mouse(w, "mousedown");
    mouse(w, "mouseup");
    await frame(w);
    const seen = [rawButton(w)];
    await frame(w);
    seen.push(rawButton(w));
    expect(seen).toEqual(["-JR", "---"]);
  });

  it("A1 action: the hero jumps once, on one frame", async () => {
    const w = await world();
    const seen = [await tapKey(w, Keys.Space, () => w.read(jump))];
    await frame(w);
    seen.push(w.read(jump));
    await frame(w);
    seen.push(w.read(jump));
    expect(seen).toEqual(["-TR", "---", "---"]);
  });

  it("A1 getButtonState keeps justReleased and getJustPressedKeys lists the key", async () => {
    const w = await world();
    down(w, Keys.Space);
    up(w, Keys.Space);
    await frame(w);
    expect([w.keyboard.getState(Keys.Space), w.keyboard.getJustPressedKeys()]).toEqual([
      "justReleased",
      [Keys.Space],
    ]);
  });

  it("A1 two bindings and two contexts for one action count the tap once", async () => {
    const w = await world();
    down(w, "KeyA");
    down(w, "KeyB");
    up(w, "KeyA");
    up(w, "KeyB");
    await frame(w);
    const both = w.read(dual);
    await frame(w);
    expect([both, w.read(dual)]).toEqual(["-TR", "---"]);
    const seen = [await tapKey(w, Keys.Space, () => w.read(jump))];
    await frame(w);
    seen.push(w.read(jump));
    expect(seen).toEqual(["-TR", "---"]);
  });

  it("A1 a tap in a slow frame still shows (500 ms)", async () => {
    const w = await world();
    down(w, Keys.Space);
    up(w, Keys.Space);
    await w.handle.engine.advance(0.5);
    expect(w.read(jump)).toBe("-TR");
  });

  it("A2 isJustReleased is true in the same frame as isJustPressed", async () => {
    const w = await world();
    down(w, Keys.Space);
    up(w, Keys.Space);
    await frame(w);
    expect([w.keyboard.isJustReleased(Keys.Space), w.read(jump)[2]]).toEqual([true, "R"]);
  });

  it("A3 a press longer than one frame reads the same, frame by frame", async () => {
    const w = await world();
    const seen: string[] = [];
    down(w, Keys.Space);
    mouse(w, "mousedown");
    for (let i = 0; i < 3; i += 1) {
      await frame(w);
      seen.push(`${rawKey(w, Keys.Space)} ${rawButton(w)} ${w.read(jump)}`);
    }
    up(w, Keys.Space);
    mouse(w, "mouseup");
    for (let i = 0; i < 2; i += 1) {
      await frame(w);
      seen.push(`${rawKey(w, Keys.Space)} ${rawButton(w)} ${w.read(jump)}`);
    }
    expect(seen).toEqual([
      "PJ- PJ- PT-",
      "P-- P-- P--",
      "P-- P-- P--",
      "--R --R --R",
      "--- --- ---",
    ]);
  });

  it("A3 a key released and pressed again between two frames reads down, with both edges", async () => {
    const w = await world();
    down(w, Keys.Space);
    await frame(w);
    await frame(w);
    up(w, Keys.Space);
    down(w, Keys.Space);
    await frame(w);
    const again = [rawKey(w, Keys.Space), w.read(jump)];
    await frame(w);
    expect([again, rawKey(w, Keys.Space), w.read(jump)]).toEqual([["PJR", "PTR"], "P--", "P--"]);
  });

  it("A4 a lost focus between the tap and the frame gives no press", async () => {
    const w = await world();
    down(w, Keys.Space);
    up(w, Keys.Space);
    window.dispatchEvent(new Event("blur"));
    await frame(w);
    expect([rawKey(w, Keys.Space), w.read(jump)]).toEqual(["---", "---"]);
  });

  it("A4 a lost focus after the frame of a tap clears the press fact", async () => {
    const w = await world();
    await tapKey(w, Keys.Space, () => "");
    window.dispatchEvent(new Event("blur"));
    expect(rawKey(w, Keys.Space)).toBe("---");
  });

  it('A4 a tap waiting for its frame when the scene changes ("all") gives no press', async () => {
    const w = await world("all");
    down(w, Keys.Space);
    up(w, Keys.Space);
    await w.scenes.replace(w.other);
    await frame(w);
    expect([rawKey(w, Keys.Space), w.read(jump)]).toEqual(["---", "---"]);
  });

  it('A4 a key held and pressed again, then a scene change ("all"), reads idle', async () => {
    const w = await world("all");
    down(w, Keys.Space);
    await frame(w);
    up(w, Keys.Space);
    down(w, Keys.Space);
    await frame(w);
    await w.scenes.replace(w.other);
    const now = rawKey(w, Keys.Space);
    await frame(w);
    expect([now, rawKey(w, Keys.Space), w.read(jump)]).toEqual(["---", "---", "---"]);
  });

  it("A4 a key held across a scene change gives no press, a tap after its release does", async () => {
    const w = await world();
    down(w, Keys.Space);
    await frame(w);
    await w.scenes.replace(w.other);
    await frame(w);
    expect(w.read(jump)).toBe("---");
    up(w, Keys.Space);
    down(w, Keys.Space);
    up(w, Keys.Space);
    await frame(w);
    expect(w.read(jump)).toBe("-TR");
  });

  it("A4 a key held across a scene change, released and pressed again between two frames, is a press", async () => {
    const w = await world();
    down(w, Keys.Space);
    await frame(w);
    await w.scenes.replace(w.other);
    await frame(w);
    up(w, Keys.Space);
    down(w, Keys.Space);
    await frame(w);
    expect(w.read(jump)).toBe("PT-");
  });

  it("interactions: Press, Release, Tap, Toggle and Repeat see a tap", async () => {
    const w = await world();
    const seen: Record<string, string> = {};
    for (const [name, action, code] of [
      ["press", jump, Keys.Space],
      ["release", rel, "KeyR"],
      ["tap", tap, "KeyT"],
      ["repeat", rep, "KeyP"],
    ] as const) {
      seen[name] = await tapKey(w, code, () => w.read(action));
    }
    expect(seen).toEqual({ press: "-TR", release: "PTR", tap: "-T-", repeat: "-TR" });
  });

  it("interactions: Toggle switches on, then off, on two taps", async () => {
    const w = await world();
    const on = await tapKey(w, "KeyG", () => w.read(tog));
    await frame(w);
    const stays = w.read(tog);
    const off = await tapKey(w, "KeyG", () => w.read(tog));
    expect([on, stays, off]).toEqual(["PT-", "P--", "--R"]);
  });

  it("interactions: DoubleTap fires on the second of two taps in two frames", async () => {
    const w = await world();
    const first = await tapKey(w, "KeyD", () => w.read(dbl));
    const second = await tapKey(w, "KeyD", () => w.read(dbl));
    expect([first, second]).toEqual(["---", "PT-"]);
  });

  it("interactions: Hold does not fire on a tap", async () => {
    const w = await world();
    expect(await tapKey(w, "KeyH", () => w.read(hold))).toBe("---");
  });

  it("interactions: ChordedWith and AllOf see a tap while the other key is held", async () => {
    const w = await world();
    down(w, "ShiftLeft");
    down(w, "ControlLeft");
    await frame(w);
    const seen = [
      await tapKey(w, "KeyC", () => w.read(click)),
      await tapKey(w, "KeyS", () => w.read(save)),
    ];
    expect(seen).toEqual(["-TR", "-TR"]);
  });

  it("a keyup with no keydown before it is no release", async () => {
    const w = await world();
    up(w, Keys.Space);
    down(w, Keys.Space);
    await frame(w);
    expect([rawKey(w, Keys.Space), w.read(jump)]).toEqual(["PJ-", "PT-"]);
  });
  it("two bindings: a tap of one while the other is held reads pressed and triggered, in both orders", async () => {
    const w = await world();
    down(w, "KeyB");
    await frame(w);
    const held = [w.read(dual), w.read(dualRev)];
    down(w, "KeyA");
    up(w, "KeyA");
    await frame(w);
    const tapped = [w.read(dual), w.read(dualRev)];
    await frame(w);
    expect([held, tapped, [w.read(dual), w.read(dualRev)]]).toEqual([
      ["PT-", "PT-"],
      ["PT-", "PT-"],
      ["P--", "P--"],
    ]);
  });

  it("two bindings: a tap of one while the other has been held for frames is pressed and triggered, not released", async () => {
    const w = await world();
    down(w, "KeyA");
    await frame(w);
    await frame(w);
    down(w, "KeyB");
    up(w, "KeyB");
    await frame(w);
    expect([w.read(dual), w.read(dualRev)]).toEqual(["PT-", "PT-"]);
  });

  it("A4 a tap made before a scene change is no press in the next scene (default and all)", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await world(mode);
      down(w, Keys.Space);
      mouse(w, "mousedown");
      up(w, Keys.Space);
      mouse(w, "mouseup");
      await w.scenes.replace(w.other);
      await frame(w);
      expect([mode, rawKey(w, Keys.Space), rawButton(w), w.read(jump)]).toEqual([
        mode,
        "---",
        "---",
        "---",
      ]);
    }
  });

  it("A4 a key down and not yet seen at a scene change is a press in the next scene, as before", async () => {
    const w = await world();
    down(w, Keys.Space);
    await w.scenes.replace(w.other);
    await frame(w);
    expect([rawKey(w, Keys.Space), w.read(jump)]).toEqual(["PJ-", "PT-"]);
  });

  it("A4 pause: a tap made before the modal is closed is no press in the scene that resumes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await world(mode);
      await w.scenes.push(w.modal);
      await frame(w);
      down(w, Keys.Space);
      up(w, Keys.Space);
      await w.scenes.back();
      await frame(w);
      expect([mode, rawKey(w, Keys.Space), w.read(jump)]).toEqual([mode, "---", "---"]);
    }
  });

  it('A4 "all": the press of a tap seen by this frame is gone after a scene change', async () => {
    const w = await world("all");
    const seen = await tapKey(w, Keys.Space, () => rawKey(w, Keys.Space));
    await w.scenes.replace(w.other);
    expect([seen, rawKey(w, Keys.Space), w.keyboard.getJustPressedKeys()]).toEqual([
      "-JR",
      "--R",
      [],
    ]);
  });

  it("AllOf: a tap of the key without the modifier gives nothing, with it gives a press", async () => {
    const w = await world();
    const without = await tapKey(w, "KeyS", () => w.read(save));
    down(w, "ControlLeft");
    await frame(w);
    const withCtrl = await tapKey(w, "KeyS", () => w.read(save));
    expect([without, withCtrl]).toEqual(["---", "-TR"]);
  });

  it("A4 lost focus: a key held through it gives no press at the OS repeat, and a new keydown does", async () => {
    const w = await world();
    down(w, Keys.Space);
    await frame(w);
    window.dispatchEvent(new Event("blur"));
    await frame(w);
    down(w, Keys.Space, true);
    await frame(w);
    const repeated = [rawKey(w, Keys.Space), w.read(jump)];
    down(w, Keys.Space);
    await frame(w);
    expect([repeated, rawKey(w, Keys.Space), w.read(jump)]).toEqual([["---", "---"], "PJ-", "PT-"]);
  });
});

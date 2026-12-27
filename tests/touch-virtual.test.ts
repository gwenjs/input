/**
 * Ticket #47, the virtual buttons: a tap on a virtual button is seen in the frame that follows it.
 * Real engine, real input plugin, DOM touch events on the button of its overlay.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  VirtualButton,
  VirtualControlsOverlay,
} from "../src/index.js";
import {
  A,
  blur,
  closeWorlds,
  frame,
  openWorld,
  read,
  touchEvent,
} from "./fixtures/touch-world.js";

const fire = defineAction("TvFire", { type: "button" });
const fireKey = defineAction("TvFireKey", { type: "button" });
const context = defineInputContext("tv", {
  priority: 0,
  bindings: [
    bind(fire, VirtualButton("fire")),
    bind(fireKey, VirtualButton("fire")),
    bind(fireKey, "KeyF"),
  ],
});
const options = { contexts: [context], buttons: ["fire"] };

const button = (): Element => {
  const el = document.getElementById("gwen-input-overlay")?.children[0];
  if (el === undefined) throw new Error("no virtual button");
  return el;
};
const press = (): boolean => button().dispatchEvent(touchEvent("touchstart", [A], [A]));
const release = (): boolean => button().dispatchEvent(touchEvent("touchend", [A], []));
const cancelled = (): boolean => button().dispatchEvent(touchEvent("touchcancel", [A], []));

afterEach(closeWorlds);

describe("a virtual button is seen by the game (#47)", () => {
  it("A4 a tap on a virtual button between two frames starts its action once", async () => {
    const w = await openWorld(options);
    press();
    release();
    await frame(w);
    const seen = [read(w, fire)];
    await frame(w);
    seen.push(read(w, fire));
    expect(seen).toEqual(["-TR", "---"]);
  });

  it("A4 a virtual button held for frames reads pressed, then released", async () => {
    const w = await openWorld(options);
    press();
    await frame(w);
    const seen = [read(w, fire)];
    await frame(w);
    seen.push(read(w, fire));
    release();
    await frame(w);
    seen.push(read(w, fire));
    expect(seen).toEqual(["PT-", "P--", "--R"]);
  });

  it("A4 a virtual button and a key bound to one action: each start counts once, as two keys do (#46)", async () => {
    const w = await openWorld(options);
    w.target.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
    const seen: string[] = [];
    await frame(w);
    seen.push(read(w, fireKey));
    press();
    release();
    await frame(w);
    seen.push(read(w, fireKey));
    await frame(w);
    seen.push(read(w, fireKey));
    expect(seen).toEqual(["PT-", "PT-", "P--"]);
  });

  it("A5 a finger cancelled on a virtual button before any frame saw it starts nothing", async () => {
    const w = await openWorld(options);
    press();
    cancelled();
    await frame(w);
    expect(read(w, fire)).toBe("---");
  });

  it("A5 a finger cancelled on a virtual button after a frame saw it is a release", async () => {
    const w = await openWorld(options);
    press();
    await frame(w);
    cancelled();
    await frame(w);
    expect(read(w, fire)).toBe("--R");
  });

  it("A5 a finger cancelled on a button does not take back a tap made just before in the same frame", async () => {
    const w = await openWorld(options);
    press();
    release();
    press();
    cancelled();
    await frame(w);
    const seen = [read(w, fire)];
    await frame(w);
    seen.push(read(w, fire));
    expect(seen).toEqual(["-TR", "---"]);
  });

  it("A6 a button that is down and that no frame has seen at a scene change is read by the next scene, as a key is", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ ...options, mode });
      press();
      await w.scenes.replace(w.other);
      await frame(w);
      const seen = [read(w, fire)];
      release();
      await frame(w);
      seen.push(read(w, fire));
      expect([mode, seen]).toEqual([mode, ["PT-", "--R"]]);
      await closeWorlds();
    }
  });

  it("A6 a lost focus between a tap and its frame gives no press", async () => {
    const w = await openWorld(options);
    press();
    release();
    blur();
    await frame(w);
    expect(read(w, fire)).toBe("---");
  });

  it("A6 a virtual button held through a lost focus is released, and a finger that comes back on it is a new press", async () => {
    const w = await openWorld(options);
    press();
    await frame(w);
    blur();
    await frame(w);
    const after = read(w, fire);
    press();
    await frame(w);
    expect([after, read(w, fire)]).toEqual(["--R", "PT-"]);
  });

  it("A6 a virtual control removed while a button is held is not held any more", async () => {
    const w = await openWorld(options);
    const { virtualControls } = w.handle.engine.inject("input");
    press();
    await frame(w);
    virtualControls?.detach();
    await frame(w);
    const gone = [read(w, fire), virtualControls?.isButtonPressed("fire")];
    virtualControls?.attach();
    press();
    await frame(w);
    expect([gone, read(w, fire)]).toEqual([["--R", false], "PT-"]);
  });

  it("A6 the overlay listens for a lost focus while it is attached, and stops at detach", () => {
    const added = vi.spyOn(window, "addEventListener");
    const removed = vi.spyOn(window, "removeEventListener");
    const overlay = new VirtualControlsOverlay(true);
    try {
      overlay.addButton({ id: "x", label: "x", position: { x: 10, y: 10 } });
      overlay.attach();
      overlay.detach();
      const on = added.mock.calls
        .filter(([type]) => type === "blur")
        .map(([, listener]) => listener);
      const off = removed.mock.calls
        .filter(([type]) => type === "blur")
        .map(([, listener]) => listener);
      expect({ on: on.length, allRemoved: on.every((listener) => off.includes(listener)) }).toEqual(
        {
          on: 1,
          allRemoved: true,
        },
      );
    } finally {
      overlay.detach();
      added.mockRestore();
      removed.mockRestore();
    }
  });

  it("A6 a tap waiting for its frame when the scene changes gives nothing, in both lock modes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ ...options, mode });
      press();
      release();
      await w.scenes.replace(w.other);
      await frame(w);
      expect([mode, read(w, fire)]).toEqual([mode, "---"]);
      await closeWorlds();
    }
  });

  it("A6 a button held across a scene change reads released until the finger lifts and comes back", async () => {
    const w = await openWorld(options);
    press();
    await frame(w);
    await w.scenes.replace(w.other);
    await frame(w);
    const held = read(w, fire);
    release();
    press();
    await frame(w);
    expect([held, read(w, fire)]).toEqual(["---", "PT-"]);
  });

  it("A6 pause: a tap made before the modal is closed gives nothing in the scene that resumes", async () => {
    for (const mode of ["actions", "all"] as const) {
      const w = await openWorld({ ...options, mode });
      await w.scenes.push(w.modal);
      await frame(w);
      press();
      release();
      await w.scenes.back();
      await frame(w);
      expect([mode, read(w, fire)]).toEqual([mode, "---"]);
      await closeWorlds();
    }
  });
});

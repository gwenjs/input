/**
 * Ticket #98, rule 1: a gesture, a joystick and a button on the screen that a higher context binds.
 * Real engine, real input plugin, DOM touch events.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  bind,
  defineAction,
  defineInputContext,
  TouchGesture,
  VirtualButton,
  VirtualJoystick,
} from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import {
  A,
  B,
  closeWorlds,
  end,
  frame,
  openWorld,
  read,
  start,
  touchEvent,
} from "./fixtures/touch-world.js";

const jump = defineAction("CtJump", { type: "button" });
const ok = defineAction("CtOk", { type: "button" });
const both = defineAction("CtBoth", { type: "button" });
const move = defineAction("CtMove", { type: "axis2d" });
const look = defineAction("CtLook", { type: "axis2d" });

const over = (game: BindingEntry[], menu: BindingEntry[]) => [
  defineInputContext("game", { priority: 0, bindings: game }),
  defineInputContext("menu", { priority: 10, bindings: menu }),
];
const control = (): Element => {
  const el = document.getElementById("gwen-input-overlay")?.children[0];
  if (el === undefined) throw new Error("no control on the screen");
  return el;
};

afterEach(closeWorlds);

describe("#98 a context takes what it binds on a touch screen", () => {
  it("a tap of one finger, and leaves the tap of two", async () => {
    const { Tap } = TouchGesture;
    const game = [bind(jump, Tap()), bind(both, Tap({ fingers: 2 }))];
    const w = await openWorld({ contexts: over(game, [bind(ok, Tap())]) });
    start(w, A);
    end(w, A);
    await frame(w);
    expect([read(w, jump), read(w, ok)]).toEqual(["---", "PT-"]);
    await frame(w);
    start(w, A, B);
    end(w, A, B);
    await frame(w);
    expect([read(w, both), read(w, ok)]).toEqual(["PT-", "---"]);
  });

  it("a button on the screen", async () => {
    const fire = VirtualButton("fire");
    const contexts = over([bind(jump, fire)], [bind(ok, fire)]);
    const w = await openWorld({ contexts, buttons: ["fire"] });
    control().dispatchEvent(touchEvent("touchstart", [A], [A]));
    await frame(w);
    expect([read(w, jump), read(w, ok)]).toEqual(["---", "PT-"]);
  });

  it("a joystick on the screen", async () => {
    const stick = VirtualJoystick("stick");
    const contexts = over([bind(move, stick)], [bind(look, stick)]);
    const w = await openWorld({ contexts, joysticks: ["stick"] });
    control().dispatchEvent(touchEvent("touchstart", [A], [A]));
    control().dispatchEvent(touchEvent("touchmove", [{ ...A, x: 500 }], [{ ...A, x: 500 }]));
    await frame(w);
    const player = w.handle.engine.inject("input").player(0);
    expect(player.action(look).value.x).toBeGreaterThan(0);
    expect(player.action(move).value).toEqual({ x: 0, y: 0 });
  });
});

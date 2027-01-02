/**
 * A key typed in a text field of the page is not for the game (#178). Real engine, real plugin, DOM
 * events on elements of the page.
 */
import { afterEach, describe, expect, it } from "vitest";
import { closeWorlds, frame, openWorld, type World } from "./fixtures/touch-world.js";

const added: Element[] = [];
afterEach(async () => {
  for (const element of added.splice(0)) element.remove();
  await closeWorlds();
});

/** Adds `html` to the page. Gives its element with the id `at`. */
function put(html: string): HTMLElement {
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.append(box);
  added.push(box);
  const at = box.querySelector("#at");
  if (!(at instanceof HTMLElement)) throw new Error(`no id "at" in ${html}`);
  return at;
}
const key = (on: EventTarget, type: string): boolean =>
  on.dispatchEvent(new KeyboardEvent(type, { code: "KeyW", bubbles: true, composed: true }));
/** `true` when the game reads the key as down in the next frame. */
async function down(w: World): Promise<boolean> {
  await frame(w);
  return w.handle.engine.inject("input").keyboard.isPressed("KeyW");
}

describe("a key typed in a text field is not for the game (#178)", () => {
  it.each([
    `<input id="at">`,
    `<input id="at" type="password">`,
    `<input id="at" type="number">`,
    `<textarea id="at"></textarea>`,
    `<select id="at"></select>`,
    `<div id="at" contenteditable>Name</div>`,
    `<div data-gwen-input="on"><input id="at"></div>`,
  ])("the game does not read a key typed in %s", async (html) => {
    const w = await openWorld({ target: window });
    key(put(html), "keydown");
    expect(await down(w)).toBe(false);
  });

  it.each([
    // After a click on a button, it keeps the focus: the hero must go on walking.
    `<button id="at">Shop</button>`,
    `<input id="at" type="checkbox">`,
    `<input id="at" type="range">`,
    `<input id="at" type="BUTTON">`,
    `<div id="at" contenteditable="false">Name</div>`,
    `<div contenteditable><div contenteditable="false"><button id="at">Shop</button></div></div>`,
    `<div data-gwen-input="off"><p id="at">Paused</p></div>`,
    `<input id="at" data-gwen-input="on">`,
  ])("the game reads a key pressed on %s", async (html) => {
    const w = await openWorld({ target: window });
    key(put(html), "keydown");
    expect(await down(w)).toBe(true);
  });

  it("a field in a web component keeps its keys", async () => {
    const w = await openWorld({ target: window });
    const shadow = put(`<div id="at"></div>`).attachShadow({ mode: "open" });
    key(shadow.appendChild(document.createElement("input")), "keydown");
    expect(await down(w)).toBe(false);
  });

  it("a key held in the game and released in a field is released, also when the field stops the event", async () => {
    const w = await openWorld({ target: window });
    const field = put(`<input id="at">`);
    field.addEventListener("keyup", (event) => event.stopPropagation());
    key(document.body, "keydown");
    const held = await down(w);
    key(field, "keyup");
    expect([held, await down(w)]).toEqual([true, false]);
  });

  it("a key held in the game and released beside its canvas is released", async () => {
    const canvas = put(`<canvas id="at"></canvas>`);
    const w = await openWorld({ target: canvas });
    key(canvas, "keydown");
    const held = await down(w);
    key(document.body, "keyup");
    expect([held, await down(w)]).toEqual([true, false]);
  });

  it("the plugin stopped, it listens to no key any more", async () => {
    const canvas = put(`<canvas id="at"></canvas>`);
    const w = await openWorld({ target: canvas });
    const { keyboard } = w.handle.engine.inject("input");
    key(canvas, "keydown");
    await frame(w);
    await w.handle.dispose();
    key(document.body, "keyup");
    keyboard.update();
    expect(keyboard.isPressed("KeyW")).toBe(true);
  });
});

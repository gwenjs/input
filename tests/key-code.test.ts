/**
 * Ticket #65, point 6: a string that is the name of a key and not its code (`"Q"`) is refused when
 * the context is registered, with the code to write. Real engine, real input plugin, DOM key events.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  AllOf,
  bind,
  Composite,
  Composite2D,
  defineAction,
  defineInputContext,
  GamepadStick,
  Keys,
  MouseButton,
  VirtualButton,
} from "../src/index.js";
import type { BindingEntry } from "../src/index.js";
import { closeWorlds, frame, openWorld, read } from "./fixtures/touch-world.js";

const left = defineAction("KcLeft", { type: "button" });
const move = defineAction("KcMove", { type: "axis2d" });
const zoom = defineAction("KcZoom", { type: "axis1d" });
const wasd = { up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D };

/** The message of the refusal of these bindings, `"registered"` when there is none. */
const refusal = (...bindings: BindingEntry[]): Promise<string> =>
  openWorld({ contexts: [defineInputContext("kc", { priority: 0, bindings })] }).then(
    () => "registered",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

afterEach(closeWorlds);

describe("a key bound by its name (#65)", () => {
  it('A6 bind(Left, "Q") is refused with the binding, the value and the code to write', async () => {
    const message = await refusal(bind(left, Keys.A), bind(left, "Q"));
    expect(message).toContain("CORE:PLUGIN_OPTIONS_INVALID");
    expect(message).toContain("contexts.kc.bindings.1");
    expect(message).toContain('a key code for the action "KcLeft": write "KeyQ"');
    expect(message).toContain('received "Q"');
  });

  it('A6 Composite2D({ left: "Q" }) and Composite are refused with the part, the value and the code', async () => {
    const seen = [
      await refusal(bind(move, Composite2D({ ...wasd, left: "Q" }))),
      await refusal(bind(zoom, Composite({ negative: "-", positive: "e" }))),
    ];
    expect(seen[0]).toContain("contexts.kc.bindings.0");
    expect(seen[0]).toContain('for the action "KcMove": write "KeyQ"');
    expect(seen[0]).toContain('received "Q" for left');
    expect(seen[1]).toContain('for the action "KcZoom": write "Minus"');
    expect(seen[1]).toContain('received "-" for negative');
    expect(seen[1]).toContain('for the action "KcZoom": write "KeyE"');
    expect(seen[1]).toContain('received "e" for positive');
  });

  it("a key of AllOf is checked too", async () => {
    const message = await refusal(bind(left, Keys.Z, { interactions: [AllOf("Control")] }));
    expect(message).toContain('for the action "KcLeft": write "ControlLeft"');
    expect(message).toContain('received "Control" for AllOf');
  });

  it("the names of event.key, and a code in the wrong case, give the code to write", async () => {
    const names = {
      a: "KeyA",
      "5": "Digit5",
      " ": "Space",
      "/": "Slash",
      Shift: "ShiftLeft",
      Ctrl: "ControlLeft",
      Alt: "AltLeft",
      Meta: "MetaLeft",
      Esc: "Escape",
      Return: "Enter",
      Up: "ArrowUp",
      left: "ArrowLeft",
      space: "Space",
      keyq: "KeyQ",
      arrowup: "ArrowUp",
      AltGraph: "AltRight",
      Command: "MetaLeft",
      Option: "AltLeft",
      Win: "MetaLeft",
      PgUp: "PageUp",
      Ins: "Insert",
      "+": "Equal",
      "?": "Slash",
      '"': "Quote",
      "|": "Backslash",
      "!": "Digit1",
      ")": "Digit0",
    };
    const seen: Record<string, string | undefined> = {};
    for (const name of Object.keys(names))
      seen[name] = /write "(\w+)"/.exec(await refusal(bind(left, name)))?.[1];
    expect(seen).toEqual(names);
  });

  it("a sign that is on no key of Keys is refused too: no code is one character", async () => {
    for (const sign of ["é", "€", "😀"]) {
      const message = await refusal(bind(left, sign));
      expect(message).toContain('for the action "KcLeft": write a code of Keys, such as Keys.Q');
      expect(message).toContain(`received "${sign}"`);
    }
  });

  it("an object with no _type, or one that is no string, is refused, and not read as a composite", async () => {
    for (const text of ["{}", '{ "_type": 5 }'])
      expect(await refusal(bind(left, JSON.parse(text)))).toContain(
        "expected a source, such as Keys.Space, received object",
      );
  });

  it("A6 a valid code that Keys does not list is accepted, and its key starts the action", async () => {
    const listed: readonly string[] = Object.values(Keys);
    const codes = ["IntlBackslash", "IntlRo", "NumpadParenLeft", "F24", "MediaPlayPause", "Jumpp"];
    const answers: string[] = [];
    for (const code of codes) {
      const bindings = [bind(left, code)];
      const w = await openWorld({
        contexts: [defineInputContext("kc", { priority: 0, bindings })],
      });
      w.target.dispatchEvent(new KeyboardEvent("keydown", { code }));
      await frame(w);
      answers.push(listed.includes(code) ? "listed" : read(w, left));
    }
    expect(answers).toEqual(codes.map(() => "PT-"));
  });

  it("every code of Keys, and the other sources, are accepted", async () => {
    const keys = Object.values(Keys).map((code) => bind(left, code));
    const chord = bind(left, Keys.Z, {
      interactions: [AllOf(Keys.ControlLeft, MouseButton.Right)],
    });
    const others = [bind(left, MouseButton.Left), bind(left, 7), bind(left, VirtualButton("Q"))];
    const axes = [bind(move, GamepadStick.Left), bind(move, Composite2D(wasd))];
    expect(await refusal(...keys, chord, ...others, ...axes)).toBe("registered");
  });
});

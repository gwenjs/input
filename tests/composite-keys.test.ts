/**
 * Ticket #163: a button action on a composite reads as the keys of the composite, each one on its own
 * binding. Scripts of keys and scene changes are played with both, and compared in each frame. The
 * differences that the guide tells are counted, so that no other one comes in.
 */
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import { describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import { bind, Composite, Composite2D, defineAction } from "../src/index.js";
import { defineInputContext, InputPlugin, Keys } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";

const jump = defineAction("CkJump", { type: "button" });
const sources = {
  sides: Composite({ negative: Keys.A, positive: Keys.D }),
  wasd: Composite2D({ up: Keys.W, down: Keys.S, left: Keys.A, right: Keys.D }),
};
type Source = keyof typeof sources;
const letters = {
  sides: ["a", "d"],
  wasd: ["a", "d", "w", "s"],
} as const;
const codes = { a: Keys.A, d: Keys.D, w: Keys.W, s: Keys.S };
type Key = keyof typeof codes;
const opposite = { a: "d", d: "a", w: "s", s: "w" } as const;
const moves = { a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] } as const;
const alone = {
  a: defineAction("CkA", { type: "button" }),
  d: defineAction("CkD", { type: "button" }),
  w: defineAction("CkW", { type: "button" }),
  s: defineAction("CkS", { type: "button" }),
};

/** What `Jump` reads in a frame, and what each key reads there on its own binding. */
interface Frame {
  readonly jump: string;
  readonly keys: ReadonlyMap<Key, string>;
  /** The scene changed since the last frame: what was pressed ended there, with no release. */
  readonly changed: boolean;
  /** What went down or up since the last frame. */
  readonly steps: string;
}

/** A small letter is a key that goes down, its capital the same one up, `.` a frame, `2` a new scene. */
async function play(source: Source, script: string, lock: true | "all" = true): Promise<Frame[]> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, scenes: true });
  try {
    const { engine } = handle;
    const eventTarget = new EventTarget();
    const keys = letters[source];
    const bindings = [
      bind(jump, sources[source]),
      ...keys.map((key) => bind(alone[key], codes[key])),
    ];
    const contexts = { game: defineInputContext("game", { priority: 0, bindings }) };
    const options = { contexts, defaultActiveContexts: ["game"], eventTarget };
    await engine.use(InputPlugin({ ...options, lockHeldOnSceneChange: lock }));
    await engine.startExternal();
    const scenes = ["CkFirst", "CkNext"].map((name) => defineScene(name, () => {}));
    await startScenes(engine, (r) => scenes.forEach((scene) => r.register(scene)), "CkFirst");
    const stack = engine.run(() => useScenes());
    const player = engine.inject("input").player(0);
    const frames: Frame[] = [];
    let changed = false;
    let steps = "";
    for (const step of script) {
      const key = keys.find((letter) => letter === step.toLowerCase());
      if (step === "2") {
        await stack.replace("CkNext");
        changed = true;
      } else if (key !== undefined) {
        const type = step === key ? "keydown" : "keyup";
        steps += key;
        eventTarget.dispatchEvent(new KeyboardEvent(type, { code: codes[key] }));
      } else {
        await engine.advance(1 / 60);
        const read = keys.map((each) => [each, readButton(player, alone[each])] as const);
        frames.push({ jump: readButton(player, jump), keys: new Map(read), changed, steps });
        changed = false;
        steps = "";
      }
    }
    return frames;
  } finally {
    await handle.dispose();
  }
}

/**
 * The frames where `Jump` is not the sum of its keys, by kind. `opposite`: two keys that are down give
 * 0. `order`: in one frame, a key went down and up beside its opposite key or another short press, and
 * the order can change what is read. Any other kind is a defect.
 */
function differences(frames: readonly Frame[]): Record<string, number> {
  const count: Record<string, number> = {};
  const add = (kind: string): void => void (count[kind] = (count[kind] ?? 0) + 1);
  let was = false;
  for (const { jump: read, keys, changed, steps } of frames) {
    was &&= !changed;
    const held = [...keys].filter(([, state]) => state.startsWith("P"));
    const short = [...keys].filter(([, state]) => state.endsWith("JR"));
    const sum = (axis: 0 | 1): number => held.reduce((all, [key]) => all + moves[key][axis], 0);
    const pressed = sum(0) !== 0 || sum(1) !== 0;
    if (!pressed && held.length > 0) add("opposite");
    const again = pressed ? held.every(([, state]) => state === "PJR") : short.length > 0;
    const starts = again ? pressed || !was : pressed && !was;
    const ends = again || (!pressed && was);
    const expected = `${pressed ? "P" : "-"}${starts ? "J" : "-"}${ends ? "R" : "-"}`;
    was = pressed;
    if (read === expected) continue;
    const isRead = (key: Key): boolean => (keys.get(key) ?? "---") !== "---";
    const twice = [...keys.keys()].filter((key) => steps.split(key).length > 2).length;
    const pair = [...keys.keys()].some((key) => isRead(key) && isRead(opposite[key]));
    // The order never changes where the keys end.
    const can = read[0] === expected[0] && (twice > 1 || (twice === 1 && pair));
    add(can ? "order" : `${read}, not ${expected}`);
  }
  return count;
}

describe("#163 a composite reads as its keys, each one on its own binding", () => {
  it.each<[string, Source, Record<string, number>, "all"?]>([
    // Held at the scene change: it waits, and another key acts.
    ["d.2.a.A...D.d.", "sides", {}],
    ["w.2.d...D.W.d.", "wasd", {}],
    ["d.w2..W.w.D.", "wasd", {}],
    ["d.2..aA..D.dD..", "sides", {}],
    ["w.2..aWA.dD.", "wasd", {}],
    ["w.2dD.W.dD.", "wasd", {}],
    // Two scenes, one after the other.
    ["ad.2.D.2.d.A.D.", "sides", { opposite: 1 }],
    // Two opposite keys are held, and one of them is let go or pressed again.
    ["ad.2.A..D.d.", "wasd", { opposite: 1 }],
    ["ad.2.Dd.A.", "sides", { opposite: 1 }],
    ["ad.2.AD.ad.A.", "sides", { opposite: 2 }],
    // A short press beside the opposite key, then two short presses.
    ["d.aA.a.A.D.", "sides", { opposite: 1, order: 1 }],
    ["w.2sW.aSAs.", "wasd", { order: 1 }],
    // Never two keys.
    ["d.D.a.2..A.aA.w.2W.w.", "wasd", {}],
    // With "all", the device waits too.
    ["ad.2.A..D.d.", "sides", { opposite: 1 }, "all"],
    ["w.2dD.W.dD.", "wasd", {}, "all"],
    ["d.a2..A.a.", "sides", {}, "all"],
  ])("%s on %s: %o", async (script, source, expected, lock) => {
    expect(differences(await play(source, script, lock))).toEqual(expected);
  });

  it("in 600 scripts of keys and scene changes", async () => {
    let seed = 163;
    const kinds = new Set<string>();
    for (let i = 0; i < 600; i += 1) {
      const source: Source = i % 2 === 0 ? "sides" : "wasd";
      const steps = [...letters[source], ".", ".", ".", "2"];
      const down = new Set<string>();
      let script = "";
      for (let step = 0; step < 14; step += 1) {
        seed = (seed * 48271) % 2147483647;
        const next = steps[seed % steps.length];
        script += down.delete(next) ? next.toUpperCase() : next;
        if (next !== "." && next !== "2" && script.endsWith(next)) down.add(next);
      }
      for (const kind of Object.keys(differences(await play(source, `${script}.`))))
        kinds.add(kind === "opposite" || kind === "order" ? kind : `${kind}: ${script}`);
    }
    expect([...kinds].sort()).toEqual(["opposite", "order"]);
  });
});

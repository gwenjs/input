/**
 * Ticket #163: a button action on a composite reads as the keys of the composite, each one on its own
 * binding. Scripts of keys, scene changes and contexts are played with both, and compared in each
 * frame. The differences that the guide tells are counted, so that no other one comes in.
 */
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import { describe, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import { bind, Composite, Composite2D, defineAction } from "../src/index.js";
import { defineInputContext, InputPlugin, Keys } from "../src/index.js";
import { readButton } from "./fixtures/levels-world.js";

const jump = defineAction("CkJump", { type: "button" });
const ok = defineAction("CkOk", { type: "button" });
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
  /** The menu, that has A, opened since the last frame. */
  readonly menu: boolean;
}

/**
 * A small letter is a key that goes down, its capital the same one up, `.` a frame, `2` a new scene.
 * `m` opens a menu that has A and `g` the game, their capital closes them. `r` gives new objects to
 * the bindings, with `rebind()`.
 */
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
    const contexts = {
      game: defineInputContext("game", { priority: 0, bindings }),
      menu: defineInputContext("menu", { priority: 10, bindings: [bind(ok, Keys.A)] }),
    };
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
    let menu = false;
    const names: Record<string, string> = { g: "game", m: "menu" };
    for (const step of script) {
      const key = keys.find((letter) => letter === step.toLowerCase());
      const name = names[step.toLowerCase()];
      if (step === "2") {
        await stack.replace("CkNext");
        changed = true;
      } else if (name !== undefined) {
        const opens = step === step.toLowerCase();
        player[opens ? "activateContext" : "deactivateContext"](name);
        menu ||= step === "m";
        // What was pressed ended there, with no release.
        changed ||= name === "game";
      } else if (step === "r") {
        player.rebind(jump, 0, { ...sources[source] });
        for (const each of keys) player.rebind(alone[each], 0, codes[each]);
        changed = true;
      } else if (key !== undefined) {
        const type = step === key ? "keydown" : "keyup";
        steps += key;
        eventTarget.dispatchEvent(new KeyboardEvent(type, { code: codes[key] }));
      } else {
        await engine.advance(1 / 60);
        const read = keys.map((each) => [each, readButton(player, alone[each])] as const);
        frames.push({ jump: readButton(player, jump), keys: new Map(read), changed, steps, menu });
        changed = false;
        menu = false;
        steps = "";
      }
    }
    return frames;
  } finally {
    await handle.dispose();
  }
}

/** What a composite gives with `keys` down: two opposite ones give 0. */
const isPress = (keys: readonly Key[]): boolean =>
  ([0, 1] as const).some((axis) => keys.reduce((all, key) => all + moves[key][axis], 0) !== 0);

/**
 * The frames where `Jump` is not the sum of its keys, by kind. `opposite`: two keys that are down give
 * 0. `menu`: they gave 0, the menu took one, and the other one waits until it is released. `order`: in one frame, a key went down and up beside its opposite key or another short press, and
 * the order can change what is read. Any other kind is a defect.
 */
function differences(frames: readonly Frame[]): Record<string, number> {
  const count: Record<string, number> = {};
  const add = (kind: string): void => void (count[kind] = (count[kind] ?? 0) + 1);
  let was = false;
  let last: readonly Key[] = [];
  const waits = new Set<Key>();
  for (const { jump: read, keys, changed, steps, menu } of frames) {
    was &&= !changed;
    const down = [...keys].filter(([, state]) => state.startsWith("P"));
    for (const key of waits) if (keys.get(key) !== "P--") waits.delete(key);
    const left = last.filter((key) => key !== "a");
    if (menu && !isPress(last) && isPress(left) && keys.get("d") === "P--") waits.add("d");
    if (waits.size > 0) add("menu");
    const held = down.filter(([key]) => !waits.has(key));
    last = held.map(([key]) => key);
    const short = [...keys].filter(([, state]) => state.endsWith("JR"));
    const pressed = isPress(last);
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

  it.each<[string, Source, Record<string, number>]>([
    // The context opens, or the bindings are new: the same rule as at a scene change.
    ["G.dw.g.Dd.W.D.", "wasd", {}],
    ["d.r.a.A.D.d.", "sides", {}],
    // The menu gives A back: it waits, and D acts.
    ["ma.M.d..A.D.", "sides", {}],
    // The menu takes A from A and D: D waits.
    ["ad.m.w.W.D.d.", "wasd", { opposite: 1, menu: 3 }],
  ])("%s on %s: %o", async (script, source, expected) => {
    expect(differences(await play(source, script))).toEqual(expected);
  });

  it.each([
    ["keys and scene changes", "2", ["opposite", "order"]],
    [
      "keys, scene changes, a menu, a context and new bindings",
      "2mgr",
      ["menu", "opposite", "order"],
    ],
  ])("in 600 scripts of %s", async (_, others, expected) => {
    let seed = 163;
    const kinds = new Set<string>();
    for (let i = 0; i < 600; i += 1) {
      const source: Source = i % 2 === 0 ? "sides" : "wasd";
      const steps = [...letters[source], ".", ".", ".", ...others];
      const down = new Set<string>(others.includes("g") ? ["g"] : []);
      let script = "";
      for (let step = 0; step < 14; step += 1) {
        seed = (seed * 48271) % 2147483647;
        const next = steps[seed % steps.length];
        const isHeld = !".2r".includes(next);
        script += down.delete(next) ? next.toUpperCase() : next;
        if (isHeld && script.endsWith(next)) down.add(next);
      }
      for (const kind of Object.keys(differences(await play(source, `${script}.`))))
        kinds.add(["menu", "opposite", "order"].includes(kind) ? kind : `${kind}: ${script}`);
    }
    expect([...kinds].sort()).toEqual(expected);
  });
});

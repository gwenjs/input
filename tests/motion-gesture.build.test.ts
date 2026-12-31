// Ticket #65, point 3: a game that binds a motion gesture keeps the gyroscope and the gestures in
// its build, and no other game carries the gestures. Real builds.
import type { Plugin } from "vite";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp, removeFolders, writeApp, type App } from "./fixtures/app.js";

afterAll(removeFolders);

const FEATURES = ["inputGamepad", "inputTouch", "inputGyro", "inputMotion", "inputVirtual"];
/** Text that only the code of the device, then of the gestures and of their messages, holds. */
const DEVICE = "deviceorientation";
const GESTURES = /screen\??\.orientation|MotionGesture/;

function isFlagsApi(value: unknown): value is { flags(env: string): ReadonlyMap<string, boolean> } {
  return typeof value === "object" && value !== null && "flags" in value;
}

async function built(app: App) {
  let on: string[] = [];
  let features: Plugin | undefined;
  const probe: Plugin = {
    name: "fixture:read-features",
    configResolved(config) {
      features = config.plugins.find((plugin) => plugin.name === "gwen:features");
    },
    closeBundle() {
      const api: unknown = features?.api;
      if (isFlagsApi(api)) on = FEATURES.filter((name) => api.flags("client").get(name));
    },
  };
  const code = await buildApp(writeApp(app), "production", [probe]);
  return { on, device: code.includes(DEVICE), gestures: GESTURES.test(code) };
}

/** A game whose code uses `name` of the package, in `body`. */
const uses = (names: string, body: string): App => ({
  modules: "input()",
  imports: `import { ${names} } from "@gwenjs/input";`,
  body,
});

describe("a motion gesture in a real build (#65)", { timeout: 120_000 }, () => {
  it.each([
    ["Shake", "MotionGesture.Shake()"],
    ["Tilt", `MotionGesture.Tilt({ axis: "roll", degrees: 30 })`],
  ])(
    "a game that uses only MotionGesture.%s keeps the device and the gestures",
    async (_, source) => {
      const body = `bind(defineAction("Act", { type: "button" }), ${source});`;
      expect(await built(uses("bind, defineAction, MotionGesture", body))).toEqual({
        on: ["inputGyro", "inputMotion"],
        device: true,
        gestures: true,
      });
    },
  );

  it("a gesture bound in gwen.config.ts keeps them too", async () => {
    const config = `import { bind, defineAction, defineInputContext, MotionGesture } from "@gwenjs/input";
const Act = defineAction("Act", { type: "button" });
const moves = defineInputContext("moves", { priority: 0, bindings: [bind(Act, MotionGesture.Shake())] });
`;
    const game = uses("useKeyboard", "useKeyboard();");
    expect(await built({ ...game, config, modules: "input({ contexts: { moves } })" })).toEqual({
      on: ["inputGyro", "inputMotion"],
      device: true,
      gestures: true,
    });
  });

  it("a game that reads the gyroscope with no gesture carries no code of the gestures", async () => {
    expect(await built(uses("useGyroscope", "useGyroscope();"))).toEqual({
      on: ["inputGyro"],
      device: true,
      gestures: false,
    });
  });

  it("a game with a gesture and the gyroscope keeps both", async () => {
    const body = `useGyroscope(); bind(defineAction("Act", { type: "button" }), MotionGesture.Shake());`;
    expect(await built(uses("bind, defineAction, MotionGesture, useGyroscope", body))).toEqual({
      on: ["inputGyro", "inputMotion"],
      device: true,
      gestures: true,
    });
  });

  it("a gesture used in the code while its flag is forced off stops the build", async () => {
    const body = `bind(defineAction("Act", { type: "button" }), MotionGesture.Shake());`;
    const game = uses("bind, defineAction, MotionGesture", body);
    await expect(built({ ...game, more: "features: { inputMotion: false }," })).rejects.toThrow(
      /uses `MotionGesture` of @gwenjs\/input, but features\.inputMotion is false/,
    );
  });

  it("a game with neither carries no code of both", async () => {
    expect(await built(uses("useKeyboard", "useKeyboard();"))).toEqual({
      on: [],
      device: false,
      gestures: false,
    });
  });
});

import { describe, expect, it } from "vitest";
import { InputPlugin } from "../src/index.js";

const ALLOWED = new Set([
  "name",
  "requires",
  "provides",
  "validateOptions",
  "extensionApi",
  "setup",
  "teardown",
  "onError",
  "hot",
]);

describe("plugin shape", () => {
  it("InputPlugin returns only keys of the plugin contract", () => {
    const keys = Object.keys(InputPlugin({ eventTarget: new EventTarget() }));
    expect(keys.filter((key) => !ALLOWED.has(key))).toEqual([]);
  });

  it("InputPlugin declares no lifecycle method the engine never calls", () => {
    const plugin: Record<string, unknown> = { ...InputPlugin({ eventTarget: new EventTarget() }) };
    for (const key of [
      "onBeforeUpdate",
      "onUpdate",
      "onAfterUpdate",
      "onRender",
      "onStart",
      "onStop",
      "onDestroy",
    ]) {
      expect(key in plugin, key).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import { InputHooks } from "../src/index.js";
import packageJson from "../package.json";

const NAMES = [
  "input:bindingChanged",
  "input:contextActivated",
  "input:contextDeactivated",
  "input:deviceChanged",
  "input:recordingState",
];

describe("InputHooks", () => {
  it("is a defineHooks value that declares the five input hooks and nothing else", () => {
    expect(typeof InputHooks, "InputHooks is exported as a value").toBe("object");
    expect(Object.keys(InputHooks).sort()).toEqual(NAMES);
  });

  it("holds a function for every name, so a listener is typed by its signature", () => {
    expect(typeof InputHooks, "InputHooks is exported as a value").toBe("object");
    for (const name of NAMES) {
      expect(typeof Reflect.get(InputHooks, name), name).toBe("function");
    }
  });

  it("stays inside the namespace that package.json declares", () => {
    const namespace = packageJson.gwen?.hookNamespace;
    expect(namespace, "gwen.hookNamespace").toBe("input");
    expect(typeof InputHooks, "InputHooks is exported as a value").toBe("object");
    for (const name of Object.keys(InputHooks)) {
      expect(name.startsWith(`${namespace}:`), name).toBe(true);
    }
  });
});

import { describe, it, expect, afterEach } from "vitest";
import { DevOverlay } from "../src/debug/dev-overlay.js";
import type { InputDebugAPI, InputDebugSnapshot } from "../src/debug/debug-api.js";
import type { NormalizedDevOverlayConfig } from "../src/plugin/config.js";

function makeConfig(
  overrides: Partial<NormalizedDevOverlayConfig> = {},
): NormalizedDevOverlayConfig {
  return {
    position: "top-left",
    showDevices: true,
    showContexts: true,
    showActions: true,
    showRecording: true,
    opacity: 0.8,
    player: 0,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<InputDebugSnapshot> = {}): InputDebugSnapshot {
  return {
    timestamp: Date.now(),
    frame: 0,
    players: [
      {
        index: 0,
        device: { type: "keyboard+mouse", slot: 0 },
        activeContexts: ["gameplay"],
        actions: [
          {
            name: "jump",
            type: "button",
            value: true,
            isJustTriggered: true,
            isJustReleased: false,
            holdTime: 0,
          },
          {
            name: "move",
            type: "axis2d",
            value: { x: 0.5, y: -0.5 },
            isJustTriggered: false,
            isJustReleased: false,
          },
          {
            name: "throttle",
            type: "axis1d",
            value: 0.8,
            isJustTriggered: false,
            isJustReleased: false,
          },
          {
            name: "idle",
            type: "button",
            value: false,
            isJustTriggered: false,
            isJustReleased: false,
            holdTime: 0,
          },
        ],
        recording: { state: "idle", frame: 0, totalFrames: 0 },
      },
    ],
    devices: {
      keyboard: true,
      mouse: true,
      gamepads: [false, false, false, false],
      touch: false,
      gyro: false,
    },
    ...overrides,
  };
}

/** A debug API of which the test sends the frames. The overlay reads `onFrame()` only. */
function makeDebugAPI() {
  const listeners = new Set<(snap: InputDebugSnapshot) => void>();
  const refused = (): never => {
    throw new Error("the overlay reads onFrame() only");
  };
  const api: InputDebugAPI = {
    getSnapshot: refused,
    getActionHistory: refused,
    getBindingMap: refused,
    onActionTriggered: refused,
    onContextChanged: refused,
    onBindingChanged: refused,
    onDeviceChanged: refused,
    onRecordingStateChanged: refused,
    onFrame: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  const send = (snap: InputDebugSnapshot): void => {
    expect(listeners.size, "the overlay listens to the frames").toBe(1);
    for (const listener of listeners) listener(snap);
  };
  return { api, listeners, send };
}

/** The panel that `attach()` adds to the page. */
function panel(): HTMLElement {
  const el = document.getElementById("gwen-input-debug");
  if (el === null) throw new Error("the overlay is not in the page");
  return el;
}

describe("DevOverlay", () => {
  afterEach(() => {
    // Remove any overlay elements
    document.getElementById("gwen-input-debug")?.remove();
  });

  it("attaches to document.body", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();

    expect(document.getElementById("gwen-input-debug")).not.toBeNull();
  });

  it("detaches from document.body", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    overlay.detach();

    expect(document.getElementById("gwen-input-debug")).toBeNull();
  });

  it("is safe to detach multiple times", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    overlay.detach();
    overlay.detach(); // should not throw
  });

  it("subscribes to onFrame when attached, until it is detached", () => {
    const { api, listeners } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    expect(listeners.size).toBe(1);

    overlay.detach();
    expect(listeners.size).toBe(0);
  });

  it("renders snapshot on frame", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();

    const el = panel();
    const snap = makeSnapshot();

    // Trigger frame callback
    send(snap);

    expect(el.innerHTML).toContain("jump");
  });

  it("renders frame number", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();

    const snap = makeSnapshot({ frame: 42 });
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("42");
  });

  it("shows device status when showDevices=true", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showDevices: true }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("kbd");
  });

  it("hides device status when showDevices=false", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showDevices: false }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    expect(el.innerHTML).not.toContain("kbd");
  });

  it("shows active contexts when showContexts=true", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showContexts: true }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("gameplay");
  });

  it("shows (none) when no active contexts", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showContexts: true }));

    overlay.attach();
    const snap = makeSnapshot();
    snap.players[0].activeContexts = [];
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("(none)");
  });

  it("shows active actions when showActions=true", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showActions: true }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("jump");
    expect(el.innerHTML).toContain("move");
  });

  it("shows (none active) when no active actions", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showActions: true }));

    overlay.attach();
    const snap = makeSnapshot();
    snap.players[0].actions = [
      {
        name: "jump",
        type: "button",
        value: false,
        isJustTriggered: false,
        isJustReleased: false,
        holdTime: 0,
      },
    ];
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("(none active)");
  });

  it("shows recording state when showRecording=true", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showRecording: true }));

    overlay.attach();
    const snap = makeSnapshot();
    snap.players[0].recording = { state: "recording", frame: 5, totalFrames: 10 };
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("recording");
  });

  it("shows playing state in recording section", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showRecording: true }));

    overlay.attach();
    const snap = makeSnapshot();
    snap.players[0].recording = { state: "playing", frame: 3, totalFrames: 20 };
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("playing");
  });

  it("shows isJustTriggered indicator", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    const snap = makeSnapshot();
    // jump is isJustTriggered=true
    send(snap);

    const el = panel();
    // Should show ▲ for triggered
    expect(el.innerHTML).toContain("▲");
  });

  it("shows isJustReleased indicator", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    const snap = makeSnapshot();
    snap.players[0].actions[0] = {
      name: "jump",
      type: "button",
      value: true,
      isJustTriggered: false,
      isJustReleased: true,
      holdTime: 100,
    };
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("▼");
  });

  it("handles player out of snapshot range", () => {
    const { api, send } = makeDebugAPI();
    // Player index 99 doesn't exist in snapshot
    const overlay = new DevOverlay(api, makeConfig({ player: 99 }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap); // should not throw, playerSnap is undefined

    const el = panel();
    expect(el.innerHTML).toContain("frame");
  });

  it("uses top-right position when configured", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ position: "top-right" }));

    overlay.attach();

    const el = panel();
    expect(el.getAttribute("style")).toContain("right:8px");
  });

  it("uses bottom-left position when configured", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ position: "bottom-left" }));

    overlay.attach();

    const el = panel();
    expect(el.getAttribute("style")).toContain("bottom:8px");
  });

  it("uses bottom-right position when configured", () => {
    const { api } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ position: "bottom-right" }));

    overlay.attach();

    const el = panel();
    expect(el.getAttribute("style")).toContain("bottom:8px");
    expect(el.getAttribute("style")).toContain("right:8px");
  });

  it("filters axis2d actions with x=0 and y!=0 (OR short-circuit)", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();

    const snap = makeSnapshot({
      players: [
        {
          index: 0,
          device: { type: "keyboard+mouse", slot: 0 },
          activeContexts: ["gameplay"],
          actions: [
            {
              name: "move",
              type: "axis2d",
              value: { x: 0, y: 0.5 },
              isJustTriggered: false,
              isJustReleased: false,
            },
          ],
          recording: { state: "idle", frame: 0, totalFrames: 0 },
        },
      ],
    });
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("move");
  });

  it("skips action section when showActions is false", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showActions: false }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    // The "─ P0 actions ─" section should not be present
    expect(el.innerHTML).not.toContain("actions");
  });

  it("skips recording section when showRecording is false", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig({ showRecording: false }));

    overlay.attach();
    const snap = makeSnapshot();
    send(snap);

    const el = panel();
    // The "─ recording ─" section should not be present
    expect(el.innerHTML).not.toContain("recording");
  });

  it("shows connected gamepad in device display (covers GP✓ branch)", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    const snap = makeSnapshot({
      devices: {
        keyboard: false,
        mouse: false,
        gamepads: [true, false, false, false], // GP0 connected
        touch: true,
        gyro: true,
      },
    });
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("GP0✓");
    expect(el.innerHTML).toContain("✗"); // keyboard or mouse not connected
  });

  it("shows contexts as (none) when no active contexts", () => {
    const { api, send } = makeDebugAPI();
    const overlay = new DevOverlay(api, makeConfig());

    overlay.attach();
    const snap = makeSnapshot({
      players: [
        {
          index: 0,
          device: { type: "keyboard+mouse", slot: 0 },
          activeContexts: [], // empty → shows '(none)'
          actions: [],
          recording: { state: "idle", frame: 0, totalFrames: 0 },
        },
      ],
    });
    send(snap);

    const el = panel();
    expect(el.innerHTML).toContain("(none)");
  });
});

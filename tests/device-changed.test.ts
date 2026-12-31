/**
 * Ticket #122: `input:deviceChanged` says which player has the gamepad. Real engine, real plugin, and
 * the events that the browser sends to the window.
 */
import { afterEach, describe, expect, it } from "vitest";
import { closeWorlds, openWorld } from "./fixtures/touch-world.js";
import { makePad } from "./fixtures/pad.js";

type Seen = readonly unknown[];
const send = (event: "connected" | "disconnected", slot: number): void => {
  const told = Object.assign(new Event(`gamepad${event}`), { gamepad: makePad(slot) });
  window.dispatchEvent(told);
};
/** A game with `players` players, and what a listener of the hook was given. */
async function open(players: number) {
  const { handle } = await openWorld({ config: { players } });
  const seen: Seen[] = [];
  handle.engine.hooks.hook("input:deviceChanged", (...told) => void seen.push(told));
  return { handle, seen, input: handle.engine.inject("input") };
}

afterEach(closeWorlds);

describe("#122 input:deviceChanged gives the player of the gamepad", () => {
  it("when it disconnects and when it connects again, once for each event", async () => {
    const { seen } = await open(1);
    send("disconnected", 0);
    send("connected", 0);
    expect(seen).toEqual([
      ["gamepad", "disconnected", 0, 0],
      ["gamepad", "connected", 0, 0],
    ]);
  });

  it("each event gives the right one of four players", async () => {
    const { seen } = await open(4);
    for (const slot of [2, 0, 1]) send("disconnected", slot);
    expect(seen.map(([, , slot, player]) => [slot, player])).toEqual([
      [2, 3],
      [0, 1],
      [1, 2],
    ]);
  });

  it("a gamepad that no player has is given with no player", async () => {
    const { seen } = await open(2);
    send("disconnected", 1);
    send("disconnected", 0);
    expect(seen).toEqual([
      ["gamepad", "disconnected", 1, undefined],
      ["gamepad", "disconnected", 0, 1],
    ]);
  });

  it("the player is the one of the moment, after assignDevice()", async () => {
    const { seen, input } = await open(2);
    input.player(1).assignDevice("keyboard+mouse");
    send("disconnected", 0);
    input.player(1).assignDevice("gamepad", 0);
    send("connected", 0);
    expect(seen.map(([, event, , player]) => [event, player])).toEqual([
      ["disconnected", 0],
      ["connected", 1],
    ]);
  });

  it("two engines: each one gives its own player", async () => {
    const [one, two] = [await open(1), await open(2)];
    send("disconnected", 0);
    expect([one.seen, two.seen]).toEqual([
      [["gamepad", "disconnected", 0, 0]],
      [["gamepad", "disconnected", 0, 1]],
    ]);
  });

  it("gives nothing after the stop of the engine", async () => {
    const { handle, seen } = await open(1);
    send("disconnected", 0);
    await handle.engine.stop();
    send("connected", 0);
    expect(seen).toEqual([["gamepad", "disconnected", 0, 0]]);
  });
});

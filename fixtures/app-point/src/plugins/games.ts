import { createEngine } from "@gwenjs/core";
import { defineSystem, onUpdate } from "@gwenjs/core/system";
import * as glue from "@gwenjs/core/wasm/light/factory";
import { InputPlugin, usePointer } from "@gwenjs/input";
import { definePlugin } from "@gwenjs/kit/plugin";
import { RenderHostPlugin, ScreenPlugin, StaticSizeProvider } from "@gwenjs/renderer-core";
import { surface } from "../surface";

/** What a game read of its pointer: the last point, and the sum of its moves. */
interface Read {
  type: string;
  point: [number, number];
  moved: [number, number];
}
declare global {
  interface Window {
    /** Starts a game on the element `id`. Without `size`, it has the size of the element. */
    openGame?: (id: string, size?: readonly [number, number]) => Promise<void>;
    /** What each game read, by the id of its element. */
    games?: Record<string, Read>;
  }
}

const reader = (read: Read) =>
  defineSystem("Reader", () => {
    onUpdate(() => {
      const { type, position, delta } = usePointer();
      read.type = type;
      read.point = [position.x, position.y];
      read.moved = [read.moved[0] + delta.x, read.moved[1] + delta.y];
    });
  });

async function openGame(id: string, size?: readonly [number, number]): Promise<void> {
  const container = document.getElementById(id);
  if (container === null) throw new Error(`no element ${id}`);
  const engine = await createEngine({ glue });
  await engine.use(RenderHostPlugin({ container }));
  await engine.use(ScreenPlugin());
  if (size !== undefined) {
    const [width, height] = size;
    engine.provide("screenSizeProvider", StaticSizeProvider({ width, height }));
  }
  engine.inject("layerManager").register(surface());
  await engine.use(InputPlugin());
  const read: Read = { type: "", point: [0, 0], moved: [0, 0] };
  await engine.use(reader(read)());
  await engine.start();
  window.games = { ...window.games, [id]: read };
}

export default definePlugin(() => ({
  name: "fixture:games",
  setup() {
    window.openGame = openGame;
  },
}));

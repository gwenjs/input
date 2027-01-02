import { createEngine } from "@gwenjs/core";
import { defineSystem, onUpdate } from "@gwenjs/core/system";
import * as glue from "@gwenjs/core/wasm/light/factory";
import {
  bind,
  defineAction,
  defineInputContext,
  InputPlugin,
  MouseButton,
  useMouse,
  usePointer,
} from "@gwenjs/input";
import { definePlugin } from "@gwenjs/kit/plugin";
import { RenderHostPlugin, ScreenPlugin, StaticSizeProvider } from "@gwenjs/renderer-core";
import { surface } from "../surface";

/** What a game read of its pointer: the last point, and the sum of its moves. */
interface Read {
  type: string;
  point: [number, number];
  moved: [number, number];
  /** Where the left button was last pressed. */
  pressed: [number, number];
}
/** The input of a game. */
interface Options {
  /** An action has the right button. */
  right?: boolean;
  contextMenu?: boolean;
  /** The id of a canvas of the page, which the positions then start from. */
  canvas?: string;
}
const Order = defineAction("Order", { type: "button" });
const orders = defineInputContext("orders", {
  priority: 0,
  bindings: [bind(Order, MouseButton.Right)],
});
declare global {
  interface Window {
    /** Starts a game on the element `id`. Without `size`, it has the size of the element. */
    openGame?: (id: string, size?: readonly [number, number], options?: Options) => Promise<void>;
    /** What each game read, by the id of its element. */
    games?: Record<string, Read>;
  }
}

const reader = (read: Read) =>
  defineSystem("Reader", () => {
    onUpdate(() => {
      const { type, position, delta } = usePointer();
      const pressed = useMouse().getPressPosition(MouseButton.Left);
      read.pressed = [pressed.x, pressed.y];
      read.type = type;
      read.point = [position.x, position.y];
      read.moved = [read.moved[0] + delta.x, read.moved[1] + delta.y];
    });
  });

async function openGame(
  id: string,
  size?: readonly [number, number],
  { right = false, contextMenu, canvas }: Options = {},
): Promise<void> {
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
  const own = canvas === undefined ? null : document.getElementById(canvas);
  await engine.use(
    InputPlugin({
      contexts: right ? { orders } : {},
      mouse: { contextMenu },
      canvas: own instanceof HTMLCanvasElement ? own : undefined,
    }),
  );
  const read: Read = { type: "", point: [0, 0], moved: [0, 0], pressed: [0, 0] };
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

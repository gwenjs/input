import input from "@gwenjs/input/module";
import { keys, pads } from "./src/controls";

// The devices are named here only: the game code reads its actions and names no device (#58).
export default {
  modules: [
    input({
      contexts: { keys, pads },
      touch: {
        forceVirtualControls: true,
        virtualButtons: [{ id: "fire", label: "F", position: { x: 80, y: 80 } }],
      },
    }),
  ],
};

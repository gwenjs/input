import input from "@gwenjs/input/module";
import { Gameplay } from "./src/actions";

export default {
  modules: [
    input({
      contexts: [Gameplay],
      defaultActiveContexts: ["gameplay"],
      // Shown on a touch screen only: a desktop run has no overlay.
      touch: { virtualButtons: [{ id: "fire", label: "F", position: { x: 80, y: 80 } }] },
    }),
  ],
};

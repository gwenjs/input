import input from "@gwenjs/input/module";
import { Gameplay } from "./src/actions";

// Unset, the game writes no rate and gets the defaults. The e2e suite also builds it with one.
const physicsHz = process.env.FIXTURE_PHYSICS_HZ;

export default {
  ...(physicsHz === undefined ? {} : { engine: { physicsHz: Number(physicsHz) } }),
  modules: [
    input({
      contexts: { gameplay: Gameplay },
      defaultActiveContexts: ["gameplay"],
      // Shown on a touch screen only: a desktop run has no overlay.
      touch: {
        virtualButtons: [{ id: "fire", label: "F", position: { x: 80, y: 80 } }],
        virtualJoysticks: [{ id: "stick", side: "custom", size: 120, position: { x: 10, y: 70 } }],
      },
    }),
  ],
};

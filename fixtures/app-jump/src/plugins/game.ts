import { definePlugin } from "@gwenjs/kit/plugin";
import { Game } from "../systems/game";

export default definePlugin(() => ({
  name: "fixture:game",
  setup: (engine) => engine.use(Game()),
}));

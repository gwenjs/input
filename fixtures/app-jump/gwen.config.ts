import input from "@gwenjs/input/module";
import { Gameplay } from "./src/actions";

export default {
  modules: [input({ contexts: [Gameplay], defaultActiveContexts: ["gameplay"] })],
};

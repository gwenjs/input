// Ticket #122: the hook gives the player, and the option that nothing called is gone.
import type { InferHooks } from "@gwenjs/schema";
import { expectTypeOf } from "vitest";
import type { InputHooks, InputPluginConfig } from "../../src/index.js";

type Told = Parameters<InferHooks<typeof InputHooks>["input:deviceChanged"]>;
expectTypeOf<Told["length"]>().toEqualTypeOf<4>();
expectTypeOf<Told[3]>().toEqualTypeOf<number | undefined>();
expectTypeOf<InputPluginConfig>().not.toHaveProperty("onGamepadDisconnected");

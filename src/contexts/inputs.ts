/** Which inputs a binding reads (#98). Two bindings share an input when they have one name here. */
import type { BindingEntry, BindingSource } from "./binding.js";

export const inputsOf = (_source: BindingSource): string[] => [];
export const conditionInputs = (_entry: BindingEntry): string[] => [];
export const isConditional = (_entry: BindingEntry): boolean => false;

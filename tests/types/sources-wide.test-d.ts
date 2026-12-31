// A source whose type a game knows only in part (#86): any value, one of several, none.
import { expectTypeOf, test } from "vitest";
import { bind, defineAction, GyroAxis, MotionGesture, TouchGesture } from "../../src/index.js";
import type { BindingEntry, BindingSource, GestureSource } from "../../src/index.js";

/** What `JSON.parse()` gives: a value of any type. */
type Parsed = ReturnType<typeof JSON.parse>;
const Fire = defineAction("Fire", { type: "button" });
const Zoom = defineAction("Zoom", { type: "axis1d" });
const Move = defineAction("Move", { type: "axis2d" });

test("a value of any type is a source, and a source is not any value", () => {
  const read = (saved: Parsed) => [bind(Fire, saved), bind(Zoom, saved), bind(Move, saved)];
  expectTypeOf(read).returns.toEqualTypeOf<BindingEntry[]>();
  expectTypeOf<BindingSource>().not.toBeAny();
  expectTypeOf<GestureSource>().not.toBeAny();
  expectTypeOf<GestureSource["_type"]>().not.toBeAny();
});

test("one source of several is accepted", () => {
  const two = (on: boolean) => (on ? TouchGesture.Tap() : MotionGesture.Shake());
  expectTypeOf(two).returns.toExtend<GestureSource>();
  const read = (gesture: GestureSource, source: BindingSource, on: boolean) => [
    bind(Fire, two(on)),
    bind(Fire, gesture),
    bind(Fire, source),
    bind(Zoom, gesture),
    bind(Zoom, source),
    bind(Move, source),
    bind(Zoom, on ? GyroAxis.Roll : TouchGesture.Pinch()),
  ];
  expectTypeOf(read).returns.toEqualTypeOf<BindingEntry[]>();
});

test("no source at all compiles, as code that is never reached", () => {
  const read = (none: never) => {
    expectTypeOf(bind(Fire, none)).toEqualTypeOf<BindingEntry>();
    expectTypeOf(bind(Zoom, none)).toEqualTypeOf<BindingEntry>();
    expectTypeOf(bind(Move, none)).toEqualTypeOf<BindingEntry>();
  };
  void read;
  expectTypeOf<GestureSource>().not.toBeNever();
});

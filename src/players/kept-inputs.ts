type Test = readonly [input: string, passes: () => boolean];
const nameOf = ([input]: Test): string => input;

/**
 * Inputs with a test, asked in each frame. The list of those that pass is made again only when the
 * answer of one changes: until then it is the same object, and costs no memory (#121).
 */
export class KeptInputs {
  private list: readonly string[];
  private readonly passed: boolean[];
  /** An answer changed since the list was made. Kept when a test throws before the end. */
  private changed = false;

  constructor(
    private readonly always: readonly string[],
    private readonly tests: readonly Test[],
  ) {
    this.list = always;
    this.passed = tests.map(() => false);
  }

  /** The inputs of `always`, then those that pass now. */
  now(): readonly string[] {
    for (let i = 0; i < this.tests.length; i += 1) {
      const passes = this.tests[i][1]();
      if (passes === this.passed[i]) continue;
      this.passed[i] = passes;
      this.changed = true;
    }
    if (!this.changed) return this.list;
    this.list = [...this.always, ...this.tests.filter(this.hasPassed).map(nameOf)];
    this.changed = false;
    return this.list;
  }

  // Not in `now()`: a closure on its variables would cost memory at each call.
  private readonly hasPassed = (_test: Test, i: number): boolean => this.passed[i];
}

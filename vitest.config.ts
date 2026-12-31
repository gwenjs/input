import { defineConfig } from 'vitest/config'
import { engineEntryAliases } from '@gwenjs/vite'

// Every project runs on the real core and kit of the stack.
const conformance = ['tests/conformance-*.test.ts', 'tests/plugin.conformance.test.ts']
// Projects that define the module flags of the input features, and real app builds.
const flagged = ['tests/*.dev-off.test.ts', 'tests/*.flag-off.test.ts', 'tests/*.one-off.test.ts', 'tests/*.build.test.ts']
const flags = ['GAMEPAD', 'TOUCH', 'GYRO', 'MOTION', 'VIRTUAL', 'RECORDING']
const off = (names: string[]) =>
  Object.fromEntries(names.map((name) => [`__GWEN_INPUT_${name}__`, 'false']))

export default defineConfig({
  // The #gwen/<x> engine entries of src resolve to their @gwenjs/core module.
  resolve: { alias: engineEntryAliases() },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [
        'src/**/*.test.ts',
        'src/index.ts',
        'src/module.ts',
        'src/augment.ts',
        'src/types.ts',
        'src/vite-env.d.ts',
        'src/plugin/**',
        'src/*/index.ts',
        'src/players/bindings-snapshot.ts',
      ],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          globals: false,
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
          exclude: [...conformance, ...flagged],
        },
      },
      {
        extends: true,
        define: off(flags),
        test: {
          name: 'flags-off',
          environment: 'jsdom',
          globals: false,
          include: ['tests/*.flag-off.test.ts'],
        },
      },
      // A production build: no dev check, no long message.
      {
        extends: true,
        define: { __GWEN_DEV__: 'false' },
        test: {
          name: 'dev-off',
          environment: 'jsdom',
          globals: false,
          include: ['tests/*.dev-off.test.ts', 'tests/{broken-parts,broken-source,import-issues,option-types}.test.ts'],
        },
      },
      // The same tests as `unit`, in a build with no scene code.
      {
        extends: true,
        define: {
          __GWEN_SCENES__: 'false',
          __GWEN_SCENE_STACK__: 'false',
          __GWEN_SCENE_KEEPALIVE__: 'false',
        },
        test: {
          name: 'scenes-off',
          environment: 'jsdom',
          globals: false,
          include: ['tests/rebind-press.test.ts', 'tests/context-hold.test.ts', 'tests/context-conditions.test.ts', 'tests/context-priority.test.ts', 'tests/held-on-reset.test.ts', 'tests/smooth-at-rest.test.ts'],
        },
      },
      // One project per flag: that flag alone is false.
      ...flags.map((name) => ({
        extends: true,
        define: off([name]),
        test: {
          name: `flag-off-${name.toLowerCase()}`,
          environment: 'jsdom' as const,
          globals: false,
          include: ['tests/*.one-off.test.ts'],
          env: { INPUT_FLAG_OFF: name },
        },
      })),
      {
        extends: true,
        test: { name: 'build', environment: 'node', globals: false, include: ['tests/*.build.test.ts'] },
      },
      {
        extends: true,
        define: { __GWEN_DEV__: 'true' },
        test: {
          name: 'conformance',
          environment: 'jsdom',
          globals: false,
          include: conformance,
        },
      },
    ],
  },
})

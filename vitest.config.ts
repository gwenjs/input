import { defineConfig } from 'vitest/config'

const mocks = {
  '@gwenjs/core': new URL('./tests/mocks/@gwenjs/core.ts', import.meta.url).pathname,
  '@gwenjs/kit/plugin': new URL('./tests/mocks/@gwenjs/kit/plugin.ts', import.meta.url).pathname,
  '@gwenjs/kit/module': new URL('./tests/mocks/@gwenjs/kit/module.ts', import.meta.url).pathname,
}

// The conformance project runs on the real core and kit of the stack: no alias.
const conformance = ['tests/conformance-*.test.ts', 'tests/plugin-shape.test.ts']

export default defineConfig({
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
        resolve: { alias: mocks },
        test: {
          name: 'unit',
          environment: 'jsdom',
          globals: false,
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
          exclude: conformance,
        },
      },
      {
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

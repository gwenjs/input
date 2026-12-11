import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import dts from 'vite-plugin-dts'
import { engineEntryAliases } from '@gwenjs/vite'

const __dirname = dirname(fileURLToPath(import.meta.url))

const entries = engineEntryAliases()

/**
 * The core module of a #gwen/<x> entry, as a package specifier. The dts plugin would turn
 * the alias into a relative path ('../../@gwenjs/core'), so it skips the entries and this
 * hook writes the same specifiers as the built JavaScript.
 */
function coreModule(id: string): string {
  const row = entries.find(({ find }) => (typeof find === 'string' ? find === id : find.test(id)))
  return row ? row.replacement : id
}

export default defineConfig({
  plugins: [
    dts({
      include: ['src'],
      outDir: 'dist',
      rollupTypes: false,
      aliasesExclude: entries.map(({ find }) => find),
      beforeWriteFile: (filePath, content) => ({
        filePath,
        content: content.replace(/(['"])(#gwen\/[\w-]+)\1/g, (_, quote: string, id: string) => quote + coreModule(id) + quote),
      }),
    }),
  ],
  resolve: { alias: engineEntryAliases() },
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        module: resolve(__dirname, 'src/module.ts'),
        augment: resolve(__dirname, 'src/augment.ts'),
        'processors/index': resolve(__dirname, 'src/processors/index.ts'),
        'interactions/index': resolve(__dirname, 'src/interactions/index.ts'),
        'constants/index': resolve(__dirname, 'src/constants/index.ts'),
        'devices/index': resolve(__dirname, 'src/devices/index.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: (id) => id === '@gwenjs/core' || id === '@gwenjs/kit' || id.startsWith('@gwenjs/kit/'),
    },
  },
})

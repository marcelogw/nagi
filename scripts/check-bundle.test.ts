import { describe, expect, it } from 'vitest'
import { splitChunks } from './check-bundle.mjs'

describe('splitChunks', () => {
  it('counts the entry and its static imports as the first download, and nothing else', () => {
    const manifest = {
      'index.html': {
        file: 'assets/index.js',
        isEntry: true,
        imports: ['_shared.js'],
        dynamicImports: ['src/Goals.tsx'],
      },
      '_shared.js': { file: 'assets/shared.js', imports: ['_deep.js'] },
      '_deep.js': { file: 'assets/deep.js' },
      'src/Goals.tsx': { file: 'assets/Goals.js', isDynamicEntry: true, imports: ['_shared.js'] },
      'index.css': { file: 'assets/index.css' },
    }

    const { initial, lazy } = splitChunks(manifest)

    expect(initial.sort()).toEqual(['assets/deep.js', 'assets/index.js', 'assets/shared.js'])
    expect(lazy).toEqual(['assets/Goals.js'])
  })

  it('keeps the languages apart: one of them is part of every first download', () => {
    const manifest = {
      'index.html': {
        file: 'index.js',
        isEntry: true,
        dynamicImports: ['src/i18n/messages/en.json', 'src/i18n/messages/pt-BR.json'],
      },
      'src/i18n/messages/en.json': { file: 'en.js', isDynamicEntry: true },
      'src/i18n/messages/pt-BR.json': { file: 'pt-BR.js', isDynamicEntry: true },
    }

    expect(splitChunks(manifest)).toEqual({
      initial: ['index.js'],
      catalogues: ['en.js', 'pt-BR.js'],
      lazy: [],
    })
  })

  it('does not loop on a cycle of static imports', () => {
    const manifest = {
      a: { file: 'a.js', isEntry: true, imports: ['b'] },
      b: { file: 'b.js', imports: ['a'] },
    }

    expect(splitChunks(manifest)).toEqual({ initial: ['a.js', 'b.js'], catalogues: [], lazy: [] })
  })
})

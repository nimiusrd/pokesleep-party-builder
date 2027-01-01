import { describe, expect, it } from 'vitest'
import { createMasterCatalog, evolutionPosition, evolutionStage, publishedMasterCatalog } from './masterCatalog.ts'

describe('evolution positions used for suggestion order', () => {
  const pokemon = [...publishedMasterCatalog.pokemonById.values()]

  it('distinguishes branches, intermediate stages and isolated forms by public ID', () => {
    expect(evolutionPosition(publishedMasterCatalog, '0133')).toBe('first')
    expect(evolutionPosition(publishedMasterCatalog, '0025')).toBe('middle')
    expect(evolutionPosition(publishedMasterCatalog, '0026')).toBe('final')
    expect(evolutionPosition(publishedMasterCatalog, '0025-captain')).toBe('single')
    expect(evolutionPosition(publishedMasterCatalog, 'missing')).toBeNull()
  })

  it('defers both ends of the known gap until the missing edge is registered', () => {
    const start = { from: '0175', to: '0176' }
    const incomplete = createMasterCatalog(pokemon, [start])
    expect(evolutionPosition(incomplete, '0176')).toBeNull()
    expect(evolutionPosition(incomplete, '0468')).toBeNull()
    expect(evolutionStage(incomplete, '0176')).toBeNull()
    const complete = createMasterCatalog(pokemon, [start, { from: '0176', to: '0468' }])
    expect(evolutionPosition(complete, '0176')).toBe('middle')
    expect(evolutionPosition(complete, '0468')).toBe('final')
  })

  it('defers missing tables, cycles and dangling references in either direction', () => {
    for (const edges of [
      [],
      [{ from: '0152', to: '0153' }, { from: '0153', to: '0152' }],
      [{ from: '0152', to: '0153' }, { from: '0153', to: 'missing' }],
      [{ from: 'missing', to: '0153' }, { from: '0153', to: '0152' }],
    ]) {
      expect(evolutionPosition(createMasterCatalog(pokemon, edges), '0152')).toBeNull()
    }
  })
})

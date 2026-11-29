import { describe, expect, it } from 'vitest'
import { DocIndex, interleave, parseDocs, tokenize } from './docSearch'

const docs = parseDocs([
  'TauCeti.Topology.isCompact_image\tThe continuous image of a compact set is compact.',
  'TauCeti.Topology.isClosed_of_compact\tA compact subset of a Hausdorff space is closed.',
  'TauCeti.Algebra.card_dvd\tThe order of a subgroup divides the order of a finite group (Lagrange).',
  'TauCeti.Analysis.bounded_of_continuous\tA continuous function on a compact set is bounded.',
  'malformed line without a tab',
  '',
].join('\n'))

describe('docstring search', () => {
  it('splits names and drops stop words and plurals', () => {
    expect(tokenize('The images of IsCompact sets, map_add')).toEqual(['image', 'compact', 'set', 'map', 'add'])
  })

  it('parses one declaration per line and skips malformed lines', () => {
    expect(docs).toHaveLength(4)
    expect(docs[2]).toEqual({ name: 'TauCeti.Algebra.card_dvd', doc: 'The order of a subgroup divides the order of a finite group (Lagrange).' })
  })

  it('ranks the docstring that shares the most informative words first', () => {
    const index = new DocIndex(docs)
    expect(index.search('order of a subgroup divides the order of the group')[0].name).toBe('TauCeti.Algebra.card_dvd')
    expect(index.search('continuous image of a compact set')[0].name).toBe('TauCeti.Topology.isCompact_image')
    expect(index.search('compact subsets of Hausdorff spaces are closed')[0].name).toBe('TauCeti.Topology.isClosed_of_compact')
  })

  it('does not match on a single shared word of a longer query, or on unknown words', () => {
    const index = new DocIndex(docs)
    expect(index.search('compact Riemann surfaces of genus two have finitely many automorphisms')).toEqual([])
    expect(index.search('zzz')).toEqual([])
    expect(new DocIndex([]).search('compact')).toEqual([])
  })

  it('alternates two result lists', () => {
    expect(interleave([1, 2, 3], [10])).toEqual([1, 10, 2, 3])
    expect(interleave([], [10, 11])).toEqual([10, 11])
  })
})

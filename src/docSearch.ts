import { fetchStoreFile } from './localGraph'

/** Keyword search over the docstrings shipped next to the store (docs.tsv, from scripts/build_doc_index.py): BM25, no server, no model. */
export interface DocHit { name: string; doc: string; score: number }

const STOP = new Set('a an and are as at be by for from if in is it its of on or such that the then there this to we which with'.split(' '))
const K1 = 1.2
const B = 0.75

/** Lower-case words of a docstring or a Lean name (`map_add_comm`, `IsCompact` split into their parts), without stop words or a plural s. */
export function tokenize(text: string): string[] {
  const out: string[] = []
  for (const raw of text.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 2 || STOP.has(raw)) continue
    out.push(raw.length > 3 && raw.endsWith('s') && !raw.endsWith('ss') ? raw.slice(0, -1) : raw)
  }
  return out
}

/** One declaration per line, `<name>\t<docstring>`. */
export function parseDocs(text: string): { name: string; doc: string }[] {
  const out: { name: string; doc: string }[] = []
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t')
    if (tab > 0 && tab < line.length - 1) out.push({ name: line.slice(0, tab), doc: line.slice(tab + 1) })
  }
  return out
}

export class DocIndex {
  readonly size: number
  private docs: { name: string; doc: string }[]
  private lengths: Uint32Array
  private average: number
  /** term -> flat list of (document, term frequency) pairs */
  private postings = new Map<string, number[]>()

  constructor(docs: { name: string; doc: string }[]) {
    this.docs = docs
    this.size = docs.length
    this.lengths = new Uint32Array(docs.length)
    let total = 0
    docs.forEach((d, i) => {
      // the last name component is searched with the docstring: namespaces repeat across a whole file and would drown it
      const tokens = tokenize(`${d.name.slice(d.name.lastIndexOf('.') + 1)} ${d.doc}`)
      this.lengths[i] = tokens.length
      total += tokens.length
      const tf = new Map<string, number>()
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1)
      for (const [t, f] of tf) {
        let list = this.postings.get(t)
        if (!list) this.postings.set(t, list = [])
        list.push(i, f)
      }
    })
    this.average = docs.length ? total / docs.length : 0
  }

  /** Best matches first. A hit must contain at least half of the query's words, so one shared word of a long query is not a match. */
  search(query: string, limit = 5): DocHit[] {
    const words = Array.from(new Set(tokenize(query)))
    const terms = words.filter((t) => this.postings.has(t))
    if (!terms.length) return []
    const scores = new Map<number, number>()
    const matched = new Map<number, number>()
    for (const t of terms) {
      const list = this.postings.get(t)!
      const n = list.length / 2
      const idf = Math.log(1 + (this.size - n + 0.5) / (n + 0.5))
      for (let k = 0; k < list.length; k += 2) {
        const d = list[k]
        const f = list[k + 1]
        scores.set(d, (scores.get(d) ?? 0) + idf * f * (K1 + 1) / (f + K1 * (1 - B + B * this.lengths[d] / this.average)))
        matched.set(d, (matched.get(d) ?? 0) + 1)
      }
    }
    const need = Math.ceil(words.length / 2)
    return Array.from(scores).filter(([d]) => matched.get(d)! >= need).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, limit)
      .map(([d, score]) => ({ ...this.docs[d], score }))
  }
}

/** Alternates two result lists, first list first, so neither library hides the other behind "Show more". */
export function interleave<T>(first: T[], second: T[]): T[] {
  const out: T[] = []
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    if (i < first.length) out.push(first[i])
    if (i < second.length) out.push(second[i])
  }
  return out
}

export async function loadDocIndex(baseUrl: string, signal?: AbortSignal): Promise<DocIndex> {
  const bytes = await fetchStoreFile(baseUrl.replace(/\/+$/, ''), 'docs.tsv', signal)
  return new DocIndex(parseDocs(new TextDecoder().decode(bytes)))
}

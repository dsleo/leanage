#!/usr/bin/env python3
"""Build the docstring index the webapp searches with BM25 (src/docSearch.ts), from the docstrings Lean recorded.

  python3 -I scripts/build_doc_index.py --docs tauceti.tsv.docs [--docs ...] --store DIR --out DIR [--prefix TauCeti] [--sample 50]

--docs    files of `name<TAB>module<TAB>docstring` written by scripts/extract_library_stream.lean
--store   the store directory: only declarations in its names.txt(.gz) are kept, so every search result can be analysed
--prefix  root module of the library to index (repeatable; default TauCeti). Mathlib is searched through TheoremGraph instead.
--tsv     the extractor's main output, to report which share of the library's declarations has a docstring
--sample  print this many random entries, to judge by hand whether the docstrings describe the statements

Writes DIR/docs.tsv.gz: one `name<TAB>docstring` line per declaration, sorted by name, whitespace collapsed, docstrings cut at
--max-chars. The browser tokenises it; the text is shipped as it is because it is also the statement shown for a result.
"""
import argparse
import gzip
import random
import re
from pathlib import Path

GENERATED = re.compile(r'(^|\.)(_[^.]*|(match|proof|eq)_\d+)(\.|$)')


def store_names(store):
    gz = Path(store) / 'names.txt.gz'
    with (gzip.open(gz, 'rt', encoding='utf-8') if gz.exists() else open(Path(store) / 'names.txt', encoding='utf-8')) as f:
        return {line.rstrip('\n') for line in f}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--docs', action='append', required=True)
    ap.add_argument('--store')
    ap.add_argument('--out', required=True)
    ap.add_argument('--prefix', action='append')
    ap.add_argument('--tsv', action='append', default=[])
    ap.add_argument('--max-chars', type=int, default=400)
    ap.add_argument('--sample', type=int, default=0)
    a = ap.parse_args()
    roots = set(a.prefix or ['TauCeti'])
    known = store_names(a.store) if a.store else None
    docs, missing = {}, 0
    for path in a.docs:
        with open(path, encoding='utf-8') as f:
            for line in f:
                name, mod, doc = line.rstrip('\n').split('\t', 2)
                doc = ' '.join(doc.split())
                if mod.split('.')[0] not in roots or not doc or GENERATED.search(name):
                    continue
                if known is not None and name not in known:
                    missing += 1
                    continue
                if len(doc) > a.max_chars:
                    doc = doc[:a.max_chars].rsplit(' ', 1)[0] + ' …'
                docs.setdefault(name, doc)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    with gzip.open(out / 'docs.tsv.gz', 'wt', encoding='utf-8', newline='\n') as f:
        for name in sorted(docs):
            f.write(f'{name}\t{docs[name]}\n')
    print(f'{len(docs)} docstrings written to {out / "docs.tsv.gz"} ({(out / "docs.tsv.gz").stat().st_size} bytes); {missing} skipped as not in the store')
    if a.tsv:
        total = 0
        for path in a.tsv:
            with open(path, encoding='utf-8') as f:
                for line in f:
                    c = line.split('\t', 5)
                    if not line.startswith('#') and len(c) > 4 and c[4].rstrip('\n').split('.')[0] in roots and not GENERATED.search(c[0]):
                        total += 1
        print(f'coverage: {len(docs)} of {total} declarations have a docstring ({100 * len(docs) / max(total, 1):.1f}%)')
    for name in random.Random(0).sample(sorted(docs), min(a.sample, len(docs))):
        print(f'\n{name}\n  {docs[name]}')


if __name__ == '__main__':
    main()

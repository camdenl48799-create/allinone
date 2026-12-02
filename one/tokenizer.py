"""
ONE-1 tokenizer — ALLINONE's own byte-level BPE.

Text is split into small pieces (words, numbers, punctuation), each piece is
turned into bytes, and frequent byte pairs are merged into single tokens.
js/one-runtime.js implements the exact same rules so the browser reads text
the same way the model learned it.
"""

import heapq
import json
import re
from collections import Counter

# Same pattern is used in js/one-runtime.js. Keep them identical.
PATTERN = r"'(?:s|t|re|ve|m|ll|d)| ?[A-Za-z]+| ?[0-9]{1,3}| ?[^\sA-Za-z0-9]+|\s+(?!\S)|\s+"
SPLIT = re.compile(PATTERN)

SPECIAL_TOKENS = ["<|end|>", "<|user|>", "<|bob|>", "<|name|>", "<|pad|>"]
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f﻿]")


def normalize(text):
    """Line endings and invisible control characters, same as the JS side."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    return _CONTROL.sub(" ", text)


def _merge(symbols, pair, new_id):
    out = []
    i = 0
    n = len(symbols)
    while i < n:
        if i < n - 1 and symbols[i] == pair[0] and symbols[i + 1] == pair[1]:
            out.append(new_id)
            i += 2
        else:
            out.append(symbols[i])
            i += 1
    return out


class Tokenizer:
    def __init__(self, merges=None):
        self.merges = [tuple(m) for m in (merges or [])]
        self.ranks = {pair: i for i, pair in enumerate(self.merges)}
        self.vocab = {i: bytes([i]) for i in range(256)}
        for i, (a, b) in enumerate(self.merges):
            self.vocab[256 + i] = self.vocab[a] + self.vocab[b]
        base = 256 + len(self.merges)
        self.special = {tok: base + i for i, tok in enumerate(SPECIAL_TOKENS)}
        self.special_by_id = {v: k for k, v in self.special.items()}
        self._special_re = re.compile("(" + "|".join(re.escape(t) for t in SPECIAL_TOKENS) + ")")
        self._cache = {}

    @property
    def vocab_size(self):
        return 256 + len(self.merges) + len(SPECIAL_TOKENS)

    # ---------- training ----------

    @classmethod
    def train(cls, texts, vocab_size=8192, max_words=300_000, verbose=True):
        """Learn merges from an iterable of strings."""
        counts = Counter()
        for t in texts:
            counts.update(SPLIT.findall(normalize(t)))
        words = [(list(w.encode("utf-8")), c) for w, c in counts.most_common(max_words)]

        num_merges = vocab_size - 256 - len(SPECIAL_TOKENS)
        pair_counts = Counter()
        where = {}  # pair -> set of word indexes
        for wi, (sym, c) in enumerate(words):
            for p in zip(sym, sym[1:]):
                pair_counts[p] += c
                where.setdefault(p, set()).add(wi)

        heap = [(-c, p) for p, c in pair_counts.items()]
        heapq.heapify(heap)
        merges = []

        while len(merges) < num_merges and heap:
            neg, pair = heapq.heappop(heap)
            if pair_counts.get(pair, 0) != -neg or -neg <= 0:
                continue  # stale entry
            new_id = 256 + len(merges)
            merges.append(pair)
            changed = {}
            for wi in list(where.get(pair, ())):
                sym, c = words[wi]
                if len(sym) < 2:
                    continue
                for p in zip(sym, sym[1:]):
                    pair_counts[p] -= c
                    changed[p] = True
                new_sym = _merge(sym, pair, new_id)
                words[wi] = (new_sym, c)
                for p in zip(new_sym, new_sym[1:]):
                    pair_counts[p] += c
                    where.setdefault(p, set()).add(wi)
                    changed[p] = True
            where.pop(pair, None)
            pair_counts.pop(pair, None)
            for p in changed:
                c = pair_counts.get(p, 0)
                if c > 0:
                    heapq.heappush(heap, (-c, p))
            if verbose and len(merges) % 1000 == 0:
                print(f"  tokenizer: {len(merges)}/{num_merges} merges")
        return cls(merges)

    # ---------- encoding ----------

    def _encode_chunk(self, chunk):
        cached = self._cache.get(chunk)
        if cached is not None:
            return cached
        sym = list(chunk.encode("utf-8"))
        while len(sym) >= 2:
            best = None
            best_rank = None
            for p in zip(sym, sym[1:]):
                r = self.ranks.get(p)
                if r is not None and (best_rank is None or r < best_rank):
                    best, best_rank = p, r
            if best is None:
                break
            sym = _merge(sym, best, 256 + best_rank)
        if len(self._cache) < 200_000:
            self._cache[chunk] = sym
        return sym

    def encode(self, text, allow_special=True):
        text = normalize(text)
        ids = []
        parts = self._special_re.split(text) if allow_special else [text]
        for part in parts:
            if not part:
                continue
            if allow_special and part in self.special:
                ids.append(self.special[part])
                continue
            for chunk in SPLIT.findall(part):
                ids.extend(self._encode_chunk(chunk))
        return ids

    def decode(self, ids):
        out = bytearray()
        for i in ids:
            if i in self.special_by_id:
                out.extend(self.special_by_id[i].encode("utf-8"))
            else:
                out.extend(self.vocab[i])
        return out.decode("utf-8", errors="replace")

    # ---------- saving ----------

    def to_dict(self):
        return {
            "type": "ONE-BPE",
            "version": 1,
            "pattern": PATTERN,
            "merges": [list(m) for m in self.merges],
            "special": self.special,
        }

    def save(self, path):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.to_dict(), f, separators=(",", ":"))

    @classmethod
    def load(cls, path):
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return cls(d["merges"])

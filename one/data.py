"""
Prepare ONE-1's training data.

Sources (all written by people or by ALLINONE itself, no other AIs):
  - Simple English Wikipedia (CC BY-SA 4.0): general knowledge in simple words
  - one/data/chats.jsonl: practice chats written by Bob's own brain (make_chats.js)
  - optional: your own .txt files (--text-dir)

Makes, in one/data/:
  tokenizer.json       ONE-1's word pieces
  pretrain_train.bin   lots of text, for learning language
  pretrain_val.bin     a little held-back text, to check progress
  sft_tokens.bin / sft_mask.bin   chat practice (questions + Bob's answers)
  info.json            what's inside

Usage:
  python one/data.py --wiki              # real training data (needs internet)
  python one/data.py --wiki --quick      # smaller, for the 15-minute version
  python one/data.py --text-dir docs     # small local test
"""

import argparse
import glob
import multiprocessing as mp
import json
import os
import random
import re

import numpy as np

from tokenizer import Tokenizer

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")

CUT_SECTIONS = re.compile(r"\n(References|Related pages|Other websites|Sources|Notes|Further reading|Gallery|External links)\s*\n", re.I)


def clean_article(text):
    text = CUT_SECTIONS.split(text)[0]
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text


def load_wiki(limit=None):
    from datasets import load_dataset  # pip install datasets
    ds = load_dataset("wikimedia/wikipedia", "20231101.simple", split="train")
    for i, row in enumerate(ds):
        if limit and i >= limit:
            break
        text = clean_article(row["text"])
        if len(text) >= 200:
            yield row["title"], text


def load_text_dir(folder):
    for path in sorted(glob.glob(os.path.join(folder, "**", "*.*"), recursive=True)):
        if not path.endswith((".txt", ".md")):
            continue
        with open(path, encoding="utf-8", errors="ignore") as f:
            text = f.read().strip()
        if len(text) >= 100:
            yield os.path.splitext(os.path.basename(path))[0], text


_TOK = None


def _worker_init(path):
    global _TOK
    _TOK = Tokenizer.load(path)


def _encode_docs(docs):
    end = _TOK.special["<|end|>"]
    out = []
    for title, text in docs:
        out += _TOK.encode(title + "\n\n" + text) + [end]
    return out


def encode_all(tok_path, docs, label):
    """Turn many documents into tokens using every CPU core (much faster on Colab)."""
    batches = [docs[i:i + 500] for i in range(0, len(docs), 500)]
    ids = []
    workers = max(1, mp.cpu_count())
    with mp.Pool(workers, initializer=_worker_init, initargs=(tok_path,)) as pool:
        for k, part in enumerate(pool.imap(_encode_docs, batches)):
            ids += part
            if k and k % 40 == 0:
                print(f"  {label}: {min(len(docs), (k + 1) * 500):,}/{len(docs):,} documents", flush=True)
    return ids


def lead(text, max_chars=500):
    """First one or two sentences of an article."""
    first = text.split("\n")[0].strip()
    sentences = re.split(r"(?<=[.!?])\s+", first)
    out = ""
    for s in sentences:
        if len(out) + len(s) > max_chars:
            break
        out = (out + " " + s).strip()
        if len(out) > 120:
            break
    return out


PERSON = re.compile(r"\((born|\d{3,4}\s*[–-])|\b(was|is) an? [^.]{0,60}\b(singer|actor|actress|player|writer|author|president|king|queen|scientist|artist|politician|rapper|musician|footballer|painter|poet|composer|inventor|athlete)\b")


def make_qa(title, text):
    """Turn an article into a question and an answer, using its own words."""
    answer = lead(text)
    if len(answer) < 60 or len(title) > 40 or "(" in title:
        return None
    if PERSON.search(answer[:200]):
        q = random.choice(["Who is {t}?", "Who was {t}?", "Tell me about {t}.", "Do you know who {t} is?"])
    else:
        q = random.choice(["What is {t}?", "Tell me about {t}.", "What do you know about {t}?", "Can you explain {t}?", "what is {t}", "{t}?"])
    return {"messages": [{"role": "user", "content": q.format(t=title)}, {"role": "bob", "content": answer}]}


def render_chat(tok, messages):
    """Chat as tokens, plus a mask that is 1 only on Bob's words (what ONE-1 learns to say)."""
    U, B, E = tok.special["<|user|>"], tok.special["<|bob|>"], tok.special["<|end|>"]
    ids, mask = [], []
    for m in messages:
        body = tok.encode(m["content"])
        if m["role"] == "user":
            part = [U] + body + [E]
            ids += part
            mask += [0] * len(part)
        else:
            ids += [B]
            mask += [0]
            ids += body + [E]
            mask += [1] * (len(body) + 1)
    return ids, mask


def pack(examples, row_len, pad_id):
    """Pack chats into fixed-size rows (each chat stays whole)."""
    rows, masks = [], []
    cur, cur_m = [], []
    for ids, m in examples:
        if len(ids) > row_len:
            ids, m = ids[:row_len], m[:row_len]
        if len(cur) + len(ids) > row_len:
            rows.append(cur + [pad_id] * (row_len - len(cur)))
            masks.append(cur_m + [0] * (row_len - len(cur_m)))
            cur, cur_m = [], []
        cur += ids
        cur_m += m
    if cur:
        rows.append(cur + [pad_id] * (row_len - len(cur)))
        masks.append(cur_m + [0] * (row_len - len(cur_m)))
    return np.array(rows, dtype=np.uint16), np.array(masks, dtype=np.uint8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wiki", action="store_true", help="use Simple English Wikipedia (download)")
    ap.add_argument("--wiki-limit", type=int, default=None, help="only use this many articles (quick tests)")
    ap.add_argument("--text-dir", default=None, help="folder of your own .txt/.md files")
    ap.add_argument("--vocab", type=int, default=8192)
    ap.add_argument("--context", type=int, default=512)
    ap.add_argument("--qa", type=int, default=40000, help="max question/answer pairs from articles")
    ap.add_argument("--chat-repeat", type=int, default=3, help="how many times to repeat Bob's chats")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--quick", action="store_true", help="smaller and faster: fewer articles, smaller vocab (for --size quick)")
    args = ap.parse_args()
    if args.quick:
        args.wiki_limit = args.wiki_limit or 25000
        args.vocab = min(args.vocab, 4096)
        args.context = min(args.context, 256)
        args.qa = min(args.qa, 15000)
    random.seed(args.seed)
    os.makedirs(DATA, exist_ok=True)

    print("Reading text…")
    docs = []
    if args.wiki:
        docs += list(load_wiki(args.wiki_limit))
    if args.text_dir:
        docs += list(load_text_dir(args.text_dir))
    if not docs:
        raise SystemExit("No text found. Use --wiki (needs internet) or --text-dir FOLDER.")
    print(f"  {len(docs)} documents")

    chats = []
    chat_path = os.path.join(DATA, "chats.jsonl")
    if os.path.exists(chat_path):
        with open(chat_path, encoding="utf-8") as f:
            chats = [json.loads(line) for line in f if line.strip()]
    print(f"  {len(chats)} practice chats from Bob's brain")

    print("Learning word pieces (tokenizer)…")
    sample = [t for _, t in random.sample(docs, min(len(docs), 12000 if args.quick else 40000))]
    sample += [m["content"] for c in chats[:3000] for m in c["messages"]]
    tok = Tokenizer.train(sample, vocab_size=args.vocab)
    tok_path = os.path.join(DATA, "tokenizer.json")
    tok.save(tok_path)
    print(f"  vocab size {tok.vocab_size}")

    print("Turning text into tokens…")
    E = tok.special["<|end|>"]
    random.shuffle(docs)
    n_val = max(1, len(docs) // 100)
    for name, part in (("val", docs[:n_val]), ("train", docs[n_val:])):
        ids = encode_all(tok_path, part, name)
        if name == "train":  # Bob's chats in plain form too, so ONE-1 sees how chats look
            for c in chats:
                ids += render_chat(tok, c["messages"])[0]
        arr = np.array(ids, dtype=np.uint16)
        arr.tofile(os.path.join(DATA, f"pretrain_{name}.bin"))
        print(f"  pretrain_{name}.bin: {len(arr):,} tokens")

    print("Making chat practice…")
    qa = [q for q in (make_qa(t, x) for t, x in docs) if q]
    random.shuffle(qa)
    qa = qa[: args.qa]
    examples = [render_chat(tok, c["messages"]) for c in qa]
    examples += [render_chat(tok, c["messages"]) for c in chats] * args.chat_repeat
    random.shuffle(examples)
    rows, masks = pack(examples, args.context + 1, tok.special["<|pad|>"])
    rows.tofile(os.path.join(DATA, "sft_tokens.bin"))
    masks.tofile(os.path.join(DATA, "sft_mask.bin"))
    print(f"  {len(qa)} question/answer pairs + {len(chats)} chats → {len(rows)} rows")

    info = {
        "vocab_size": tok.vocab_size,
        "context": args.context,
        "sft_rows": int(len(rows)),
        "documents": len(docs),
        "qa_pairs": len(qa),
        "chats": len(chats),
        "sources": (["Simple English Wikipedia (CC BY-SA 4.0)"] if args.wiki else []) +
                   (["your own text files"] if args.text_dir else []) +
                   ["Practice chats written by Bob's built-in brain (ALLINONE)"],
    }
    with open(os.path.join(DATA, "info.json"), "w") as f:
        json.dump(info, f, indent=2)
    print("Done! Next: python one/train.py")


if __name__ == "__main__":
    main()

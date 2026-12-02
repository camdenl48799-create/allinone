"""
Export a trained ONE-1 so ALLINONE can run it in the browser.

Writes models/one-1/:
  manifest.json   size, settings and where each part of the brain is in the file
  tokenizer.json  ONE-1's word pieces
  weights-0.bin…  the brain itself (16-bit numbers), in pieces under 20 MB

Usage:
  python one/export.py                    # from one/checkpoints/one-1.pt
  python one/export.py --ckpt PATH --out models/one-1
"""

import argparse
import datetime
import hashlib
import json
import os
import shutil

import numpy as np
import torch

from model import Config, ONE

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def tensor_order(n_layer):
    names = ["tok.weight", "pos.weight"]
    for i in range(n_layer):
        p = f"blocks.{i}."
        names += [p + "ln1.weight", p + "ln1.bias", p + "attn.qkv.weight", p + "attn.qkv.bias",
                  p + "attn.proj.weight", p + "attn.proj.bias", p + "ln2.weight", p + "ln2.bias",
                  p + "fc.weight", p + "fc.bias", p + "out.weight", p + "out.bias"]
    return names + ["ln_f.weight", "ln_f.bias"]


PART_BYTES = 20_000_000  # GitHub's website accepts uploads up to 25 MB per file


def export(model, cfg, tokenizer_path, out_dir, name="ONE-1", extra=None, part_bytes=PART_BYTES):
    os.makedirs(out_dir, exist_ok=True)
    for old in os.listdir(out_dir):
        if old.startswith("weights"):
            os.remove(os.path.join(out_dir, old))
    sd = model.state_dict()
    tensors, offset, blobs = [], 0, []
    for n in tensor_order(cfg.n_layer):
        arr = sd[n].detach().float().cpu().numpy().astype("<f2")
        blobs.append(arr.tobytes())
        tensors.append({"name": n, "shape": list(arr.shape), "offset": offset})
        offset += arr.size
    data = b"".join(blobs)
    parts = []
    for i in range(0, max(1, len(data)), part_bytes):
        fname = f"weights-{len(parts)}.bin"
        chunk = data[i:i + part_bytes]
        with open(os.path.join(out_dir, fname), "wb") as f:
            f.write(chunk)
        parts.append({"file": fname, "bytes": len(chunk)})
    shutil.copyfile(tokenizer_path, os.path.join(out_dir, "tokenizer.json"))
    manifest = {
        "name": name,
        "format": "ONE-weights-v1",
        "dtype": "float16",
        "config": cfg.to_dict(),
        "params": int(sum(t.numel() for t in sd.values())),
        "bytes": offset * 2,
        "version": hashlib.sha256(data).hexdigest()[:16],  # changes whenever the brain changes
        "parts": parts,
        "tensors": tensors,
        "chat": {"user": "<|user|>", "bob": "<|bob|>", "end": "<|end|>", "name": "<|name|>"},
        "sampling": {"temperature": 0.7, "top_k": 40, "repetition_penalty": 1.15, "max_new_tokens": 160},
        "created": datetime.date.today().isoformat(),
    }
    if extra:
        manifest.update(extra)
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", default=os.path.join(HERE, "checkpoints", "one-1.pt"))
    ap.add_argument("--tokenizer", default=os.path.join(HERE, "data", "tokenizer.json"))
    ap.add_argument("--out", default=os.path.join(ROOT, "models", "one-1"))
    args = ap.parse_args()

    ck = torch.load(args.ckpt, map_location="cpu")
    cfg = Config(**ck["config"])
    model = ONE(cfg)
    model.load_state_dict(ck["model"])
    info_path = os.path.join(HERE, "data", "info.json")
    sources = json.load(open(info_path))["sources"] if os.path.exists(info_path) else []
    m = export(model, cfg, args.tokenizer, args.out, extra={"trained_on": sources})
    print(f"Exported ONE-1: {m['params'] / 1e6:.1f}M parameters, {m['bytes'] / 1e6:.1f} MB → {args.out}")
    print("Upload the files in that folder to your GitHub repo under models/one-1/ and ONE-1 appears in ALLINONE.")


if __name__ == "__main__":
    main()

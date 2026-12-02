"""
Chat with your ONE-1 in the terminal (to try it before putting it in ALLINONE).

Usage: python one/chat.py
"""

import os
import torch

from model import Config, ONE
from tokenizer import Tokenizer

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ck = torch.load(os.path.join(HERE, "checkpoints", "one-1.pt"), map_location="cpu")
    cfg = Config(**ck["config"])
    model = ONE(cfg)
    model.load_state_dict(ck["model"])
    model.eval()
    tok = Tokenizer.load(os.path.join(HERE, "data", "tokenizer.json"))
    end = tok.special["<|end|>"]
    history = []
    print("Chat with ONE-1 (type 'quit' to stop)")
    while True:
        text = input("you: ").strip()
        if text.lower() in ("quit", "exit"):
            break
        history.append(f"<|user|>{text}<|end|><|bob|>")
        max_new = min(160, cfg.context // 2)
        ids = tok.encode("".join(history))[-(cfg.context - max_new):]
        out = model.generate(torch.tensor([ids], dtype=torch.long), max_new=max_new, stop_id=end)[0].tolist()[len(ids):]
        if out and out[-1] == end:
            out = out[:-1]
        reply = tok.decode(out).replace("<|name|>", "Bob")
        print("ONE-1:", reply)
        history[-1] += reply + "<|end|>"
        history = history[-6:]


if __name__ == "__main__":
    main()

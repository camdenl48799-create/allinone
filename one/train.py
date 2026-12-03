"""
Train ONE-1.

Two stages:
  1. pretrain — read lots of text and learn how language works
  2. chat     — practice conversations so it answers like Bob

Usage:
  python one/train.py --size quick           # about 15 minutes on a free Colab GPU (smaller, less smart)
  python one/train.py --size tiny            # about an hour (smarter)
  python one/train.py --size test --steps 200 --chat-steps 100   # quick check on any computer
  python one/train.py --resume               # keep going after a disconnect

Checkpoints are saved to one/checkpoints/ (or --out FOLDER, e.g. Google Drive).
"""

import argparse
import json
import math
import os
import time

import numpy as np
import torch

from model import Config, ONE, PRESETS

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")


def lr_at(step, total, base, warmup):
    if step < warmup:
        return base * (step + 1) / warmup
    progress = min(1.0, (step - warmup) / max(1, total - warmup))
    return base * (0.1 + 0.9 * 0.5 * (1 + math.cos(math.pi * progress)))


class PretrainData:
    def __init__(self, ctx, device):
        self.train = np.memmap(os.path.join(DATA, "pretrain_train.bin"), dtype=np.uint16, mode="r")
        self.val = np.memmap(os.path.join(DATA, "pretrain_val.bin"), dtype=np.uint16, mode="r")
        self.ctx = ctx
        self.device = device

    def batch(self, size, split="train"):
        d = self.train if split == "train" else self.val
        ctx = min(self.ctx, len(d) - 2)
        ix = np.random.randint(0, len(d) - ctx - 1, size)
        x = np.stack([d[i:i + ctx] for i in ix]).astype(np.int64)
        y = np.stack([d[i + 1:i + 1 + ctx] for i in ix]).astype(np.int64)
        return torch.from_numpy(x).to(self.device), torch.from_numpy(y).to(self.device), None


class ChatData:
    def __init__(self, ctx, device):
        rows = np.fromfile(os.path.join(DATA, "sft_tokens.bin"), dtype=np.uint16)
        mask = np.fromfile(os.path.join(DATA, "sft_mask.bin"), dtype=np.uint8)
        self.rows = rows.reshape(-1, ctx + 1)
        self.mask = mask.reshape(-1, ctx + 1)
        n_val = max(1, len(self.rows) // 50)
        self.split = {"val": slice(0, n_val), "train": slice(n_val, None)}
        self.device = device

    def batch(self, size, split="train"):
        r, m = self.rows[self.split[split]], self.mask[self.split[split]]
        ix = np.random.randint(0, len(r), size)
        x = torch.from_numpy(r[ix, :-1].astype(np.int64))
        y = torch.from_numpy(r[ix, 1:].astype(np.int64))
        k = torch.from_numpy(m[ix, 1:].astype(np.int64))
        return x.to(self.device), y.to(self.device), k.to(self.device)


def save(path, model, opt, cfg, stage, step):
    torch.save({"model": model.state_dict(), "opt": opt.state_dict(), "config": cfg.to_dict(),
                "stage": stage, "step": step}, path + ".tmp")
    os.replace(path + ".tmp", path)


def run_stage(name, model, cfg, data, args, device, steps, lr, ckpt_path, start_step=0, opt_state=None):
    decay = [p for n, p in model.named_parameters() if p.dim() >= 2]
    no_decay = [p for n, p in model.named_parameters() if p.dim() < 2]
    opt = torch.optim.AdamW([{"params": decay, "weight_decay": 0.1}, {"params": no_decay, "weight_decay": 0.0}],
                            lr=lr, betas=(0.9, 0.95), fused=(device == "cuda"))
    if opt_state:
        opt.load_state_dict(opt_state)

    use_amp = device == "cuda"
    amp_dtype = torch.bfloat16 if use_amp and torch.cuda.is_bf16_supported() else torch.float16
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp and amp_dtype == torch.float16)
    warmup = max(10, steps // 20)
    t0 = time.time()

    @torch.no_grad()
    def evaluate():
        model.eval()
        losses = []
        for _ in range(args.eval_batches):
            x, y, k = data.batch(args.batch, "val")
            with torch.autocast(device_type=device, dtype=amp_dtype, enabled=use_amp):
                _, loss = model(x, y, k)
            losses.append(loss.item())
        model.train()
        return sum(losses) / len(losses)

    model.train()
    for step in range(start_step, steps):
        for g in opt.param_groups:
            g["lr"] = lr_at(step, steps, lr, warmup)
        for _ in range(args.accum):
            x, y, k = data.batch(args.batch)
            with torch.autocast(device_type=device, dtype=amp_dtype, enabled=use_amp):
                _, loss = model(x, y, k)
            scaler.scale(loss / args.accum).backward()
        scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        scaler.step(opt)
        scaler.update()
        opt.zero_grad(set_to_none=True)

        if step % args.log_every == 0 or step == steps - 1:
            done = (step + 1 - start_step) / max(1, steps - start_step)
            eta = (time.time() - t0) / max(done, 1e-6) * (1 - done)
            print(f"[{name}] step {step + 1}/{steps}  loss {loss.item():.3f}  ~{eta / 60:.0f} min left", flush=True)
        if (step + 1) % args.eval_every == 0 or step == steps - 1:
            print(f"[{name}] check: val loss {evaluate():.3f}", flush=True)
            save(ckpt_path, model, opt, cfg, name, step + 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", default="tiny", choices=list(PRESETS))
    ap.add_argument("--steps", type=int, default=None, help="pretrain steps (default depends on size)")
    ap.add_argument("--chat-steps", type=int, default=None, help="chat practice steps")
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--accum", type=int, default=1)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--chat-lr", type=float, default=2e-4)
    ap.add_argument("--eval-every", type=int, default=250)
    ap.add_argument("--eval-batches", type=int, default=10)
    ap.add_argument("--log-every", type=int, default=50)
    ap.add_argument("--out", default=os.path.join(HERE, "checkpoints"))
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--skip-pretrain", action="store_true")
    ap.add_argument("--cpu-ok", action="store_true", help="train even without a GPU (very slow)")
    args = ap.parse_args()

    defaults = {"test": (300, 150), "quick": (1500, 500), "tiny": (6000, 1200), "small": (9000, 1500)}
    steps = args.steps or defaults[args.size][0]
    chat_steps = args.chat_steps or defaults[args.size][1]

    device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
    print(f"Training on: {device}" + (f" ({torch.cuda.get_device_name(0)})" if device == "cuda" else ""))
    if device == "cpu" and args.size != "test" and not args.cpu_ok:
        raise SystemExit(
            "\n❌ No GPU found, so training would take DAYS instead of minutes.\n"
            "On Colab: Runtime → Change runtime type → T4 GPU → Save, then run every box again from the top.\n"
            "(If Colab says no GPU is free right now, try again later. Free GPU time has daily limits.)\n"
            "To train on this computer anyway, add --cpu-ok.")

    with open(os.path.join(DATA, "info.json")) as f:
        info = json.load(f)
    cfg = Config(vocab_size=info["vocab_size"], **{**PRESETS[args.size], "context": info["context"]})
    torch.manual_seed(1)
    model = ONE(cfg).to(device)
    print(f"ONE-1 ({args.size}): {model.num_params() / 1e6:.1f} million parameters")

    os.makedirs(args.out, exist_ok=True)
    pre_ckpt = os.path.join(args.out, "pretrain.pt")
    chat_ckpt = os.path.join(args.out, "one-1.pt")

    start, opt_state = 0, None
    if args.resume and os.path.exists(chat_ckpt):
        ck = torch.load(chat_ckpt, map_location=device)
        model.load_state_dict(ck["model"])
        if ck["step"] >= chat_steps:
            print("Already finished! Run: python one/export.py")
            return
        print(f"Resuming chat practice at step {ck['step']}")
        run_stage("chat", model, cfg, ChatData(cfg.context, device), args, device, chat_steps, args.chat_lr,
                  chat_ckpt, ck["step"], ck["opt"])
        print("Done! Next: python one/export.py")
        return

    if not args.skip_pretrain:
        if args.resume and os.path.exists(pre_ckpt):
            ck = torch.load(pre_ckpt, map_location=device)
            model.load_state_dict(ck["model"])
            start, opt_state = ck["step"], ck["opt"]
            print(f"Resuming reading at step {start}")
        if start < steps:
            run_stage("reading", model, cfg, PretrainData(cfg.context, device), args, device, steps, args.lr,
                      pre_ckpt, start, opt_state)
    elif os.path.exists(pre_ckpt):
        model.load_state_dict(torch.load(pre_ckpt, map_location=device)["model"])

    run_stage("chat", model, cfg, ChatData(cfg.context, device), args, device, chat_steps, args.chat_lr, chat_ckpt)
    print("Done! Next: python one/export.py")


if __name__ == "__main__":
    main()

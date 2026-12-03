# ONE-1: ALLINONE's own AI

ONE-1 is a small AI **made from scratch for ALLINONE**. It uses no models from other companies. It runs on each person's phone or computer, only while ALLINONE is open. No servers, no API keys.

[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/camdenl48799-create/allinone/blob/main/one/ONE-1_training.ipynb)

## How to make ONE-1 (free, about 15 minutes with Colab's free GPU)
1. Click **Open in Colab** above (it's free, you just need a Google account).
2. Click **Runtime → Change runtime type → T4 GPU → Save**.
3. Press ▶ on each box, in order. **Quick** takes about 15 minutes. Make sure the GPU box says ✅ first: without a GPU it would take days. For a smarter **Full** version (about an hour), set `QUICK = False` in the first box. It downloads the training text, trains ONE-1, lets you chat with it, and downloads **one-1.zip**.
4. Unzip it, then on GitHub click **Add file → Upload files** and drag in the **models** folder. Commit.
5. ONE-1 appears in ALLINONE's model picker by itself. 🎉


### Colab won't give you a GPU? Use Kaggle
Kaggle gives about **30 free GPU hours a week**.

[![Open in Kaggle](https://kaggle.com/static/images/open-in-kaggle.svg)](https://kaggle.com/kernels/welcome?src=https://github.com/camdenl48799-create/allinone/blob/main/one/ONE-1_kaggle.ipynb)

1. Make a free Kaggle account and verify your phone number (profile picture → **Settings** → **Phone verification**).
2. Click **Open in Kaggle** above.
3. In the right panel set **Accelerator → GPU T4 x2** and **Internet → On**.
4. Press ▶ on each box in order, or click **Save Version → Save & Run All** to let it run in the background.
5. Download **one-1.zip** and upload the `models` folder like step 4 above.

## What ONE-1 learns from
- **Simple English Wikipedia** (written by people, CC BY-SA 4.0) for general knowledge
- **Practice chats written by Bob's built-in brain** (`one/make_chats.js` → `one/data/chats.jsonl`), so it talks like Bob

No text made by other AIs is used.

## How it works in the app
- Bob's built-in brain (Offline Lite) still handles jokes, games, math, time, names and everyday chat, because it's exact.
- **ONE-1 answers the things the built-in brain doesn't know** (open questions, topics).
- Safe mode checks your message before ONE-1 sees it, and checks ONE-1's reply too.
- The model downloads once (about 28 MB for "tiny"), is saved in the browser, and is removable in Settings.

## What to expect
ONE-1 Tiny has about 14 million parameters. Big AIs have hundreds of billions. It can chat and share simple facts, but it **will make mistakes** and isn't good at code yet. Later versions (ONE-2, ONE-3…) can be bigger as ALLINONE grows.

## Files
| File | What it does |
|---|---|
| `tokenizer.py` | ONE-1's own word pieces (byte-level BPE) |
| `model.py` | ONE-1's brain: a small transformer |
| `make_chats.js` | Practice chats written by Bob's built-in brain |
| `data.py` | Downloads and prepares the training text |
| `train.py` | Training: reading first, then chat practice |
| `chat.py` | Chat with ONE-1 in a terminal |
| `export.py` | Saves ONE-1 for the website (`models/one-1/`) |
| `ONE-1_training.ipynb` | The Colab notebook that does all of the above |
| `ONE-1_kaggle.ipynb` | The same thing for Kaggle (more free GPU time) |
| `../js/one-runtime.js`, `../js/one-worker.js` | Runs ONE-1 in the browser (our own code) |

**Sizes:** `--size quick` (about 5M parameters, about 15 minutes), `--size tiny` (about 14M parameters, about an hour) or `--size small` (about 30M, smarter, needs about twice as long).

**On your own PC:** with an NVIDIA graphics card, run `pip install -r one/requirements.txt`, then `python one/data.py --wiki`, `python one/train.py`, and `python one/export.py`.

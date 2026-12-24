"""Reads the police radio's clauses aloud with omnivoice-bg, a Bulgarian voice model that takes stress marks.

  python scripts/voices/record.py <model folder> <refs.json> [name ...]

Run `npm run build-voices` first (it writes the clauses) and after (it packs the recordings).
refs.json gives each speaker a voice to follow: {"dispatch": ["voice.wav", "its words"], ...}.
Only clauses with no recording yet are read, or the ones named, those with another seed (SEED).
"""
import json, os, pathlib, sys, time

import soundfile as sf
import torch
from omnivoice import OmniVoice

cache = pathlib.Path(__file__).resolve().parents[1] / ".cache" / "voices"
model, refs, names = sys.argv[1], json.load(open(sys.argv[2])), set(sys.argv[3:])
seed = int(os.environ.get("SEED", "7"))
todo = [c for c in json.load(open(cache / "clauses.json")) if (c["name"] in names if names else not (cache / f"{c['name']}.wav").exists())]
device = "mps" if torch.backends.mps.is_available() else "cpu"
voice = OmniVoice.from_pretrained(model, device_map=device, dtype=torch.float32)
start = time.time()
for i, c in enumerate(todo):
    torch.manual_seed(seed)
    ref, words = refs[c["who"]]
    wave = voice.generate(text=c["text"], ref_audio=ref, ref_text=words)[0]
    part = cache / f"{c['name']}.part.wav"
    sf.write(str(part), wave, 24000)
    part.rename(cache / f"{c['name']}.wav")
    if i % 20 == 0:
        print(f"{i + 1}/{len(todo)} in {time.time() - start:.0f} s", flush=True)
print(f"done: {len(todo)} in {time.time() - start:.0f} s", flush=True)

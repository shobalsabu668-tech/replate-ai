"""Generate the narration with Kokoro (local, open-weight TTS).

Writes one WAV per line to work/narration/ and work/narration/manifest.json
with each line's length, caption, chapter label (kicker) and source note.
record.mjs times the film from the manifest; compose.mjs mixes the WAVs.

    python tts.py            # every line
    python tts.py --check    # print the phonemes Kokoro will speak, no audio
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
# kokoro-v1.0.onnx and voices-v1.0.bin (github.com/thewh1teagle/kokoro-onnx releases, "model-files-v1.0").
MODELS = Path(os.environ.get("KOKORO_DIR", HERE / "models"))
OUT = HERE / "work" / "narration"


def main() -> None:
    plan = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    kokoro = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    if "--check" in sys.argv:
        from kokoro_onnx.tokenizer import Tokenizer

        tok = Tokenizer()
        for scene in plan["scenes"]:
            for line in scene["lines"]:
                print(f"{scene['id']}: {tok.phonemize(line.get('say', line['cap']), 'en-us')}")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []
    total = 0.0
    for scene in plan["scenes"]:
        for i, line in enumerate(scene["lines"]):
            samples, sr = kokoro.create(line.get("say", line["cap"]), voice=plan["voice"], speed=plan["speed"], lang="en-us")
            samples = samples.astype(np.float32)
            # Trim near-silence at both ends so cue times mean "the voice starts now".
            loud = np.flatnonzero(np.abs(samples) > 0.01)
            if loud.size:
                samples = samples[max(0, loud[0] - int(0.03 * sr)) : loud[-1] + int(0.08 * sr)]
            name = f"{scene['id']}-{i:02d}.wav"
            sf.write(OUT / name, samples, sr, subtype="PCM_16")
            seconds = round(len(samples) / sr, 3)
            total += seconds
            manifest.append(
                {
                    "scene": scene["id"],
                    "index": i,
                    "file": name,
                    "seconds": seconds,
                    "text": line["cap"],
                    "kicker": line.get("kicker"),
                    "note": line.get("note"),
                }
            )
            print(f"{scene['id']}-{i}: {seconds:5.2f}s  {line['cap'][:70]}")
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"{len(manifest)} lines, {total:.1f}s of speech")


if __name__ == "__main__":
    main()

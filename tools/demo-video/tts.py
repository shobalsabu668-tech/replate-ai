"""Generate narration with Kokoro (local, open-weight TTS) and a timing plan.

For each scene: one WAV per line, a scene WAV (lead-in, lines separated by
gaps, tail), and timings.json with each caption's start/end in scene time.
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
OUT = HERE / "audio"
LEAD_IN = 0.45  # silence before the first line of a scene
GAP = 0.32  # between lines
TAIL = 0.75  # after the last line


def main() -> None:
    plan = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    only = set(sys.argv[1:])
    kokoro = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    OUT.mkdir(exist_ok=True)
    timings = {}
    if (HERE / "timings.json").exists():
        timings = json.loads((HERE / "timings.json").read_text(encoding="utf-8"))
    for scene in plan["scenes"]:
        if only and scene["id"] not in only:
            continue
        sr = 24000
        parts = [np.zeros(int(LEAD_IN * sr), dtype=np.float32)]
        t = LEAD_IN
        cues = []
        for i, line in enumerate(scene["lines"]):
            samples, sr = kokoro.create(line["say"], voice=plan["voice"], speed=plan["speed"], lang="en-us")
            samples = samples.astype(np.float32)
            sf.write(OUT / f"{scene['id']}-{i:02d}.wav", samples, sr)
            dur = len(samples) / sr
            cues.append({"start": round(t, 3), "end": round(t + dur, 3), "cap": line["cap"]})
            parts.append(samples)
            t += dur
            if i < len(scene["lines"]) - 1:
                parts.append(np.zeros(int(GAP * sr), dtype=np.float32))
                t += GAP
        parts.append(np.zeros(int(TAIL * sr), dtype=np.float32))
        t += TAIL
        audio = np.concatenate(parts)
        sf.write(OUT / f"{scene['id']}.wav", audio, sr)
        timings[scene["id"]] = {"duration": round(len(audio) / sr, 3), "cues": cues}
        print(f"{scene['id']}: {len(audio) / sr:.1f}s, {len(cues)} lines")
    (HERE / "timings.json").write_text(json.dumps(timings, indent=2), encoding="utf-8")
    total = sum(v["duration"] for v in timings.values())
    print(f"total narration: {total:.1f}s")


if __name__ == "__main__":
    main()

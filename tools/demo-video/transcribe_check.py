"""Transcribe the finished video's narration with a local Whisper model and compare it word by word
with the script in narration.json.

    python transcribe_check.py [path/to/video.mp4]   (default: work/final/REPLATE-AI-demo.mp4)
"""

from __future__ import annotations

import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
import soundfile as sf
from faster_whisper import WhisperModel

HERE = Path(__file__).resolve().parent
NUMBERS = {
    "2022": "twenty twenty two",
    "290": "two hundred and ninety",
    "210": "two hundred and ten",
}


def words(text: str) -> list[str]:
    text = text.lower().replace("-", " ").replace("’", "'")
    text = re.sub(r"[^a-z0-9' ]+", " ", text)
    out = []
    for w in text.split():
        out += NUMBERS.get(w, w).split()
    return out


def main() -> None:
    video = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "work" / "final" / "REPLATE-AI-demo.mp4"
    plan = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    script = words(" ".join(line.get("say", line["cap"]) for scene in plan["scenes"] for line in scene["lines"]))
    wav16 = HERE / "work" / "narration-16k.wav"
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000", str(wav16)], check=True)
    samples, _ = sf.read(wav16, dtype="float32")
    model = WhisperModel("small.en", device="cpu", compute_type="int8")
    segments, _ = model.transcribe(samples, beam_size=5, vad_filter=False)
    heard_text = " ".join(s.text for s in segments)
    (HERE / "work" / "transcript.txt").write_text(heard_text, encoding="utf-8")
    heard = words(heard_text)
    sm = difflib.SequenceMatcher(a=script, b=heard, autojunk=False)
    errors = 0
    for op, a0, a1, b0, b1 in sm.get_opcodes():
        if op == "equal":
            continue
        errors += max(a1 - a0, b1 - b0)
        ctx = " ".join(script[max(0, a0 - 4) : a0])
        print(f"{op:8s} script: {' '.join(script[a0:a1])!r:40s} heard: {' '.join(heard[b0:b1])!r:40s} after: ...{ctx}")
    print(f"\nscript words {len(script)}, heard {len(heard)}, word differences {errors} ({errors / len(script):.1%})")


if __name__ == "__main__":
    main()

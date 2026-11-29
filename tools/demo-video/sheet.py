"""Contact sheet: frames at each cue's start, middle and end, labelled with time and caption."""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
timings = json.loads((HERE / "timings.json").read_text(encoding="utf-8"))

def frame_at(scene, t):
    meta = json.loads((HERE / "frames" / scene / "frames.json").read_text())
    t_abs = meta["t0"] + t
    best = meta["frames"][0]
    for f in meta["frames"]:
        if f["t"] <= t_abs: best = f
        else: break
    return HERE / "frames" / scene / best["file"]

for scene in sys.argv[1:]:
    cues = timings[scene]["cues"]
    meta = json.loads((HERE / "frames" / scene / "frames.json").read_text())
    marks = meta.get("marks") or [c["start"] for c in cues]
    shots = []
    for i, c in enumerate(cues):
        s0 = marks[i]; d = c["end"] - c["start"]
        for label, t in (("start", s0 + 0.3), ("mid", s0 + d / 2), ("end", s0 + d - 0.2)):
            shots.append((f"cue {i} {label} t={t:.1f}s", t))
    shots.append(("scene end", meta["t1"] - meta["t0"] - 0.2))
    W, H, cols = 640, 360, 3
    rows = (len(shots) + cols - 1) // cols
    sheet = Image.new("RGB", (W * cols, (H + 28) * rows), "white")
    d = ImageDraw.Draw(sheet)
    for k, (label, t) in enumerate(shots):
        im = Image.open(frame_at(scene, t)).convert("RGB").resize((W, H))
        x, y = (k % cols) * W, (k // cols) * (H + 28)
        sheet.paste(im, (x, y + 28))
        d.text((x + 6, y + 6), label, fill="black")
    out = HERE / f"sheet-{scene}.jpg"
    sheet.save(out, quality=85)
    print(out)

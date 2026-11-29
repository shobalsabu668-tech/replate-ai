"""Assemble the demo video.

1. Per scene: the recorded frames become a constant-30-fps clip with caption,
   chapter and card overlays and short fades (lossless-ish intermediate).
2. One narration track: each line's WAV placed at the time the recorder
   marked for it, scene by scene, then loudness-normalised (two-pass, -16 LUFS).
3. Final H.264 + AAC MP4, plus an .srt caption file and a thumbnail.
"""

from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
FF = imageio_ffmpeg.get_ffmpeg_exe()
FRAMES, AUDIO, OVER, BUILD = HERE / "frames", HERE / "audio", HERE / "overlays", HERE / "build"
FPS = 30
SR = 24000
# Standard web video: limited range, BT.709 (screen frames arrive as full-range JPEG).
COLOR = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
CHIP_SCENES = {"s04-predict", "s05-list-match", "s06-recipient", "s07-verify", "s08-waste", "s09-analyst", "s10-admin"}


def run(args: list[str]) -> str:
    proc = subprocess.run([FF, "-hide_banner", "-y", *args], capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr[-3000:])
    return proc.stderr


def srt_time(t: float) -> str:
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main() -> None:
    narration = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    timings = json.loads((HERE / "timings.json").read_text(encoding="utf-8"))
    order = [s["id"] for s in narration["scenes"]]
    BUILD.mkdir(exist_ok=True)

    track: list[np.ndarray] = []
    srt: list[str] = []
    offset = 0.0
    clips: list[Path] = []
    for n, scene in enumerate(order):
        meta = json.loads((FRAMES / scene / "frames.json").read_text())
        cues = timings[scene]["cues"]
        marks = meta.get("marks") or [c["start"] for c in cues]
        frames = meta["frames"]
        t0 = meta["t0"]
        n_frames = max(1, round((meta["t1"] - t0) * FPS))
        dur = n_frames / FPS

        # 1a. Frame list with real timings (variable frame rate in, constant out).
        starts = [0.0]
        for f in frames[1:]:
            starts.append(max(starts[-1], f["t"] - t0))
        lines = ["ffconcat version 1.0"]
        for k, f in enumerate(frames):
            end = starts[k + 1] if k + 1 < len(frames) else dur
            lines += [f"file '{(FRAMES / scene / f['file']).as_posix()}'", f"duration {max(0.001, end - starts[k]):.6f}"]
        lines.append(f"file '{(FRAMES / scene / frames[-1]['file']).as_posix()}'")
        concat = BUILD / f"{scene}.ffconcat"
        concat.write_text("\n".join(lines), encoding="utf-8")

        # 1b. Overlays: [png, start, end].
        overlays: list[tuple[Path, float, float]] = []
        line_durs = [c["end"] - c["start"] for c in cues]
        for i, c in enumerate(cues):
            a = max(0.0, marks[i] - 0.05)
            nxt = marks[i + 1] - 0.05 if i + 1 < len(cues) else dur - 0.15
            b = min(nxt, marks[i] + line_durs[i] + 0.7)
            overlays.append((OVER / f"cap-{scene}-{i}.png", a, b))
            # Captions, in global time.
            srt.append(f"{len(srt) + 1}\n{srt_time(offset + marks[i])} --> {srt_time(offset + marks[i] + line_durs[i] + 0.25)}\n{c['cap']}\n")
        if scene in CHIP_SCENES:
            overlays.append((OVER / f"chip-{scene}.png", 0.0, dur))
        if scene == "s04-predict":
            overlays.append((OVER / "card-backtest.png", marks[3] - 0.1, dur))

        inputs = ["-f", "concat", "-safe", "0", "-i", concat.as_posix()]
        for png, _, _ in overlays:
            inputs += ["-loop", "1", "-framerate", str(FPS), "-t", f"{dur:.3f}", "-i", png.as_posix()]
        chain = [f"[0:v]fps={FPS},scale=1920:1080:flags=lanczos,format=rgba,trim=duration={dur:.4f},setpts=PTS-STARTPTS[b0]"]
        for k, (_, a, b) in enumerate(overlays):
            chain.append(f"[b{k}][{k + 1}:v]overlay=0:0:format=auto:enable='between(t,{a:.3f},{b:.3f})'[b{k + 1}]")
        fade_in = 0.6 if n == 0 else 0.22
        fade_out = 1.2 if n == len(order) - 1 else 0.22
        chain.append(
            f"[b{len(overlays)}]scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:st=0:d={fade_in},fade=t=out:st={dur - fade_out:.3f}:d={fade_out}[v]"
        )
        clip = BUILD / f"{scene}.mkv"
        run([*inputs, "-filter_complex", ";".join(chain), "-map", "[v]", "-frames:v", str(n_frames),
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "10", "-pix_fmt", "yuv420p", *COLOR, "-r", str(FPS), clip.as_posix()])
        clips.append(clip)

        # 2. Scene narration: each line at its mark, exactly `dur` long.
        audio = np.zeros(int(round(dur * SR)), dtype=np.float32)
        for i in range(len(cues)):
            w, sr = sf.read(AUDIO / f"{scene}-{i:02d}.wav", dtype="float32")
            assert sr == SR
            s = int(round(marks[i] * SR))
            seg = w[: max(0, len(audio) - s)]
            audio[s : s + len(seg)] += seg
            if len(seg) < len(w):
                print(f"  warning: {scene} line {i} cut by {(len(w) - len(seg)) / SR:.2f}s")
        track.append(audio)
        print(f"{scene}: {dur:6.2f}s  starts at {offset:7.2f}s")
        offset += dur

    # Video: join the clips (same codec settings, so stream copy is exact).
    listing = BUILD / "clips.txt"
    listing.write_text("\n".join(f"file '{c.as_posix()}'" for c in clips), encoding="utf-8")
    joined = BUILD / "video.mkv"
    run(["-f", "concat", "-safe", "0", "-i", listing.as_posix(), "-c", "copy", joined.as_posix()])

    # Audio: two-pass loudness normalisation to -16 LUFS, true peak -1.5 dB.
    raw = BUILD / "narration.wav"
    sf.write(raw, np.concatenate(track), SR)
    log = run(["-i", raw.as_posix(), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])
    m = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", log, re.S).group(0))
    norm = BUILD / "narration-norm.wav"
    run(["-i", raw.as_posix(), "-af",
         f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
         f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample=48000",
         "-ar", "48000", norm.as_posix()])

    final = HERE / "REPLATE-AI-demo.mp4"
    run(["-i", joined.as_posix(), "-i", norm.as_posix(), "-map", "0:v", "-map", "1:a",
         "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-tune", "animation", "-profile:v", "high", "-pix_fmt", "yuv420p", *COLOR,
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", final.as_posix()])
    (HERE / "REPLATE-AI-demo.srt").write_text("\n".join(srt), encoding="utf-8")
    first = json.loads((FRAMES / "s01-title" / "frames.json").read_text())["frames"][-1]["file"]
    shutil.copy(FRAMES / "s01-title" / first, HERE / "REPLATE-AI-thumbnail.jpg")
    print(f"total {offset:.2f}s -> {final}")


if __name__ == "__main__":
    main()

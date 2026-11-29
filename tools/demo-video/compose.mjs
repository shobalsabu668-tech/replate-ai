// Edit the REPLATE AI demo from the recorder's capture and timeline:
//  1. sync    find the magenta sync flashes in capture.mkv and fit capture time = a · wall time + b
//  2. stills  render chosen output times to PNG for checking:   node compose.mjs stills 1,12.5,60
//  3. render  compose every frame (the window on a dark backdrop, camera moves, dissolves at cuts,
//             end card), then encode with burned-in captions and the narration:   node compose.mjs render
//
// work/repairs.json (optional, take-specific, capture seconds) fixes things that got into a take:
//   { "patches": [{ "from": 145.52, "to": 152.25, "src": 145.2, "rect": [40, 0, 550, 615] }],
//     "drops":   [{ "from": 152.25, "to": 153.02 }] }
// A patch copies `rect` (x, y, w, h in window pixels) from the frame at `src` over every frame in
// [from, to); a drop removes that stretch of the capture and dissolves across the gap.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createCanvas, ImageData, loadImage } from "@napi-rs/canvas";
import { FF, WORK } from "./brave.mjs";

const FINAL = WORK + "final/";
const OUTFILE = FINAL + "REPLATE-AI-demo.mp4";
const W = 1920, H = 1080, CW = 1920, CH = 1032, FPS = 60, FB = CW * CH * 4;
const S0 = 0.94; // base framing: the window at 94% with the backdrop around it
const CARD = { s: 0.47, ox: W - 90 - CW * 0.47, oy: 292 }; // window position on the end card
const XF_CUT = 0.4, XF_DROP = 0.22; // dissolve lengths (s)

const tl = JSON.parse(readFileSync(WORK + "timeline.json", "utf8"));
const manifest = JSON.parse(readFileSync(WORK + "narration/manifest.json", "utf8"));
const repairs = existsSync(WORK + "repairs.json") ? JSON.parse(readFileSync(WORK + "repairs.json", "utf8")) : { patches: [], drops: [] };
const mode = process.argv[2] ?? "render";
mkdirSync(FINAL, { recursive: true });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const easeIO = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);

// ---------------------------------------------------------------- 1. sync
function sync() {
  const cache = WORK + "sync.json";
  const st = statSync(WORK + "capture.mkv");
  const key = `${st.size}-${Math.round(st.mtimeMs)}`;
  if (existsSync(cache) && mode !== "sync") {
    const c = JSON.parse(readFileSync(cache, "utf8"));
    if (c.key === key) return c;
  }
  console.log("finding sync flashes…");
  const r = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-i", WORK + "capture.mkv", "-vf", "fps=60,crop=16:16:952:592,scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
  const px = r.stdout;
  const frames = px.length / 3;
  const runs = [];
  let prev = false;
  for (let i = 0; i < frames; i++) {
    const m = px[3 * i] > 200 && px[3 * i + 1] < 70 && px[3 * i + 2] > 200;
    if (m && !prev) runs.push(i);
    prev = m;
  }
  const fl = tl.flashes;
  console.log(`capture frames ${frames} (${(frames / FPS).toFixed(1)}s), flashes logged ${fl.length}, found ${runs.length}`);
  if (runs.length !== fl.length) throw new Error("flash count mismatch: " + JSON.stringify(runs));
  const xs = fl, ys = runs.map((i) => i / FPS);
  const mx = xs.reduce((p, q) => p + q) / xs.length, my = ys.reduce((p, q) => p + q) / ys.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const a = xs.length > 1 ? sxy / sxx : 1;
  const b = my - a * mx;
  const res = xs.map((x, i) => +((a * x + b - ys[i]) * 1000).toFixed(1));
  console.log(`fit a=${a.toFixed(6)} residuals ms: ${res.join(", ")}`);
  const out = { a, b, frames, runs, key };
  writeFileSync(cache, JSON.stringify(out));
  return out;
}
const { a, b } = sync();
if (mode === "sync") process.exit(0);
const capIndex = (w) => Math.round((a * w + b) * FPS);
const wallOf = (c) => (c - b) / a; // capture seconds → wall clock

// ---------------------------------------------------------------- timeline (with drops)
const segs = [];
for (const s of tl.segments) {
  let pieces = [{ start: s.start, end: s.end, scene: s.scene, xf: XF_CUT }];
  for (const d of repairs.drops ?? []) {
    const d0 = wallOf(d.from), d1 = wallOf(d.to);
    pieces = pieces.flatMap((p) => (d0 > p.start && d1 < p.end ? [{ ...p, end: d0 }, { ...p, start: d1, xf: XF_DROP }] : [p]));
  }
  segs.push(...pieces);
}
segs[0].xf = 0;
const offs = [];
let total = 0;
for (const s of segs) { offs.push(total); total += s.end - s.start; }
/** Wall clock → output time (the nearest kept moment if it falls in a dropped stretch). */
const toOut = (t) => {
  let k = segs.findIndex((s) => t >= s.start - 1e-6 && t <= s.end + 1e-6);
  if (k < 0) {
    k = segs.findIndex((s) => s.start > t);
    if (k < 0) throw new Error("time outside segments: " + t);
    return offs[k];
  }
  return offs[k] + (t - segs[k].start);
};
if (mode === "cues") {
  for (const c of tl.cues) console.log(`${toOut(c.t).toFixed(2).padStart(7)}s  ${c.scene}-${c.index}`);
  console.log(`${total.toFixed(2)}s total; segment starts: ${offs.map((o) => o.toFixed(2)).join(", ")}`);
  process.exit(0);
}
/** Output time → { k, w } (segment and wall-clock time). */
function wallAt(T) {
  let k = 0;
  while (k < segs.length - 1 && T >= offs[k + 1]) k++;
  return { k, w: segs[k].start + (T - offs[k]) };
}

// ---------------------------------------------------------------- camera
const cams = [...tl.camera].sort((p, q) => p.t - q.t);
const BASE = { z: 1, cx: 960, cy: 516 };
function interp(e, w) {
  const u = easeIO(clamp((w - e.t) / Math.max(0.001, e.ms / 1000), 0, 1));
  return { z: lerp(e.from.z, e.z, u), cx: lerp(e.from.cx, e.cx, u), cy: lerp(e.from.cy, e.cy, u) };
}
for (let j = 0; j < cams.length; j++) cams[j].from = j === 0 ? BASE : interp(cams[j - 1], cams[j].t);
function camAt(w) {
  let j = -1;
  for (let i = 0; i < cams.length && cams[i].t <= w; i++) j = i;
  return j < 0 ? BASE : interp(cams[j], w);
}
const endcardAt = tl.marks.find((m) => m.name === "endcard")?.t ?? Infinity;

/** Where the window goes for output time T: scale, top-left, opacity. */
function placement(T) {
  const { w } = wallAt(T);
  const c = camAt(w);
  const s = S0 * c.z;
  const ww = CW * s, hh = CH * s;
  const ox = clamp(960 - c.cx * s, Math.min(0, W - ww), Math.max(0, W - ww));
  const oy = clamp(540 - c.cy * s, Math.min(0, H - hh), Math.max(0, H - hh));
  let p = { s, ox, oy, alpha: 1 };
  // End card: the window slides to the right and shrinks.
  if (w >= endcardAt) {
    const u = easeIO(clamp((w - endcardAt) / 1.2, 0, 1));
    p = { s: lerp(p.s, CARD.s, u), ox: lerp(p.ox, CARD.ox, u), oy: lerp(p.oy, CARD.oy, u), alpha: 1 };
  }
  // Opening: Brave's window opens onto the backdrop.
  if (T < 1.0) {
    const u = easeOut(clamp((T - 0.1) / 0.8, 0, 1));
    const m = 0.9 + 0.1 * u;
    p = { s: p.s * m, ox: 960 - (960 - p.ox) * m, oy: 540 - (540 - p.oy) * m, alpha: clamp((T - 0.1) / 0.45, 0, 1) };
  }
  return p;
}

// ---------------------------------------------------------------- artwork
function makeBackground() {
  const c = createCanvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = "#0a120e";
  g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
  };
  glow(240, 120, 1000, "rgba(199,232,155,0.11)"); // lime
  glow(1760, 1000, 1100, "rgba(227,162,59,0.10)"); // saffron
  glow(1500, 80, 700, "rgba(243,239,230,0.04)");
  g.fillStyle = "rgba(243,239,230,0.035)";
  for (let y = 18; y < H; y += 34) for (let x = 18; x < W; x += 34) { g.beginPath(); g.arc(x, y, 1.1, 0, Math.PI * 2); g.fill(); }
  const v = g.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 1250);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  return c;
}
const PAD = 160;
function makeShadow() {
  const c = createCanvas(CW + 2 * PAD, CH + 2 * PAD);
  const g = c.getContext("2d");
  g.shadowColor = "rgba(0,0,0,0.62)";
  g.shadowBlur = 80;
  g.shadowOffsetY = 30;
  g.fillStyle = "#000";
  g.beginPath();
  g.roundRect(PAD, PAD, CW, CH, 16);
  g.fill();
  return c;
}

/** One decoded capture frame (RGBA) at capture time `t`. */
function captureFrame(t) {
  const r = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-ss", t.toFixed(4), "-i", WORK + "capture.mkv", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: FB * 2 });
  return r.stdout.subarray(0, FB);
}

class Composer {
  async init() {
    this.bg = makeBackground();
    this.shadow = makeShadow();
    this.win = createCanvas(CW, CH);
    this.wctx = this.win.getContext("2d");
    this.out = createCanvas(W, H);
    this.ctx = this.out.getContext("2d");
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";
    this.prev = createCanvas(W, H); // last frame of the previous segment, for dissolves
    this.pctx = this.prev.getContext("2d");
    this.layers = [];
    for (const [id, delay] of [["L1", 0.55], ["L2", 0.95], ["L3", 1.35]]) {
      this.layers.push({ img: await loadImage(WORK + `endcard/${id}.png`), delay });
    }
    this.patches = (repairs.patches ?? []).map((p) => ({ ...p, img: new ImageData(new Uint8ClampedArray(captureFrame(p.src)), CW, CH) }));
  }
  /** Load a capture frame (and apply any patch for its capture time). */
  setFrame(buf, capT) {
    this.wctx.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer, buf.byteOffset, FB), CW, CH), 0, 0);
    for (const p of this.patches) {
      if (capT >= p.from && capT < p.to) {
        const [x, y, w, h] = p.rect;
        this.wctx.putImageData(p.img, 0, 0, x, y, w, h);
      }
    }
  }
  snapshot() {
    this.pctx.drawImage(this.out, 0, 0);
  }
  draw(T) {
    const g = this.ctx;
    const p = placement(T);
    const ww = CW * p.s, hh = CH * p.s;
    const r = Math.max(9, (14 * p.s) / S0);
    g.globalAlpha = 1;
    g.drawImage(this.bg, 0, 0);
    const covers = p.ox <= 0 && p.oy <= 0 && p.ox + ww >= W && p.oy + hh >= H;
    if (!covers) {
      g.globalAlpha = p.alpha;
      g.drawImage(this.shadow, p.ox - PAD * p.s, p.oy - PAD * p.s, (CW + 2 * PAD) * p.s, (CH + 2 * PAD) * p.s);
    }
    g.save();
    g.globalAlpha = p.alpha;
    g.beginPath();
    g.roundRect(p.ox, p.oy, ww, hh, r);
    g.clip();
    g.drawImage(this.win, p.ox, p.oy, ww, hh);
    g.restore();
    if (!covers) {
      g.globalAlpha = p.alpha * 0.9;
      g.strokeStyle = "rgba(255,255,255,0.12)";
      g.lineWidth = 1.25;
      g.beginPath();
      g.roundRect(p.ox + 0.5, p.oy + 0.5, ww - 1, hh - 1, r);
      g.stroke();
    }
    // End-card text, revealed in three steps.
    const { k, w } = wallAt(T);
    if (w >= endcardAt) {
      for (const l of this.layers) {
        const u = easeOut(clamp((w - endcardAt - l.delay) / 0.7, 0, 1));
        if (u <= 0) continue;
        g.globalAlpha = u;
        g.drawImage(l.img, 0, (1 - u) * 22);
      }
    }
    // Dissolve from the previous segment's last frame.
    const xf = segs[k].xf;
    if (k > 0 && xf > 0 && T - offs[k] < xf) {
      g.globalAlpha = 1 - easeIO((T - offs[k]) / xf);
      g.drawImage(this.prev, 0, 0);
    }
    g.globalAlpha = 1;
    return this.out;
  }
}

// ---------------------------------------------------------------- frames from the capture
/** Reads fixed-size frames from a stream, with backpressure. */
function frameReader(stream) {
  const chunks = [];
  let have = 0, ended = false, wake = null;
  stream.on("data", (c) => {
    chunks.push(c);
    have += c.length;
    if (have > FB * 4) stream.pause();
    if (wake) { const f = wake; wake = null; f(); }
  });
  stream.on("end", () => { ended = true; if (wake) { const f = wake; wake = null; f(); } });
  return async (target) => {
    while (have < FB) {
      if (ended) return false;
      stream.resume();
      await new Promise((r) => (wake = r));
    }
    let off = 0;
    while (off < FB) {
      const c = chunks[0];
      const take = Math.min(c.length, FB - off);
      c.copy(target, off, 0, take);
      off += take;
      if (take === c.length) chunks.shift();
      else chunks[0] = c.subarray(take);
    }
    have -= FB;
    if (have < FB * 2) stream.resume();
    return true;
  };
}

// ---------------------------------------------------------------- captions + audio
const assColor = (hex) => `&H${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();
function buildCaptionsAndAudio() {
  const RATE = 24000;
  const pcm = new Float32Array(Math.ceil((total + 0.5) * RATE));
  const readWav = (file) => {
    const buf = readFileSync(WORK + "narration/" + file);
    let off = 12, data = null;
    while (off < buf.length) {
      const id = buf.toString("ascii", off, off + 4), size = buf.readUInt32LE(off + 4);
      if (id === "data") { data = buf.subarray(off + 8, off + 8 + size); break; }
      off += 8 + size;
    }
    const out = new Float32Array(data.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2) / 32768;
    return out;
  };
  const subs = [];
  for (const c of tl.cues) {
    const m = manifest.find((x) => x.scene === c.scene && x.index === c.index);
    const at = toOut(c.t);
    const samples = readWav(m.file);
    const start = Math.round(at * RATE);
    for (let i = 0; i < samples.length && start + i < pcm.length; i++) pcm[start + i] += samples[i];
    subs.push({ start: at, end: at + m.seconds + 0.3, text: m.text, kicker: m.kicker, note: m.note });
  }
  const wav = Buffer.alloc(44 + pcm.length * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length * 2, 4); wav.write("WAVE", 8);
  wav.write("fmt ", 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  writeFileSync(WORK + "narration.wav", wav);

  subs.sort((p, q) => p.start - q.start);
  for (let i = 0; i + 1 < subs.length; i++) subs[i].end = Math.min(subs[i].end, subs[i + 1].start - 0.05);
  const ts = (s) => {
    const cs = Math.round(s * 100);
    return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
  };
  const esc = (t) => t.replace(/\{/g, "(").replace(/\}/g, ")");
  const ass = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1920",
    "PlayResY: 1080",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Cap,Segoe UI,40,&H00FFFFFF,&H00FFFFFF,&HFF000000,&H2A0E140F,0,0,0,0,100,100,0,0,4,13,0,2,190,190,40,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...subs.map((s) => {
      const kicker = s.kicker ? `{\\fs25\\b1\\fsp5\\c${assColor("#c7e89b")}}${esc(s.kicker.toUpperCase())}\\N{\\r}` : "";
      const note = s.note ? `\\N{\\fs25\\c${assColor("#b9c4bd")}}${esc(s.note)}` : "";
      return `Dialogue: 0,${ts(s.start)},${ts(s.end)},Cap,,0,0,0,,${kicker}${esc(s.text)}${note}`;
    }),
  ].join("\n");
  writeFileSync(WORK + "captions.ass", ass);
  // Plain captions too, for uploading alongside the video.
  const srtTs = (s) => {
    const ms = Math.round(s * 1000);
    const p = (n, w = 2) => String(n).padStart(w, "0");
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  const plain = subs
    .map((s, i) => `${i + 1}\n${srtTs(s.start)} --> ${srtTs(s.end)}\n${s.kicker ? s.kicker.toUpperCase() + " · " : ""}${s.text}${s.note ? `\n(${s.note})` : ""}\n`)
    .join("\n");
  writeFileSync(FINAL + "REPLATE-AI-demo.srt", plain);
  // Captions use Segoe UI from Windows' font folder (libass reads fonts from work/fonts).
  mkdirSync(WORK + "fonts", { recursive: true });
  for (const f of ["segoeui.ttf", "segoeuib.ttf"]) if (!existsSync(WORK + "fonts/" + f)) copyFileSync(`C:/Windows/Fonts/${f}`, WORK + "fonts/" + f);
  return subs;
}

/** First loudnorm pass over the narration: measured values for a linear second pass. */
function measureLoudness() {
  const r = spawnSync(FF, ["-hide_banner", "-i", WORK + "narration.wav", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8" });
  const j = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf("{"), r.stderr.lastIndexOf("}") + 1));
  return `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
}

// ---------------------------------------------------------------- main
const comp = new Composer();
await comp.init();
console.log(`output ${total.toFixed(2)}s in ${segs.length} segments: ${segs.map((s) => `${s.scene} ${(s.end - s.start).toFixed(1)}s`).join(", ")}`);

if (mode === "stills") {
  const times = (process.argv[3] ?? "1").split(",").map(Number);
  const dir = WORK + "stills/";
  mkdirSync(dir, { recursive: true });
  for (const T of times) {
    const { k, w } = wallAt(T);
    const i = capIndex(w);
    comp.setFrame(captureFrame(i / FPS), i / FPS);
    if (k > 0) comp.pctx.clearRect(0, 0, W, H);
    writeFileSync(`${dir}T${T.toFixed(2)}.png`, comp.draw(T).encodeSync("png"));
    console.log("still", T, "→ capture", (i / FPS).toFixed(2));
  }
  process.exit(0);
}

// render
buildCaptionsAndAudio();
const af = [`afade=t=out:st=${(total - 1.3).toFixed(2)}:d=1.3`, measureLoudness(), "aresample=48000"].join(",");
const N = Math.floor(total * FPS);
const ranges = segs.map((s) => [Math.max(0, capIndex(s.start) - 2), capIndex(s.end) + 2]);
for (let k = 1; k < ranges.length; k++) if (ranges[k][0] <= ranges[k - 1][1]) ranges[k][0] = ranges[k - 1][1] + 1;
const selected = [];
for (const [x, y] of ranges) for (let i = x; i <= y; i++) selected.push(i);
const sel = ranges.map(([x, y]) => `between(n,${x},${y})`).join("+");
console.log(`${N} frames from ${selected.length} capture frames, ${tl.cues.length} lines`);

const dec = spawn(FF, ["-hide_banner", "-loglevel", "error", "-i", WORK + "capture.mkv", "-vf", `fps=60,select='${sel}'`, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { stdio: ["ignore", "pipe", "inherit"] });
const read = frameReader(dec.stdout);

const fadeOut = (total - 1.3).toFixed(2);
const vf = [
  "subtitles=captions.ass:fontsdir=fonts",
  "fade=t=in:st=0:d=0.35",
  `fade=t=out:st=${fadeOut}:d=1.3`,
  "scale=out_color_matrix=bt709:out_range=tv",
  "format=yuv420p",
].join(",");
const enc = spawn(
  FF,
  [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
    "-i", "narration.wav",
    "-vf", vf, "-af", af,
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-r", String(FPS), "-g", "120", "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "192k",
    "-t", total.toFixed(3), "-movflags", "+faststart",
    OUTFILE,
  ],
  { cwd: WORK, stdio: ["pipe", "inherit", "inherit"] },
);
const write = (buf) => new Promise((res) => (enc.stdin.write(buf) ? res() : enc.stdin.once("drain", res)));

const frame = Buffer.alloc(FB);
let ptr = -1;
let lastK = 0;
const t0 = Date.now();
for (let n = 0; n < N; n++) {
  const T = n / FPS;
  const { k, w } = wallAt(T);
  if (k !== lastK) { comp.snapshot(); lastK = k; }
  const want = capIndex(w);
  let changed = false;
  while (ptr < 0 || (ptr + 1 < selected.length && selected[ptr] < want)) {
    if (!(await read(frame))) break;
    ptr++;
    changed = true;
  }
  if (changed) comp.setFrame(frame, selected[ptr] / FPS);
  await write(comp.draw(T).data());
  if (n % 1200 === 0) console.log(`frame ${n}/${N}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
enc.stdin.end();
dec.kill();
await new Promise((r) => enc.on("exit", r));
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s → ${OUTFILE}`);

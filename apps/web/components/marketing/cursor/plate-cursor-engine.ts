/**
 * The public site's pointer: the logo's open plate rim, in 3D, drawn on one
 * fixed 2D canvas. The rim trails the pointer on a spring, leans into the
 * motion and spins with it, and spills grains through the gap in its rim:
 * the home page's story in miniature. Over anything clickable the ring
 * closes, like the logo's once food has been handed over. A press squashes
 * it and sends out a ripple; a click throws up a handful of grains. A small
 * grain always marks the exact hotspot.
 *
 * Decorative only: the canvas is aria-hidden, ignores pointer events and
 * never changes how the page handles input. plate-cursor.tsx starts it only
 * for a mouse-like pointer without reduced motion or forced colours, and
 * text fields keep the system I-beam (see plate-cursor.css).
 */

type RGB = readonly [number, number, number];

interface Grain {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Long axis (unit vector) and angular velocity (axis × rad/s): grains tumble as they fall. */
  ax: number;
  ay: number;
  az: number;
  wx: number;
  wy: number;
  wz: number;
  age: number;
  life: number;
  len: number;
  rad: number;
  rgb: RGB;
}

/** A ring left behind: the press ripple, or an afterimage of a fast move. */
interface Echo {
  x: number;
  y: number;
  /** The plate's in-plane axes on screen when it was left behind. */
  e1x: number;
  e1y: number;
  e2x: number;
  e2y: number;
  r: number;
  grow: number;
  gap: number;
  spin: number;
  spinRate: number;
  width: number;
  alpha: number;
  age: number;
  life: number;
  rgb: RGB;
}

/** The plate's size and orientation this frame: e1 and e2 span its plane (screen space). */
interface Pose {
  r: number;
  tube: number;
  gap: number;
  /** Screen direction of the plate's underside: where its side wall shows. */
  downX: number;
  downY: number;
  e1x: number;
  e1y: number;
  e1z: number;
  e2x: number;
  e2y: number;
  e2z: number;
}

const TAU = Math.PI * 2;
/** Perspective focal length (CSS px): gentle foreshortening at cursor size. */
const FOCAL = 520;
const RIM_SEGMENTS = 48;
const MAX_GRAINS = 120;
const MAX_ECHOES = 10;
const GRAVITY = 1150;
/** The logo's gap: 70° of the rim left open (components/marketing/plate-ring.tsx). */
const GAP = (70 / 360) * TAU;
/** Where the gap settles at rest, in the plate's plane (−π/2 is the far side). */
const HOME_GAP = -1.15;
/** Resting tilt about the screen's x axis: the plate seen from above, like the hero's three-quarter view. */
const BASE_TILT = 0.92;
/** How deep the rim is (CSS px): its side wall shows below it while the plate is tilted. */
const RIM_DEPTH = 2.4;
/** The hotspot grain's resting angle: along a pointer arrow's shaft. */
const DOT_REST = 0.8;
/** Side of the plate's own canvas (CSS px): room for the hovered ring, its ticks and glow. */
const PLATE_BOX = 104;
/** Largest backing store for the full-screen canvas (a 4K screen at 1×). */
const MAX_PIXELS = 8.3e6;
/** Points around the hotspot (CSS px) that vote on whether the background is dark. */
const SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [-15, 0],
  [15, 0],
  [0, -10],
  [0, 10],
];

/** Set on <html> once the plate replaces the system cursor (plate-cursor.css hides it). */
export const CURSOR_CLASS = "plate-cursor";

/** Text fields keep the system I-beam. The same selector is in plate-cursor.css. */
const TEXT_FIELD =
  'input:not([type="range"],[type="checkbox"],[type="radio"],[type="button"],[type="submit"],[type="reset"],[type="color"],[type="file"],[type="image"]):not(:disabled),textarea:not(:disabled),[contenteditable]:not([contenteditable="false"])';
/** Anything a click acts on: the ring closes over these. */
const PRESSABLE =
  'a[href],button:not(:disabled),[role="button"]:not([aria-disabled="true"]),label,summary,select:not(:disabled),input:is([type="range"],[type="checkbox"],[type="radio"],[type="button"],[type="submit"],[type="reset"]):not(:disabled)';

// Brand colours (app/globals.css).
const LIME: RGB = [199, 232, 155];
const PORCELAIN: RGB = [243, 239, 230];
const SAFFRON: RGB = [227, 162, 59];
const GHOST: RGB = [168, 189, 176];
const CLAY: RGB = [224, 147, 122];
const FOREST: RGB = [21, 61, 43];
const EMERALD: RGB = [16, 106, 64];
const STAGE: RGB = [7, 20, 14];
const PAPER: RGB = [244, 241, 233];

/** The forecast chart's grains (served, surplus, avoidable) plus lime; mostly served. */
const GRAINS_ON_DARK: readonly RGB[] = [PORCELAIN, PORCELAIN, PORCELAIN, LIME, LIME, SAFFRON, SAFFRON, GHOST];
const GRAINS_ON_LIGHT: readonly RGB[] = [FOREST, FOREST, FOREST, EMERALD, EMERALD, SAFFRON, SAFFRON, CLAY];

function unit(x: number, y: number, z: number): [number, number, number] {
  const m = Math.hypot(x, y, z) || 1;
  return [x / m, y / m, z / m];
}
/** Light from the upper left and in front (screen space: x right, y down, z towards the viewer). */
const LIGHT = unit(-0.42, -0.74, 0.52);
/** Blinn half-vector between the light and the viewer. */
const HALF = unit(LIGHT[0], LIGHT[1], LIGHT[2] + 1);

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
/** An angle wrapped to [−π, π]. */
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
/** Turns axis angle `a` towards `b` by fraction `t` (an axis repeats every π). */
const turnAxis = (a: number, b: number, t: number) => a + (wrap(2 * (b - a)) / 2) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const channel = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
const rgba = (c: RGB, k: number, a: number) =>
  `rgba(${channel(c[0] * k)},${channel(c[1] * k)},${channel(c[2] * k)},${clamp(a, 0, 1).toFixed(3)})`;
function linear(c: number) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function randomUnit(): [number, number, number] {
  const z = rand(-1, 1);
  const a = rand(0, TAU);
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
}

/** Lighting for a tube along unit tangent t: diffuse, gloss strength, and the gloss side (x, y). */
const lit = new Float64Array(4);
function lightTube(tx: number, ty: number, tz: number, shininess: number) {
  // The tube's surface that faces the viewer, then the one that faces the half-vector.
  const fx = -tz * tx;
  const fy = -tz * ty;
  const fz = 1 - tz * tz;
  const fm = Math.hypot(fx, fy, fz) || 1;
  lit[0] = clamp((fx * LIGHT[0] + fy * LIGHT[1] + fz * LIGHT[2]) / fm, 0, 1);
  const ht = tx * HALF[0] + ty * HALF[1] + tz * HALF[2];
  const hx = HALF[0] - ht * tx;
  const hy = HALF[1] - ht * ty;
  const hz = HALF[2] - ht * tz;
  const hm = Math.hypot(hx, hy, hz) || 1;
  lit[1] = hm ** shininess;
  lit[2] = hx / hm;
  lit[3] = hy / hm;
}

/** Rotates a grain's long axis by its angular velocity (Rodrigues' formula). */
function tumble(g: Grain, dt: number) {
  const w = Math.hypot(g.wx, g.wy, g.wz);
  if (w < 1e-6) return;
  const kx = g.wx / w;
  const ky = g.wy / w;
  const kz = g.wz / w;
  const c = Math.cos(w * dt);
  const s = Math.sin(w * dt);
  const along = (kx * g.ax + ky * g.ay + kz * g.az) * (1 - c);
  const ax = g.ax * c + (ky * g.az - kz * g.ay) * s + kx * along;
  const ay = g.ay * c + (kz * g.ax - kx * g.az) * s + ky * along;
  const az = g.az * c + (kx * g.ay - ky * g.ax) * s + kz * along;
  const m = Math.hypot(ax, ay, az) || 1;
  g.ax = ax / m;
  g.ay = ay / m;
  g.az = az / m;
}

export class PlateCursorEngine {
  /** Starts the cursor, or returns null where a 2D canvas isn't available. */
  static start(): PlateCursorEngine | null {
    const canvas = document.createElement("canvas");
    const plate = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const pctx = plate.getContext("2d");
    if (!ctx || !pctx) return null;
    return new PlateCursorEngine(canvas, ctx, plate, pctx);
  }

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The plate is drawn opaque on its own small canvas, then faded in one piece. */
  private readonly plate: HTMLCanvasElement;
  private readonly pctx: CanvasRenderingContext2D;
  /** 1×1 canvas that turns any CSS colour (rgb, oklab, color-mix…) into bytes. */
  private readonly probe: CanvasRenderingContext2D | null;
  private readonly luminanceCache = new Map<string, number>();
  private readonly offs: Array<() => void> = [];
  private raf = 0;
  private last = 0;
  private dpr = 1;
  private dprSource = 1;
  private width = 0;
  private height = 0;
  /** Area painted last frame (CSS px), cleared before the next one. */
  private painted: [number, number, number, number] | null = null;
  private readonly box: [number, number, number, number] = [0, 0, 0, 0];

  // The pointer: the exact hotspot, and its recent velocity.
  private px = 0;
  private py = 0;
  private pvx = 0;
  private pvy = 0;
  private movedAt = 0;
  private seen = false;
  // The plate: position and velocity, lean (radians about the screen's x and y axes), spin.
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private leanX = 0;
  private leanY = 0;
  private leanVX = 0;
  private leanVY = 0;
  private spin = HOME_GAP;
  private spinV = 0;
  private press = 0;
  private pressV = 0;
  private pressTo = 0;
  // Eased 0–1 states and their targets.
  private hover = 0;
  private hoverTo = 0;
  private text = 0;
  private textTo = 0;
  private vis = 0;
  private visTo = 0;
  /** 1 over a dark background (lime cursor), 0 over paper (forest cursor). */
  private tone = 1;
  private toneTo = 1;
  private dotAngle = DOT_REST;
  private spillAcc = 0;
  private echoAcc = 0;
  private senseDue = false;
  private sensedAt = -1e9;
  private down = false;
  private downX = 0;
  private downY = 0;
  private scrollY = 0;
  private readonly grains: Grain[] = [];
  private readonly echoes: Echo[] = [];
  private readonly rimX = new Float32Array(RIM_SEGMENTS + 1);
  private readonly rimY = new Float32Array(RIM_SEGMENTS + 1);
  private readonly rimZ = new Float32Array(RIM_SEGMENTS + 1);
  private readonly order: number[] = [];

  private constructor(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, plate: HTMLCanvasElement, pctx: CanvasRenderingContext2D) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.plate = plate;
    this.pctx = pctx;
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    this.probe = probe.getContext("2d", { willReadFrequently: true });

    canvas.className = "plate-cursor-canvas";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "2147483647",
    });
    document.body.append(canvas);
    this.scrollY = window.scrollY;
    this.resize();

    this.listen(window, "pointermove", this.onMove);
    this.listen(window, "pointerdown", this.onDown);
    this.listen(window, "pointerup", this.onUp);
    this.listen(window, "pointercancel", this.onCancel);
    this.listen(window, "blur", this.onCancel);
    this.listen(window, "resize", this.onResize);
    this.listen(window, "scroll", this.onScroll, true);
    this.listen(document, "pointerover", this.onOver);
    this.listen(document, "mouseout", this.onOut);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.canvas.remove();
    document.documentElement.classList.remove(CURSOR_CLASS);
  }

  private listen(target: EventTarget, type: string, handler: (event: never) => void, capture = false) {
    const listener = handler as unknown as EventListener;
    const options: AddEventListenerOptions = { passive: true, capture };
    target.addEventListener(type, listener, options);
    this.offs.push(() => target.removeEventListener(type, listener, options));
  }

  /* ---- Input ------------------------------------------------------------ */

  private readonly onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") {
      this.visTo = 0;
      this.kick();
      return;
    }
    const x = event.clientX;
    const y = event.clientY;
    const root = document.documentElement;
    if (this.seen && this.movedAt > 0) {
      const dt = Math.max(0.004, (event.timeStamp - this.movedAt) / 1000);
      this.pvx += ((x - this.px) / dt - this.pvx) * 0.5;
      this.pvy += ((y - this.py) / dt - this.pvy) * 0.5;
    }
    this.movedAt = event.timeStamp;
    this.px = x;
    this.py = y;
    if (!this.seen) {
      // Only now hide the system cursor: until the first move there is nothing to draw.
      this.seen = true;
      root.classList.add(CURSOR_CLASS);
    }
    if (this.vis < 0.05) this.snap();
    // Over the page's own scrollbars the system cursor shows, so step aside.
    this.visTo = x >= 0 && y >= 0 && x < root.clientWidth && y < root.clientHeight ? 1 : 0;
    this.senseDue = true;
    this.kick();
  };

  private readonly onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    this.classify(event.target instanceof Element ? event.target : null);
    this.kick();
  };

  private readonly onOut = (event: MouseEvent) => {
    // relatedTarget is null when the pointer leaves the window.
    if (event.relatedTarget) return;
    this.visTo = 0;
    this.kick();
  };

  private readonly onDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    this.down = true;
    this.downX = event.clientX;
    this.downY = event.clientY;
    this.pressTo = 1;
    if (this.textTo < 0.5 && this.vis > 0.5) this.leaveRing(true);
    this.kick();
  };

  private readonly onUp = (event: PointerEvent) => {
    if (!this.down) return;
    this.down = false;
    this.pressTo = 0;
    // A click, not the end of a drag: throw up a handful of grains.
    const still = Math.hypot(event.clientX - this.downX, event.clientY - this.downY) < 8;
    if (still && this.textTo < 0.5 && this.vis > 0.5) this.burst(event.clientX, event.clientY);
    this.kick();
  };

  private readonly onCancel = () => {
    this.down = false;
    this.pressTo = 0;
    this.kick();
  };

  private readonly onResize = () => {
    this.resize();
    this.kick();
  };

  private readonly onScroll = () => {
    const y = window.scrollY;
    const dy = y - this.scrollY;
    this.scrollY = y;
    if (!this.seen) return;
    // The page slid under the pointer: check what is beneath it now, and rock the plate a little.
    this.leanVX += clamp(dy, -60, 60) * 0.02;
    this.senseDue = true;
    this.kick();
  };

  private classify(el: Element | null) {
    const text = !!el?.closest(TEXT_FIELD);
    this.textTo = text ? 1 : 0;
    this.hoverTo = !text && el?.closest(PRESSABLE) ? 1 : 0;
  }

  /**
   * What is under the pointer now: something clickable or a text field, and whether the
   * background is dark or light. The tone is a vote across the plate's footprint (the hotspot
   * counts twice), so a small dark badge on paper doesn't turn the whole rim lime.
   */
  private sense() {
    const stack = document.elementsFromPoint(this.px, this.py);
    this.classify(stack[0] ?? null);
    let dark = 2 * this.toneOf(stack);
    for (const [dx, dy] of SAMPLES) dark += this.toneOf(document.elementsFromPoint(this.px + dx, this.py + dy));
    this.toneTo = dark / (2 + SAMPLES.length) > 0.5 ? 1 : 0;
  }

  private toneOf(stack: Element[]) {
    for (const el of stack) {
      // The home page's story chapters are see-through, over the dark 3D stage.
      if (el.hasAttribute("data-stage-chapter")) return 1;
      // The only images on the public site are screenshots of the (light) app.
      if (el instanceof HTMLImageElement) return 0;
      const lum = this.luminance(getComputedStyle(el).backgroundColor);
      if (lum >= 0) return lum < 0.36 ? 1 : 0;
    }
    return 0;
  }

  /** Relative luminance of an opaque-enough CSS colour, or −1 for one you can see through. */
  private luminance(css: string) {
    const cached = this.luminanceCache.get(css);
    if (cached !== undefined) return cached;
    let lum = -1;
    const p = this.probe;
    if (p && css && css !== "transparent" && css !== "rgba(0, 0, 0, 0)") {
      p.clearRect(0, 0, 1, 1);
      p.fillStyle = "#000";
      p.fillStyle = css;
      p.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = p.getImageData(0, 0, 1, 1).data;
      if (a >= 128) lum = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    }
    if (this.luminanceCache.size > 64) this.luminanceCache.clear();
    this.luminanceCache.set(css, lum);
    return lum;
  }

  /* ---- Loop: runs only while something moves, then stops ----------------- */

  private kick() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number) => {
    this.raf = 0;
    // Slow frames still move in real time (the springs take small sub-steps); long stalls don't jump.
    const dt = clamp((now - this.last) / 1000, 0.001, 0.1);
    this.last = now;
    if ((window.devicePixelRatio || 1) !== this.dprSource) this.resize();
    if (this.senseDue && now - this.sensedAt > 110) {
      this.senseDue = false;
      this.sensedAt = now;
      if (this.visTo > 0) this.sense();
    }
    this.step(dt);
    this.draw();
    if (this.senseDue || this.busy()) this.raf = requestAnimationFrame(this.frame);
  };

  private busy() {
    return (
      this.grains.length > 0 ||
      this.echoes.length > 0 ||
      Math.abs(this.px - this.x) + Math.abs(this.py - this.y) > 0.1 ||
      Math.abs(this.vx) + Math.abs(this.vy) > 1 ||
      Math.abs(this.leanX) + Math.abs(this.leanY) + Math.abs(this.leanVX) + Math.abs(this.leanVY) > 0.004 ||
      Math.abs(this.spinV) > 0.01 ||
      Math.abs(wrap(HOME_GAP - this.spin)) > 0.004 ||
      Math.abs(this.press - this.pressTo) + Math.abs(this.pressV) > 0.004 ||
      Math.abs(this.hover - this.hoverTo) > 0.004 ||
      Math.abs(this.text - this.textTo) > 0.004 ||
      Math.abs(this.vis - this.visTo) > 0.004 ||
      Math.abs(this.tone - this.toneTo) > 0.004 ||
      Math.abs(this.pvx) + Math.abs(this.pvy) > 4
    );
  }

  private snap() {
    this.x = this.px;
    this.y = this.py;
    this.vx = 0;
    this.vy = 0;
    this.pvx = 0;
    this.pvy = 0;
  }

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.dprSource = window.devicePixelRatio || 1;
    // Sharp on high-density screens, without a backing store bigger than a 4K screen's.
    this.dpr = Math.min(this.dprSource, 2, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
    this.width = w;
    this.height = h;
    this.canvas.width = Math.max(1, Math.round(w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(h * this.dpr));
    const side = Math.ceil((PLATE_BOX * this.dpr) / 2) * 2;
    this.plate.width = side;
    this.plate.height = side;
    this.painted = null; // resizing cleared the canvas
  }

  private step(dt: number) {
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.hover += (this.hoverTo - this.hover) * ease(13);
    this.text += (this.textTo - this.text) * ease(16);
    this.vis += (this.visTo - this.vis) * ease(this.visTo > this.vis ? 16 : 9);
    this.tone += (this.toneTo - this.tone) * ease(9);
    // The pointer's velocity fades once events stop arriving.
    const fade = Math.exp(-10 * dt);
    this.pvx *= fade;
    this.pvy *= fade;

    const steps = Math.max(1, Math.min(24, Math.ceil(dt * 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      // The plate trails the pointer by about a quarter of a second, overshooting slightly.
      this.vx += (520 * (this.px - this.x) - 34 * this.vx) * h;
      this.vy += (520 * (this.py - this.y) - 34 * this.vy) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      // It leans into the motion on a loose spring, so it wobbles when it stops.
      const toY = clamp(this.vx * 0.00065, -0.7, 0.7);
      const toX = clamp(-this.vy * 0.00065, -0.7, 0.7);
      this.leanVY += (170 * (toY - this.leanY) - 8.5 * this.leanVY) * h;
      this.leanVX += (170 * (toX - this.leanX) - 8.5 * this.leanVX) * h;
      this.leanY += this.leanVY * h;
      this.leanX += this.leanVX * h;
      // A press squashes it quickly; letting go bounces it back.
      this.pressV += (900 * (this.pressTo - this.press) - 26 * this.pressV) * h;
      this.press += this.pressV * h;
    }

    // It spins with sideways motion, like a rolling plate; once slow, the gap drifts back home.
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 60) this.spinV += (clamp(this.vx * 0.0045, -6, 6) - this.spinV) * ease(5);
    else this.spinV += (36 * wrap(HOME_GAP - this.spin) - 12 * this.spinV) * dt;
    this.spin = wrap(this.spin + this.spinV * dt);

    const pointerSpeed = Math.hypot(this.pvx, this.pvy);
    this.dotAngle =
      pointerSpeed > 80
        ? turnAxis(this.dotAngle, Math.atan2(this.pvy, this.pvx), ease(16))
        : turnAxis(this.dotAngle, DOT_REST, ease(2.5));

    // Grains spill through the open gap while the plate moves; fast moves leave afterimages.
    const showing = this.vis * (1 - this.text);
    if (showing > 0.5 && speed > 110 && this.hover < 0.6) {
      this.spillAcc += speed * dt;
      for (let n = 0; this.spillAcc > 12 && n < 3; n++) {
        this.spillAcc -= 12;
        this.spill();
      }
      if (this.spillAcc > 36) this.spillAcc = 0;
    }
    if (showing > 0.5 && speed > 420) {
      this.echoAcc += speed * dt;
      if (this.echoAcc > 170) {
        this.echoAcc = 0;
        this.leaveRing(false);
      }
    }

    const drag = Math.exp(-1.2 * dt);
    const grains = this.grains;
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i];
      g.age += dt;
      if (g.age >= g.life || g.y > this.height + 30 || g.x < -30 || g.x > this.width + 30) {
        grains[i] = grains[grains.length - 1];
        grains.pop();
        continue;
      }
      g.vy += GRAVITY * dt;
      g.vx *= drag;
      g.vy *= drag;
      g.vz *= drag;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z = clamp(g.z + g.vz * dt, -260, 260);
      tumble(g, dt);
    }
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i];
      e.age += dt;
      if (e.age >= e.life) this.echoes.splice(i, 1);
    }
  }

  private pose(): Pose {
    const hover = this.hover;
    const squash = 1 - 0.2 * this.press;
    // Over something clickable the plate lifts to face you.
    const a = BASE_TILT - 0.52 * hover + this.leanX;
    const b = this.leanY;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    // The plate's axes after tilting about the screen's x axis, then its y axis. Its normal is
    // (sb·ca, −sa, cb·ca), so the underside shows along (−sb·ca, sa) on screen.
    return {
      r: (12.5 + 8.5 * hover) * squash,
      tube: 2.6,
      gap: GAP * (1 - hover),
      downX: -sb * ca,
      downY: sa,
      e1x: cb,
      e1y: 0,
      e1z: -sb,
      e2x: sb * sa,
      e2y: ca,
      e2z: cb * sa,
    };
  }

  /* ---- Grains and rings --------------------------------------------------- */

  private addGrain(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    if (this.grains.length >= MAX_GRAINS) return;
    const palette = this.tone > 0.5 ? GRAINS_ON_DARK : GRAINS_ON_LIGHT;
    const [ax, ay, az] = randomUnit();
    const [kx, ky, kz] = randomUnit();
    const w = rand(5, 13);
    this.grains.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      ax,
      ay,
      az,
      wx: kx * w,
      wy: ky * w,
      wz: kz * w,
      age: 0,
      life,
      len: rand(7.5, 10),
      rad: rand(2, 2.6),
      rgb: palette[Math.floor(Math.random() * palette.length)],
    });
  }

  /** One grain slips out through the gap, falling behind the plate. */
  private spill() {
    const p = this.pose();
    const th = this.spin + rand(-0.32, 0.32) * p.gap;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const ux = c * p.e1x + s * p.e2x;
    const uy = c * p.e1y + s * p.e2y;
    const uz = c * p.e1z + s * p.e2z;
    const out = rand(40, 120);
    this.addGrain(
      this.x + ux * p.r,
      this.y + uy * p.r,
      uz * p.r,
      -this.vx * 0.16 + ux * out + rand(-30, 30),
      -this.vy * 0.16 + uy * out - rand(10, 70),
      uz * out + rand(-90, 90),
      rand(0.7, 1.2),
    );
  }

  /** A click: a small fountain of grains. */
  private burst(x: number, y: number) {
    for (let i = 0; i < 18; i++) {
      const angle = -Math.PI / 2 + rand(-1, 1);
      const speed = rand(170, 430);
      this.addGrain(x + rand(-3, 3), y + rand(-3, 3), rand(-4, 4), Math.cos(angle) * speed, Math.sin(angle) * speed, rand(-160, 160), rand(0.8, 1.35));
    }
  }

  /** Leaves a copy of the ring behind: a closed ripple on press, an open afterimage on a fast move. */
  private leaveRing(press: boolean) {
    if (this.echoes.length >= MAX_ECHOES) this.echoes.shift();
    const p = this.pose();
    this.echoes.push({
      x: this.x,
      y: this.y,
      e1x: p.e1x,
      e1y: p.e1y,
      e2x: p.e2x,
      e2y: p.e2y,
      r: p.r,
      grow: press ? 1.5 : 1.1,
      gap: press ? 0 : p.gap,
      spin: this.spin,
      spinRate: press ? 0 : this.spinV * 0.4,
      width: press ? 1.6 : 1.1,
      alpha: press ? 0.6 : 0.32,
      age: 0,
      life: press ? 0.5 : 0.7,
      rgb: this.tone > 0.5 ? LIME : FOREST,
    });
  }

  /* ---- Drawing ------------------------------------------------------------ */

  private draw() {
    const ctx = this.ctx;
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (this.painted) {
      const [x0, y0, x1, y1] = this.painted;
      ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    }
    const b = this.box;
    b[0] = Infinity;
    b[1] = Infinity;
    b[2] = -Infinity;
    b[3] = -Infinity;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const showing = this.vis * (1 - this.text);
    this.drawEchoes();
    if (showing > 0.003) this.drawPlate(showing);
    this.drawGrains();
    if (showing > 0.003) this.drawDot(showing);
    this.painted = b[0] < b[2] ? [Math.floor(b[0]) - 2, Math.floor(b[1]) - 2, Math.ceil(b[2]) + 2, Math.ceil(b[3]) + 2] : null;
  }

  private include(x: number, y: number, pad: number) {
    const b = this.box;
    if (x - pad < b[0]) b[0] = x - pad;
    if (y - pad < b[1]) b[1] = y - pad;
    if (x + pad > b[2]) b[2] = x + pad;
    if (y + pad > b[3]) b[3] = y + pad;
  }

  private segment(x0: number, y0: number, x1: number, y1: number, width: number, style: string) {
    const ctx = this.ctx;
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    // Never zero length, so a grain seen end-on still draws as a round dot.
    ctx.lineTo(x1 + 0.01, y1);
    ctx.stroke();
  }

  private drawPlate(showing: number) {
    const p = this.pose();
    const g = this.pctx;
    const d = this.dpr;
    const side = this.plate.width;
    // The plate canvas lands on whole device pixels; the plate is drawn inside it at its exact position.
    const devX = this.x * d;
    const devY = this.y * d;
    const ix = Math.floor(devX);
    const iy = Math.floor(devY);
    const ox = side / 2 + devX - ix;
    const oy = side / 2 + devY - iy;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, side, side);
    const { r, tube, gap } = p;
    const tone = this.tone;
    const hover = this.hover;
    const ring = mix(FOREST, LIME, tone);

    // A soft contact shadow on paper; over the dark stage, a faint glow instead.
    const spread = r * (1.25 + 0.3 * tone);
    g.setTransform(d * p.e1x * spread, d * p.e1y * spread, d * p.e2x * spread, d * p.e2y * spread, ox + d * 1.5 * (1 - tone), oy + d * (1 - tone) * (3 + 5 * hover));
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, rgba(ring, 1, 0.2 * (1 - tone) + 0.13 * tone));
    glow.addColorStop(1, rgba(ring, 1, 0));
    g.fillStyle = glow;
    g.fillRect(-1, -1, 2, 2);
    g.setTransform(d, 0, 0, d, ox, oy);
    g.lineCap = "round";
    g.lineJoin = "round";

    // The rim: points around the open arc, projected with a little perspective.
    const X = this.rimX;
    const Y = this.rimY;
    const Z = this.rimZ;
    const arc = TAU - gap;
    const n = clamp(Math.ceil((RIM_SEGMENTS * arc) / TAU), 12, RIM_SEGMENTS);
    const start = this.spin + gap / 2;
    for (let i = 0; i <= n; i++) {
      const th = start + (arc * i) / n;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const wz = r * (c * p.e1z + s * p.e2z);
      const k = FOCAL / (FOCAL - wz);
      X[i] = r * (c * p.e1x + s * p.e2x) * k;
      Y[i] = r * (c * p.e1y + s * p.e2y) * k;
      Z[i] = wz;
    }

    // A thin outline in the background's opposite tone keeps the rim visible over anything,
    // then the rim's side wall: the same ring pushed along the underside, in shadow.
    const wx = p.downX * RIM_DEPTH;
    const wy = p.downY * RIM_DEPTH;
    const rimPath = (dx: number, dy: number) => {
      g.beginPath();
      g.moveTo(X[0] + dx, Y[0] + dy);
      for (let i = 1; i <= n; i++) g.lineTo(X[i] + dx, Y[i] + dy);
    };
    g.lineWidth = 2 * tube + 2.6;
    g.strokeStyle = rgba(mix(PAPER, STAGE, tone), 1, 0.5);
    rimPath(0, 0);
    g.stroke();
    rimPath(wx, wy);
    g.stroke();
    g.lineWidth = 2 * tube;
    g.strokeStyle = rgba(ring, 0.42 - 0.12 * (1 - tone), 1);
    rimPath(wx * 0.5, wy * 0.5);
    g.stroke();
    rimPath(wx, wy);
    g.stroke();

    // Far side first, then the plate's face, then the near side.
    const order = this.order;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => Z[a] + Z[a + 1] - Z[b] - Z[b + 1]);
    let faceDrawn = false;
    for (const i of order) {
      if (!faceDrawn && Z[i] + Z[i + 1] >= 0) {
        this.drawFace(p, ox, oy);
        faceDrawn = true;
      }
      this.drawRimSegment(i, p, ring);
    }
    if (!faceDrawn) this.drawFace(p, ox, oy);

    if (hover > 0.02) {
      // Calibration ticks, as on the logo's rim: "measure everything".
      g.beginPath();
      for (let j = 0; j < 24; j++) {
        const th = this.spin + (j * TAU) / 24;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const ux = c * p.e1x + s * p.e2x;
        const uy = c * p.e1y + s * p.e2y;
        const uz = c * p.e1z + s * p.e2z;
        const r1 = r + tube + 1.8;
        const r2 = r1 + (j % 6 === 0 ? 3.4 : 1.9);
        const k1 = FOCAL / (FOCAL - uz * r1);
        const k2 = FOCAL / (FOCAL - uz * r2);
        g.moveTo(ux * r1 * k1, uy * r1 * k1);
        g.lineTo(ux * r2 * k2, uy * r2 * k2);
      }
      g.lineCap = "round";
      g.lineWidth = 1;
      g.strokeStyle = rgba(ring, 1, 0.7 * hover);
      g.stroke();
    }

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = showing;
    ctx.drawImage(this.plate, ix - side / 2, iy - side / 2);
    ctx.globalAlpha = 1;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    this.include(this.x, this.y, PLATE_BOX / 2 + 2);
  }

  /** The plate's face inside the rim: a faint wash, stronger over something clickable. */
  private drawFace(p: Pose, ox: number, oy: number) {
    const g = this.pctx;
    const d = this.dpr;
    const fr = p.r - p.tube * 0.9;
    // Build the ellipse in the plate's plane, then fill it with a plain transform.
    g.setTransform(d * p.e1x * fr, d * p.e1y * fr, d * p.e2x * fr, d * p.e2y * fr, ox, oy);
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.setTransform(d, 0, 0, d, ox, oy);
    // Faint enough that a button's label stays readable through it.
    g.fillStyle = rgba(mix(FOREST, PORCELAIN, this.tone), 1, 0.09 - 0.03 * this.hover);
    g.fill();
  }

  private drawRimSegment(i: number, p: Pose, ring: RGB) {
    const g = this.pctx;
    const X = this.rimX;
    const Y = this.rimY;
    const Z = this.rimZ;
    const tx = X[i + 1] - X[i];
    const ty = Y[i + 1] - Y[i];
    const tz = Z[i + 1] - Z[i];
    const tm = Math.hypot(tx, ty, tz) || 1;
    lightTube(tx / tm, ty / tm, tz / tm, 24);
    // The far side of the rim is a little darker.
    const depth = 0.68 + 0.32 * clamp(((Z[i] + Z[i + 1]) / (2 * p.r) + 1) / 2, 0, 1);
    const body = (0.5 + 0.7 * lit[0]) * depth;
    g.lineCap = "round";
    g.lineWidth = 2 * p.tube;
    g.strokeStyle = rgba(ring, body, 1);
    g.beginPath();
    g.moveTo(X[i], Y[i]);
    g.lineTo(X[i + 1], Y[i + 1]);
    g.stroke();
    // Shade on the side turned away from the light, gloss on the side facing it: a round tube.
    const sx = lit[2] * p.tube * 0.5;
    const sy = lit[3] * p.tube * 0.5;
    g.lineCap = "butt";
    g.lineWidth = p.tube * 0.75;
    g.strokeStyle = rgba(ring, body * 0.55, 0.75);
    g.beginPath();
    g.moveTo(X[i] - sx, Y[i] - sy);
    g.lineTo(X[i + 1] - sx, Y[i + 1] - sy);
    g.stroke();
    if (lit[1] > 0.03) {
      g.lineWidth = p.tube * 0.6;
      g.strokeStyle = `rgba(255,253,244,${(lit[1] * 0.95).toFixed(3)})`;
      g.beginPath();
      g.moveTo(X[i] + sx, Y[i] + sy);
      g.lineTo(X[i + 1] + sx, Y[i + 1] + sy);
      g.stroke();
    }
  }

  private drawEchoes() {
    const ctx = this.ctx;
    const d = this.dpr;
    for (const e of this.echoes) {
      const q = e.age / e.life;
      const r = e.r * (1 + e.grow * (1 - (1 - q) * (1 - q)));
      const spin = e.spin + e.spinRate * e.age;
      // The ring in the plane it was left in; stroked with a plain transform so the line stays even.
      ctx.setTransform(d * e.e1x * r, d * e.e1y * r, d * e.e2x * r, d * e.e2y * r, d * e.x, d * e.y);
      ctx.beginPath();
      if (e.gap > 0.01) ctx.arc(0, 0, 1, spin + e.gap / 2, spin + TAU - e.gap / 2);
      else ctx.arc(0, 0, 1, 0, TAU);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.lineWidth = e.width;
      ctx.strokeStyle = rgba(e.rgb, 1, e.alpha * (1 - q) * (1 - q));
      ctx.stroke();
      this.include(e.x, e.y, r + 4);
    }
  }

  private drawGrains() {
    for (const g of this.grains) {
      const q = g.age / g.life;
      const alpha = q < 0.55 ? 1 : 1 - (q - 0.55) / 0.45;
      if (alpha <= 0.01) continue;
      // A capsule seen in perspective: a round-capped stroke along its projected axis.
      const k = FOCAL / (FOCAL - g.z);
      const half = Math.max(0.05, (g.len / 2 - g.rad) * k);
      const sx = g.ax * half;
      const sy = g.ay * half;
      const w = 2 * g.rad * k;
      lightTube(g.ax, g.ay, g.az, 10);
      this.segment(g.x - sx, g.y - sy, g.x + sx, g.y + sy, w, rgba(g.rgb, 0.6 + 0.55 * lit[0], alpha));
      const o = g.rad * 0.45 * k;
      this.segment(
        g.x - sx * 0.6 + lit[2] * o,
        g.y - sy * 0.6 + lit[3] * o,
        g.x + sx * 0.6 + lit[2] * o,
        g.y + sy * 0.6 + lit[3] * o,
        w * 0.4,
        `rgba(255,253,244,${(lit[1] * 0.7 * alpha).toFixed(3)})`,
      );
      this.include(g.x, g.y, g.len * k);
    }
  }

  /** The hotspot: a grain at the exact pointer position, stretched a little by speed. */
  private drawDot(showing: number) {
    const ctx = this.ctx;
    const shrink = (1 - 0.45 * this.hover) * (1 - 0.15 * this.press);
    const rad = 1.85 * shrink;
    const length = 6.6 + Math.min(Math.hypot(this.pvx, this.pvy) * 0.004, 5);
    const half = Math.max(0.05, (length / 2 - 1.85) * shrink);
    const cos = Math.cos(this.dotAngle);
    const sin = Math.sin(this.dotAngle);
    const dx = cos * half;
    const dy = sin * half;
    const x = this.px;
    const y = this.py;
    // Gloss on the side that faces the light.
    const flip = -sin * LIGHT[0] + cos * LIGHT[1] < 0 ? -1 : 1;
    const gx = -sin * flip * rad * 0.45;
    const gy = cos * flip * rad * 0.45;
    ctx.globalAlpha = showing;
    this.segment(x - dx, y - dy, x + dx, y + dy, 2 * rad + 2.4, rgba(mix(PAPER, STAGE, this.tone), 1, 0.6));
    this.segment(x - dx, y - dy, x + dx, y + dy, 2 * rad, rgba(mix(FOREST, LIME, this.tone), 1, 1));
    this.segment(x - dx * 0.55 + gx, y - dy * 0.55 + gy, x + dx * 0.55 + gx, y + dy * 0.55 + gy, rad * 0.7, "rgba(255,253,244,0.7)");
    ctx.globalAlpha = 1;
    this.include(x, y, length + 4);
  }
}

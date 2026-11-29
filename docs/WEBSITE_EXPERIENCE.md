# Marketing site: creative direction and build notes

Internal document for the public website (`apps/web/app/(marketing)`). It records what the product is, the research behind the design, the creative concept, the design and motion systems, and how the 3D scene is built and tested. It is not user-facing.

## 1. Product understanding

| Question | Answer, from the PRD, HLD and code |
| --- | --- |
| What is it? | A food-waste prevention and redistribution platform: Predict AI (demand forecasts and preparation quantities), Classify AI (editable listing suggestions), Match AI (hard eligibility rules, then an explained score), a redistribution workflow with dual confirmation, impact analytics with fixed definitions, waste logs, an AI Analyst and administration. |
| Who is it for? | Kitchen and operations managers at canteens, campus dining halls, hostels, bakeries, caterers and restaurants. Coordinators at community kitchens, shelters, food banks and NGOs. Platform administrators. |
| What problem does it solve? | Food is wasted twice: by overproduction, and when surplus can't reach a recipient that can use it in time. A third problem is that outcomes go unmeasured or are double counted. |
| What makes it different? | It is a closed loop (prevent → rescue → measure), and every claim in it can be checked. Hard rules apply before ranking, scores are explained, ML is used only when it beats a baseline, and food counts as redistributed only after both sides confirm, once, at the lower quantity. |
| What should visitors understand at once? | It helps kitchens prepare less, gives the rest to organizations that can actually take it, and counts only what was verified. |
| Emotion | Calm confidence and respect for food. Warm, not guilt-driven. Precise, not hyped. |
| Primary action | Create an organization (`/signup`). Secondary: understand the loop (in-page story, `/how-it-works`). |
| Honest visual metaphors | The **plate** (the product name and logo: a plate whose rim becomes a leaf). **Portions and grains** (the units the product counts). **The open ring** in the logo, which closes when the loop is complete. **Calibration ticks** for measurement. **Two confirmations** for the handover. |
| Materials, colours, movement | Glazed porcelain, cooked saffron rice, a leaf. The existing brand forest, emerald and lime. A warm pass-lamp light against deep green. Movement that is unhurried and weighted, like food being served. |
| What makes it recognisable | The same grains of food move through every chapter: heaped too high, spilling through the gap in the rim, rising into forecast columns, travelling to the right recipient, landing on a new plate. Seen from above at the end, the plate with its closed ring and leaf **is the logo**. |

Constraints carried into the copy: all demo data is synthetic; there are no pilots, partnerships, testimonials or carbon figures; food safety stays with the donor; the model result is synthetic-only (walk-forward backtest: selected model WAPE 10.7% vs baseline 12.1% on 350 unseen item-days; earlier copy quoted a 10.1% single-holdout figure that was optimistic, see the model card). Illustrative figures on the site are labelled as illustrative.

## 2. Research synthesis

References reviewed: Igloo Inc (Awwwards Site of the Year 2024, Abeto), Lando Norris (Site of the Year 2025, OFF+BRAND), iyO product launch, More Nutrition (Site of the Day, Nov 2025), Immersive Garden, Lusion, Kōzōwood (European Design Awards 2024), Anderson Moss (FWA, scroll-tied camera path), Codrops' Phenomenon (instanced transitions on scroll), NRK's scroll-driven storytelling (Chrome case study), The Pudding (sticky and responsive scrollytelling), and the food-waste field (Winnow, Leanpath, Too Good To Go). Codrops pages refused automated reads, so those were assessed from summaries only.

| Lesson | Source | How it shapes this site |
| --- | --- | --- |
| Morph the *same* particles between states rather than crossfading | iyO (words formed from the previous state's particles) | One set of grains is used for the whole story, so the visitor follows the same food through the loop |
| Identity comes from the subject's own artefacts | Lando Norris (helmet iconography), More Nutrition (palette locked to the product) | Plate, rim ring, leaf and grain are the only visual vocabulary. The palette is the brand plus the food |
| Procedural assets and a GPU budget measured on low-end devices | Igloo Inc, Immersive Garden | The plate is a lathe, grains are one instanced mesh, there are no downloaded models or textures, and shaders compile before the reveal |
| Device tiers for particle count and pixel ratio | iyO (a quarter of the particles on old phones, lower DPR cut shader work by ~44%) | Three tiers (about 3,600 / 2,170 / 1,090 grains) with a pixel-ratio cap, plus a runtime frame-time monitor that lowers the pixel ratio |
| Bake what you can | Lusion | All formations are computed once into typed arrays. Each frame only interpolates |
| A camera that travels between staged set-ups | Anderson Moss, Igloo Inc | About a dozen camera keyframes across the six chapters, damped toward a scroll-derived target and never jumping. The camera holds still while an interactive demo is on screen |
| Reduced motion means the final static state, with all content still available | NRK | Reduced motion shows each chapter's end state with no travel, parallax or ambient motion, and the text never depends on the scene |
| Pin with CSS, measure in pixels, no hover inside scrolly steps | The Pudding | Fixed canvas, plain document flow for the text steps, `svh` units, hover-free scroll steps |
| Restraint: remove more than you add | Immersive Garden | One subject per chapter, hairlines instead of cards, no glass panels |
| Competitors talk about bins and scales (Winnow, Leanpath) or consumer bags (Too Good To Go) | Field review | REPLATE's story is the loop and the honesty of its numbers, so the site leads with those, not with a dashboard |

## 3. Creative concept: "Grain by Grain"

A single plate of saffron rice under the pass lamp at the end of service, rendered as about 3,600 individual grains (about 2,170 or 1,090 on less capable devices). Every grain has a role: **served** (demand), **surplus** (the buffer that may remain) or **avoidable** (made only out of habit). The visitor follows these grains through the product's loop. The ring on the plate's rim is the logo's open ring. It lights segment by segment through Predict, Rescue and Measure, and it closes only when both sides confirm the handover.

| Chapter | Scene | Product truth it carries |
| --- | --- | --- |
| Hero | An overfull plate. A few grains slip through the gap in the rim | Kitchens prepare by habit plus a just-in-case margin |
| Problem | The avoidable grains glow, then the avoidable and surplus grains slide through the gap in the rim and fall into the dark | Food is wasted twice |
| 01 Predict | The grains rise into 14 day-columns: served at the bottom, surplus buffer in the middle, avoidable on top. Then the avoidable layer dissolves | Recommended = forecast + buffer, and the estimate is labelled |
| 02 Rescue | The surplus returns to the plate. Six recipients appear on a map. Three dim with their hard-rule reasons, three are scored, and the grains travel along an arc to the best match | Eligibility first, then an explained score |
| 03 Handover | The grains land on the recipient's plate. Two confirmations close the ring | Counted once, at the lower confirmed quantity |
| Measure / proof / audiences / honesty | Paper "ledger" pages cover the stage, and rendering pauses | Fixed definitions, real screenshots, what is and isn't claimed |
| Close | The camera rises to look straight down on the re-plated food: closed ring, leaf garnish, the logo | Prepare less, give away the rest, see what changed |

## 4. Design system

- **Stage (cinematic chapters):** deep forest `#07140e` → `#10291d`, with a warm lamp glow.
- **Paper (ledger chapters):** warm porcelain `#f3efe6`, with ink in forest `#153d2b` and `#18231d`.
- **Food accents:** saffron `#e3a23b` (surplus, warmth). **Signal:** brand lime `#c7e89b` (verified, confirmed, the closed ring). **Interactive on paper:** brand emerald `#168451`. **Ineligible:** muted clay `#e0937a` on dark.
- **Type:** Fraunces (variable, optical sizes, italic) for display, Geist for UI and body (the app's typeface, for continuity), and Geist Mono for measurements, labels and the formula.
- **Shapes:** circles, arcs and capsules (grains, buttons); hairline rules with tick marks (calibration). Hairlines rather than shadows on paper, and no glassmorphism.
- **Buttons:** capsule-shaped. Primary is lime on the stage and forest on paper. Secondary is a hairline outline. Focus is a 2 px ring with a 3 px offset.
- **Words:** written for a kitchen manager or a shelter coordinator, not an engineer. Everyday words first ("off by 10.7%", "dish-days it had never seen", "how careful to be about running out"), short sentences, and the product's names (Predict AI, Match AI) kept as labels. Every claim says exactly what it said before, only more plainly. Measured on the home page's visible prose: Flesch-Kincaid grade 8.3 → 5.7 and reading ease 53 → 72 (plain English); the hardest section, "Also in the app", went from 36 to 69. The metric definitions in the Measure chapter are the app's own (`lib/domain/impact.ts`) and are shown unchanged.

## 5. Motion system

- **Easing:** entrances use `cubic-bezier(0.22, 1, 0.36, 1)` and state changes `cubic-bezier(0.65, 0, 0.35, 1)`. The camera and scene follow the scroll through frame-rate-independent exponential damping (rate 3.4/s).
- **Durations:** 160–300 ms for links, buttons and the header, and 700–1,000 ms for the crossfade from poster to live scene. Hero lines rise over 900 ms with an 80 ms stagger, so the hero settles in about 1.6 s. Text on the paper pages reveals with the scroll (CSS `animation-timeline: view()`) where the browser supports it, and is otherwise simply there.
- **Grain transitions:** each grain gets a meaningful delay (nearest the gap falls first, columns rise left to right, the stream leaves in order) and moves along a quadratic Bézier through a waypoint (the rim gap, the arc apex).
- **Pointer:** at most a small damped camera offset. Off on touch devices and with reduced motion.
- **Cursor:** on every public page, the logo's open plate rim replaces the system pointer, drawn in 3D on one fixed 2D canvas. A lime grain marks the exact hotspot, and the rim follows on a spring with about a quarter-second lag. It leans into the motion, spins as it travels, wobbles when it stops, and spills grains through the gap in its rim, so they tumble and fall in the forecast chart's colours. Over anything clickable the ring closes, as the logo's does once food is handed over, and shows calibration ticks. A press squashes it and sends out a ripple, and a click throws up a fountain of grains. It is lime over the dark stage and forest over paper, decided by sampling the background around the pointer, with an outline in the opposite tone. Text fields keep the system I-beam. The system cursor stays until the first mouse move, and stays for good on touch devices, with reduced motion, in forced-colours mode, and on the app's own routes. The loop only runs while something moves.
- **No** scroll hijacking, smooth-scroll libraries or constant spinning.
- **Reduced motion:** text is visible immediately. The scene cuts between the chapters' final states with no travel, parallax, pour or drip.

## 6. 3D architecture

```text
components/marketing/home/     the chapters' HTML (hero … closing), the Match explainer, the handover demo,
                               and match-scenario.ts (the illustrative listing, scored by the real engine)
components/marketing/stage/
  home-stage.tsx        client shell: fixed stage, poster/fallback, WebGL probe, lazy canvas
  stage-poster.tsx      server-rendered SVG poster: first paint, and the fallback
  scroll-timeline.tsx   DOM side: maps chapter sections to t ∈ [0, 6]; pauses rendering under paper sections
  stage-store.ts        external store: t, visibility, pointer, handover-demo state (no React re-renders)
  frame-state.ts        values shared within a frame: damped t, intro, demo closure, reduced motion
  stage-canvas.tsx      R3F <Canvas>: tier, error boundary, context-loss fallback
  quality.ts            device tiers, one-off WebGL2 and software-renderer probe, Save-Data
  scene.tsx             composition, timeline driver, kitchen plate, frame-time governor
  timeline.ts           chapter and beat ranges, easing helpers, reduced-motion stills
  layout.ts             world layout per screen shape (landscape and portrait)
  formations.ts         seeded generators for heap, spill, chart, plates and stream (typed arrays)
  grains.tsx            instanced grains: per-frame Bézier interpolation between formations
  mound.tsx             the rice body under the grains
  plate.tsx, plate-geometry.ts   lathe-profile porcelain plate
  rim-ring.tsx          calibration ticks and the lime arc (open → closed)
  leaf.tsx              the logo's leaf, built from its SVG path
  map.tsx               distance rings, recipient plates, links
  chart-guides.tsx      usual-preparation line, baselines, recommended ticks
  camera-rig.tsx        keyframed shots, damping, view offset for responsive composition
  lights.tsx            pass lamp → night → morning, procedural studio environment
  table.tsx             contact shadows and the light pool
  labels.tsx            DOM labels projected from 3D positions (aria-hidden; the text says the same)
  use-media.ts          reduced-motion and portrait media queries
components/marketing/cursor/
  plate-cursor.tsx         mounts the cursor in the marketing layout; follows the media query live
  plate-cursor-engine.ts   springs, grains, background sampling and drawing (Canvas 2D, no dependencies)
  plate-cursor.css         hides the system cursor once the plate draws; text fields keep the I-beam
components/marketing/score-parts.ts   plain names for Match AI's five score parts, shared by the
                                      home page and /how-it-works
```

Everything the scene shows is also stated in the HTML. The canvas is `aria-hidden`, and the page works without WebGL, JavaScript animation or the 3D chunk.

Development only: `/?stageTier=high|medium|low` forces a tier for visual QA. Production builds ignore it.

## 7. QA results (25 Nov 2026)

**Method.** Real renders were captured with Playwright and Chromium at 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024 and 390×844, at chosen points in every chapter. The test machine has no usable GPU, so WebGL ran on SwiftShader (software). Development captures were forced to the high tier, and the production build was captured at the tier it detected (low, because of the software renderer). The Rescue chapter's composition was also checked numerically: the camera rig's projection was reproduced with three.js for 13 landscape screen shapes from 1024×768 to 3440×1440, so that every plate, label and the stream of grains clear the text column, header and screen edges.

| Check | Result |
| --- | --- |
| ESLint / TypeScript | 0 errors (2 existing React Hook Form warnings) / 0 errors |
| Unit / integration tests | 99 / 37 passed (integration against a throwaway PostgreSQL) |
| `next build` | Succeeds. `/` and every marketing page are prerendered as static |
| End-to-end journeys | Not re-run. They start at `/login` and `/signup` and never open the marketing pages, and running them writes test organizations into the local database |
| Interaction suite (14 checks), dev and production builds | All pass. Match explainer: 92 at first, removing refrigeration makes it ineligible with the engine's own reason, reset, distance, pickup hours, partial capacity. Handover demo: each state, the lower quantity counted once, the 3D label mirrors the demo, start again. All 13 home page links resolve. The skip link and logo come first in the tab order. The mobile menu works |
| No WebGL | The poster is shown, all text and both demos work, no console errors |
| Reduced motion | Chapter stills, with text visible immediately. No pour, drips or parallax |
| Horizontal overflow | None on the home page at 1920, 1440, 1280, 1024, 768 or 390 px wide, and none on the other public pages at 1440 or 390 |
| Console | Only the `THREE.Clock` deprecation notice (raised inside @react-three/fiber) and SwiftShader's "GPU stall due to ReadPixels" during capture |
| Security headers | CSP unchanged (`connect-src 'self'`, no `unsafe-eval`). The scene makes no network requests |
| Initial JavaScript (gzip) | Home 248.8 KB, against 231.6 KB for `/about`. The 17.2 KB difference is the stage shell, the scroll timeline, both demos and the matching code they run |
| 3D chunk (gzip) | 250.1 KB, loaded after hydration and only when WebGL2 is available and Save-Data is off |

### Cursor and plain-language pass (26 Nov 2026)

| Check | Result |
| --- | --- |
| Cursor checks (11), dev and production builds | All pass. One canvas per page. The system cursor stays until the first move, then hides; a number field keeps the system cursor and the range sliders use the plate. One cursor after client-side navigation, none on `/login`. The drawing loop stops once everything settles. No page errors. No custom cursor with reduced motion or on a touch device |
| Interaction suite (15 checks), dev and production builds | All pass, with the new labels. The new check confirms that the explainer's points add up to the score shown (30 + 25 + 12 + 15 + 10 = 92) |
| Overflow | No horizontal overflow and no text spilling out of its box on `/`, `/how-it-works`, `/for-businesses`, `/for-recipients`, `/impact` or `/about` at 1920, 1440, 1280, 1024, 768 or 390 px wide. This check caught the plain-word score formula running past the text column, which is now fixed |
| 3D framing | The chapters' scroll positions moved by at most 0.01 of the timeline. The Match explainer still spans t 3.58–4.11 at 1440×900, the window the camera hold was verified against |
| Unit tests / `next build` | 99 passed / succeeds, with every marketing page still static |
| Initial JavaScript (gzip) | Home 255.4 KB (was 248.8 KB). The cursor adds about 6.6 KB to every public page; the lazy 3D chunk is unchanged at 250.1 KB |

### Defects found and fixed during QA

- *Production only:* on a software renderer the canvas was remounted to drop a tier. React Three Fiber's clean-up of the old canvas fired `webglcontextlost`, which the fallback took for a failure, so the page stayed on the poster. The tier is now decided before the canvas exists (a one-off WebGL2 probe), and only a canvas still on the page that loses its context counts as a failure.
- *Rescue chapter:* the camera pushed in while the Match explainer was on screen, which put the kitchen plate and two recipients under the panel on every landscape size. The map is now framed whole and the camera holds while the explainer is visible. The reason labels are narrower, and they have a backdrop because the stream of grains passes behind one of them.
- *Earlier passes:* mound and tick geometry culled by inverted winding; a three.js shadow-type deprecation; an `<output>` inside a `<label>` that became the labelled control; labels projected with a stale camera under reduced motion; text and scene overlapping on laptop and phone layouts.

### Not measured

- Frame rate on real GPUs and phones. Only SwiftShader was available. The frame-time governor lowers the pixel ratio when frames run long, and nothing renders while the page is idle or a paper section covers the stage.
- Browsers other than Chromium, and screen readers. The DOM structure, labels and keyboard order were checked, but not with NVDA or VoiceOver.
- How the cursor feels with a real mouse on a real GPU. The test browser ran the 3D stage in software at 6–10 frames a second; the cursor's motion was captured on the About page, which has no WebGL.

## 8. Known limitations

- The listing, the six organizations and the 14-day history in the scene are illustrative and labelled as such. The map is a diagram: positions are not geographic and do not follow the distances in the explainer.
- Full-page screenshots show the paper pages' text as blank, because that text reveals with the scroll. Capture viewport by viewport instead.
- `/login` and `/signup` refuse to run with local auth under `next start` unless `LOCAL_AUTH_ALLOW_PRODUCTION=true` is set. This is existing behaviour, unrelated to the site.
- The `motion` package is no longer used by the web app and can be removed from `apps/web/package.json`.

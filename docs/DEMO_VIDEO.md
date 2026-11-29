# Demo video

A four-minute narrated walkthrough of REPLATE AI, recorded from the running application (production build, seeded **synthetic** demo data).

| | |
| --- | --- |
| Length | 4:00 · 1920×1080 · 30 fps · H.264 + AAC |
| File | `REPLATE-AI-demo.mp4`, attached to the repository's GitHub release (upload it to YouTube or Vimeo for the Devpost link) |
| Captions | Burned in, and as a separate file: [demo/replate-ai-demo.srt](demo/replate-ai-demo.srt) |
| Thumbnail | [demo/thumbnail.jpg](demo/thumbnail.jpg) |
| Voice | Generated locally with Kokoro-82M (open-weight TTS, voice `af_heart`); no narration text was sent to any service |

## Chapters

For YouTube's chapter list (every chapter at least 10 seconds), paste:

```text
0:00 The problem
0:29 Predict, rescue, measure
0:41 Predict AI: forecasts and the backtest
1:10 Rescue: list surplus and match recipients
1:40 Rescue: the recipient accepts
1:56 Measure: dual confirmation
2:11 Measure: where the rest went
2:32 AI Analyst and administration
2:57 How we built it
3:29 Quality and feasibility
```

## What the judging criteria will see

| Criterion | Where in the video |
| --- | --- |
| Impact on the waste problem | Prevention (0:41), redistribution (1:10–2:11), recovery and the food recovery hierarchy (2:11) |
| Technical execution | Leakage-free forecasting with a walk-forward backtest (0:41), atomic database workflows (1:40), architecture (2:57) |
| Feasibility | Runs locally with no cloud accounts; deploys to Vercel, Render and Supabase; 210 automated tests (3:29) |
| Completeness and polish | Every step of the loop shown live in the real app, from listing to verified impact |
| Innovation | Match AI's explainable eligibility and scoring (1:10), honest measurement with basis labels (1:56, 2:11) |

## Script

**0:00 · Title**

> This is REPLATE AI. It helps food businesses waste less food, rescue what's left, and prove what changed.

**0:07 · The problem**

> In 2022 the world wasted over a billion tonnes of food. 290 million tonnes of it came from food service.
>
> Kitchens over-prepare, because running out feels worse than throwing food away.
>
> Good surplus gets binned, because finding someone to collect it in time is hard.
>
> And waste is rarely measured, so nobody knows if anything improved.

**0:29 · The loop: predict, rescue, measure**

> REPLATE closes the loop: predict how much to cook, rescue what's left, and measure only what was verified.
>
> Everything in this demo runs on synthetic data, and the app labels it that way.

**0:41 · Predict AI: forecasts, recommendations and the backtest**

> Predict AI learns each dish's demand from the kitchen's own history.
>
> It tests a simple average, a linear regression and a random forest on recent days they never saw, and only uses machine learning when it wins.
>
> Then it recommends how much to prepare, with a safety buffer sized from its own measured errors.
>
> Replaying ten weeks of synthetic history, following its advice would have cut overproduction by about a third, with less demand left unmet.

**1:10 · Rescue: list surplus with Classify AI, rank recipients with Match AI**

> When there is surplus anyway, listing it takes seconds.
>
> Classify AI suggests the category and possible allergens, but the business confirms every allergen before publishing.
>
> Match AI rules out every recipient that can't take it: wrong storage, no capacity, outside pickup hours, or too far away.
>
> It ranks the rest with a published formula, and explains every score. One click sends the offer.

**1:40 · Rescue: the community kitchen accepts and collects**

> The community kitchen sees the offer, with the same reasons.
>
> Accepting is atomic in the database: if two recipients accept at the same moment, exactly one wins.
>
> They schedule the pickup, and confirm the quantity they collected.

**1:56 · Measure: dual confirmation and verified impact**

> Food only counts as redistributed when both sides confirm the handover. It's counted once, at the lower confirmed quantity.
>
> That verified number is what the impact dashboard reports, and it is never mixed with estimates.

**2:11 · Measure: where the rest went, the food recovery hierarchy**

> Food that still can't be eaten is logged with the reason, and where it went: animal feed, compost, anaerobic digestion or landfill.
>
> So the kitchen sees the whole food recovery hierarchy: prevented, redistributed, recovered and disposed, each marked as estimated, verified or recorded.

**2:32 · AI Analyst**

> Anyone can ask the AI Analyst a question in plain English.
>
> It can only call read-only, approved queries for its own organization, and it cites its sources. Here it runs in built-in mode; with an API key, Claude does the reasoning.

**2:48 · Administration**

> Administrators verify every organization before it can give or receive food, and every change lands in an audit log.

**2:57 · How we built it**

> So, how did we build it?
>
> The web app is Next.js and React. Every request runs inside Postgres as the signed-in user, so row-level security decides what each organization can see.
>
> Accepting, scheduling and confirming are database functions that lock rows and enforce the workflow, even under concurrency.
>
> Predict AI is a Python service (FastAPI, scikit-learn) with leakage-free features and a walk-forward backtest. The analyst uses Claude with strict tool schemas.

**3:29 · Quality and feasibility**

> It's tested like production software: 112 unit tests, 52 integration tests on real Postgres, 36 for the forecasting service, and 10 end-to-end journeys in a browser.
>
> The backtest even caught two flaws in our own model. We fixed both, and added tests so they stay fixed.
>
> It runs locally with no cloud accounts, and is set up to deploy on Vercel, Render and Supabase.

**3:55 · Close**

> That is REPLATE AI. Waste less. Rescue more. Measure everything.

## How it was made

Everything on screen is the real application. Nothing is mocked or edited after recording.

1. **Data.** `npm run db:seed` creates the labelled synthetic demo organizations and history on an isolated database. The listing, offer, acceptance, pickup, both confirmations and the waste log in the video are created live during recording.
2. **Narration first.** `tools/demo-video/tts.py` turns [narration.json](../tools/demo-video/narration.json) into one WAV per line with Kokoro, and writes the planned timing of every line.
3. **Recording.** `tools/demo-video/record.mjs` drives headless Chromium on the GPU with Playwright, at a 1280×720 layout rendered at 1.5× (1920×1080 frames from the DevTools screencast). It moves a visible cursor, types and clicks like a person, and starts each step's visuals on that line's cue. When a step runs long, the line and every later one move with it, so voice and picture stay in sync.
4. **Slides.** The problem, architecture and quality slides are HTML (`slides.html`) in the app's own design language, revealed line by line.
5. **Assembly.** `overlays.mjs` renders captions, chapter chips and the backtest card. `assemble.py` (ffmpeg) turns each scene's frames into a constant-30 fps clip, places every narration line at its recorded time, normalises loudness to −16 LUFS in two passes, and encodes the final MP4 and the `.srt`.
6. **Checks.** `sheet.py` builds contact sheets at every line's start, middle and end. `transcribe_check.py` transcribes the final narration with Whisper (small.en) and compares it with the script word by word: 594 words, 98% identical; the remaining differences are spellings such as "tons" for "tonnes" and "superbase" for "Supabase".

### Reproduce

```bash
# 1. An isolated stack with demo data (see BUILD_STATUS.md / TESTING.md), e.g. web on :3390
# 2. Tools (Python 3.12, separate from the app):
uv venv tools/demo-video/.venv --python 3.12
uv pip install --python tools/demo-video/.venv -r tools/demo-video/requirements.txt
#    Kokoro model files (kokoro-v1.0.onnx, voices-v1.0.bin) into tools/demo-video/models
cd tools/demo-video
.venv/Scripts/python tts.py                     # narration + timings.json
BASE=http://localhost:3390 DEMO_PASSWORD=… ADMIN_EMAIL=… ADMIN_PASSWORD=… node record.mjs
node overlays.mjs
.venv/Scripts/python assemble.py                # -> REPLATE-AI-demo.mp4 + .srt
```

The listing scene creates data, so re-run `npm run db:seed` before recording the app scenes again. Pickup windows are real: record while the demo community kitchen is open (Mon–Sat, 07:00–22:00 London time).

## Honesty notes

- All data shown is synthetic and labelled as such in the app. The backtest figures are on synthetic data and are not real-world results.
- The AI Analyst runs in its deterministic mode in the video because no API key was configured; the narration says so.
- The problem statistics are from the UNEP Food Waste Index Report 2024 (data for 2022), cited on screen.

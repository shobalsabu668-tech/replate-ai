# Demo video

A three-minute narrated walkthrough of REPLATE AI, recorded in a real browser window. It opens on a new tab, types the address, follows the home page's story, then signs in to the demo restaurant and runs the whole loop live in the app: forecast, listing, matching, the community kitchen accepting, both confirmations, waste destinations and the AI Analyst. It closes on how we built it. Everything runs on the production build with seeded **synthetic** demo data.

| | |
| --- | --- |
| Length | 3:00 · 1920×1080 · 60 fps · H.264 + AAC |
| File | `REPLATE-AI-demo.mp4`, attached to the repository's GitHub release (upload it to YouTube or Vimeo for the Devpost link) |
| Captions | Burned in, and as a separate file: [demo/replate-ai-demo.srt](demo/replate-ai-demo.srt) |
| Thumbnail | [demo/thumbnail.jpg](demo/thumbnail.jpg) |
| Voice | Generated locally with Kokoro-82M (open-weight TTS, voice `af_heart`); no narration text was sent to any service |

## Chapters

For YouTube's chapter list (every chapter at least 10 seconds), paste:

```text
0:00 Opening the website
0:17 The idea, told by the home page
0:39 Live demo: signing in to the demo restaurant
0:49 Predict AI: forecasts and preparation advice
1:11 Rescue: listing surplus with Classify AI
1:31 Match AI: who can take it, and why
1:42 The community kitchen accepts and collects
1:53 Verified impact: both sides confirm
2:07 Where the rest went: the food recovery hierarchy
2:27 AI Analyst
2:37 How we built it
```

## What the judging criteria will see

| Criterion | Where in the video |
| --- | --- |
| Impact on the waste problem | The scale of food-service waste (0:00), prevention with Predict AI (0:49), redistribution (1:11–2:07), recovery and the food recovery hierarchy (2:07) |
| Technical execution | Models tested on unseen days before use (0:49), explainable eligibility and scoring (1:31), atomic acceptance (1:42), verified-only impact (1:53), architecture (2:37) |
| Feasibility | One real browser, a production build, every step live; runs locally with no cloud accounts; 210 automated tests (2:37) |
| Completeness and polish | From typing the address to a verified handover and a logged waste destination, without leaving the browser |
| Innovation | Food counted only when both sides confirm; Match AI explains every score; the backtest that caught our own model's flaws (2:37) |

## Script

**0:00 · Opening the website**

> In 2022 the world wasted over a billion tonnes of food. 290 million tonnes of it came from food service: restaurants, canteens and caterers.
> *(on screen: Source: UNEP Food Waste Index Report 2024)*
>
> Meet REPLATE AI. It helps kitchens waste less, rescue what's left, and measure everything.

**0:17 · The idea, told by the home page**

> Food gets wasted twice: once when kitchens cook too much, and again when the extra can't find a home in time.
>
> So Predict AI learns from each kitchen's own history, and suggests how much to cook.
>
> What's left goes only to groups that can really use it, with the right storage, capacity and pickup hours.
>
> And food only counts as rescued once both sides confirm the handover.

**0:39 · Live demo: signing in to the demo restaurant**

> Let's run it as a demo restaurant. Everything you'll see is synthetic data, and the app labels it that way.

**0:49 · Predict AI: forecasts and preparation advice**

> Predict AI tests a simple average, a regression and a random forest on days they never saw, and only uses machine learning when it wins.
>
> Then it recommends how much to prepare, with a safety buffer sized from its own measured errors.
>
> Replaying ten weeks of synthetic history, its advice would have cut overproduction by about a third.
> *(on screen: Walk-forward backtest on synthetic data: overproduction −33% (portions), −22% (kg) vs cooking by habit)*

**1:11 · Rescue: listing surplus with Classify AI**

> Still have surplus? Listing it takes seconds.
>
> Classify AI suggests the category and possible allergens, and the business confirms every one before publishing.

**1:31 · Match AI: who can take it, and why**

> Match AI rules out groups that can't take it, ranks the rest with a published formula, and explains every score.
>
> One click sends the offer.

**1:42 · The community kitchen accepts and collects**

> The community kitchen accepts. If two groups accept at the same moment, exactly one gets it.
>
> They schedule a pickup, and confirm how much they collected.

**1:53 · Verified impact: both sides confirm**

> When the restaurant confirms too, the food counts as redistributed: once, at the lower confirmed quantity.
>
> That verified number is what the impact dashboard reports, never mixed with estimates.

**2:07 · Where the rest went: the food recovery hierarchy**

> Food that can't be eaten is logged with where it went: compost, anaerobic digestion, animal feed or landfill.
>
> So every kitchen sees its whole food recovery hierarchy: prevented, redistributed, recovered and disposed.

**2:27 · AI Analyst**

> And anyone can ask the AI Analyst in plain English. It runs only approved, read-only queries, and cites its sources.
> *(on screen: Shown in built-in mode. With an API key, Claude does the reasoning.)*

**2:37 · How we built it**

> We built it with Next.js and PostgreSQL, where row-level security and database functions enforce every rule, plus a Python forecasting service.
>
> It's backed by 210 automated tests, and our backtest even caught two flaws in our own model, which we fixed.
>
> That's REPLATE AI. Waste less. Rescue more. Measure everything.

## How it was made

Everything on screen is the real website and application, in one browser window. There are no slides and no mock-ups.

1. **Data.** `npm run db:seed` creates the labelled synthetic demo organizations and history on an isolated database. The listing, offer, acceptance, pickup, both confirmations, the waste log and the analyst's answer are created live during the take. The web server runs with `SHOW_DEMO_CREDENTIALS=true`, so signing in is one click.
2. **Narration first.** [`tts.py`](../tools/demo-video/tts.py) turns [`narration.json`](../tools/demo-video/narration.json) into one WAV per line with Kokoro and records each line's length.
3. **Recording.** [`record.mjs`](../tools/demo-video/record.mjs) opens Brave with a fresh, throwaway profile: no extensions, no toolbar extras, no saved logins. The window is maximised at 1.25× scale and kept on top, and Windows Desktop Duplication (ffmpeg `ddagrab`) captures it at 60 fps. Playwright drives the page over the DevTools protocol, with a visible pointer on app pages; the public site draws its own 3D plate cursor. The address is typed into the real address bar. Each narration line starts at a logged moment, and the script waits for it to finish before moving on, so voice and picture can't drift apart. Account switches happen off camera between segments. Off-camera magenta flashes pin the wall clock to the capture.
4. **Editing.** [`compose.mjs`](../tools/demo-video/compose.mjs) finds the flashes and fits capture time to wall-clock time (residuals under 30 ms). It keeps only the logged segments, places the window on a backdrop and applies the logged camera moves, each framed on a page element. It dissolves across cuts and slides the window aside for the end card ([`endcard.mjs`](../tools/demo-video/endcard.mjs), set in the site's own fonts). It burns in the captions, with chapter labels and on-screen source notes, using libass. Finally it normalises loudness to −16 LUFS in two passes and encodes H.264 (BT.709).
5. **Checks.** `node record.mjs --dry` walks the whole script in an invisible browser and saves a still for every line. `node compose.mjs stills 12.5,60` renders any moment of the edit. [`transcribe_check.py`](../tools/demo-video/transcribe_check.py) transcribes the finished video with Whisper (small.en) and compares it with the script word by word.

### Reproduce

```bash
# 1. An isolated stack with fresh demo data (see TESTING.md), web on :3390 with SHOW_DEMO_CREDENTIALS=true
# 2. Tools (Windows; Brave; ffmpeg 6+ with ddagrab and libass, e.g. a gyan.dev build; Python 3.12):
cd tools/demo-video && npm install
uv venv .venv --python 3.12 && uv pip install --python .venv -r requirements.txt
#    Kokoro model files (kokoro-v1.0.onnx, voices-v1.0.bin) into tools/demo-video/models
.venv/Scripts/python tts.py                      # narration + work/narration/manifest.json
node record.mjs --dry                            # rehearsal, stills in work/dry
FFMPEG=/path/to/ffmpeg node record.mjs           # the take: Brave fills the screen for ~4 minutes
node endcard.mjs
FFMPEG=/path/to/ffmpeg node compose.mjs render   # -> work/final/REPLATE-AI-demo.mp4 + .srt
.venv/Scripts/python transcribe_check.py
```

The take creates data, so run `npm run db:seed` before each one. Pickup windows are real: record while the demo community kitchen can collect before the listing's deadline. Turn off desktop notifications during a take: anything that pops up over the window is captured.

## Honesty notes

- All data shown is synthetic and labelled as such in the app. The backtest figures are on synthetic data and are not real-world results; the caption says so.
- The AI Analyst runs in its built-in (deterministic) mode because no API key was configured; an on-screen note says so.
- The problem statistics are from the UNEP Food Waste Index Report 2024 (data for 2022), cited on screen.
- Beyond cuts, zooms and dissolves, one repair was made. A desktop call notification covered the left edge of the window for about seven seconds while the Record waste dialog was open. That area, which is outside the dialog, was replaced with the same area from a frame half a second earlier, when only the unchanging page backdrop was there. The 0.8 seconds where it overlapped the dialog closing were cut. No app content was changed.

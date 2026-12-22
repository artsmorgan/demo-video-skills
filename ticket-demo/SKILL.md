---
name: ticket-demo
description: Turn a list of tickets and their acceptance criteria into a narrated demo video (MP4) of any web app — title card, English subtitles, voice-over, no frozen or empty stretches. Use when the user wants a demo, walkthrough or screencast of features that shipped, a sprint or release demo, or "the video for these tickets", even if they only paste ticket keys or a CSV.
---

# ticket-demo

Builds a demo video of a web app from the tickets it should show. Every acceptance criterion (AC)
becomes something the viewer *sees happen* in the real app, with a subtitle saying it and a voice
reading it. Everything runs locally: Playwright drives and records the browser, macOS `say` speaks,
ffmpeg assembles. No screen content or narration is sent to a third-party service.

Deliverables: `videos/<name>.mp4` (H.264 + AAC, 30 fps), the script `videos/<name>.src.json` (re-record
whenever the UI changes), a contact sheet for review, and a short chat message describing the demo.

## Setup (once per machine)

```bash
cd <this-skill-dir> && npm install && npx playwright install chromium
```
Needs `ffmpeg`/`ffprobe` on PATH and macOS `say` (voice `Samantha` narrates, `Daniel` plays a
simulated microphone). On other systems swap `say` in `scripts/narrate.py` for any local TTS.

Scripts (all generic):
- `scripts/record.mjs` — runs a JSON script in a real browser, draws subtitles, cursor, highlights and
  title cards, records the video and logs when each subtitle/voice starts. `sesion` saves a login.
- `scripts/narrate.py` — `prep` makes one voice clip per subtitle/narration and sizes each hold to it;
  `mux` lays the clips over the recording at the logged moments.
- `scripts/finish.py` — starts at the title card, cuts frozen+silent stretches, plays silent typing
  and loading at 2×, re-encodes. Narration is never cut, so voice and picture stay in sync.
- `scripts/check.py` — reports any dead stretch left and writes a contact sheet.

## Workflow

### 1. Tickets → storyboard
Input: ticket keys (read them with the issue tracker's tools if connected), a CSV export, or pasted
text. Collect each ticket's summary and AC, then write a storyboard before touching the app — one row
per AC:

| Ticket | AC | What the viewer must SEE | Screen / control | Subtitle (≤ 2 lines) |

- Tell one story, not a checklist: order beats as a user lives them (problem → action → result).
- An AC that cannot be seen (a background job, a permission rule) gets one honest subtitle over the
  screen where it applies, or is left out and listed in the delivery notes. Never fake a result.
- Say persona changes in a subtitle ("Now the admin…"). If one login plays several roles, say so in
  the delivery notes.
- Aim for 60–120 s. Subtitles: short, present tense, English, about *why it matters*, not which
  button is pressed.

### 2. Verify every beat against the running app (do not skip)
- Find each screen and its controls in the source; take selectors from real `aria-label`s, roles
  and visible text.
- **Non-deterministic output (AI answers, live data):** call the app's API directly 3+ times for every
  input the script uses, in the exact state the demo creates. Only script a beat that holds every
  time. If an "after the fix" beat does not actually change the result, drop it and tell the user.
- Choose demo data that makes results visible (records that exist, non-empty lists).
- Write a small reset for the project (clear chat history, created records, flags, settings the demo
  changes) and run it before every take, so each take starts from the same state.

### 3. Sign in without passwords in the script
`node scripts/record.mjs sesion <login-url> session.json` lets a person sign in by hand and saves
the session. Alternatively, sign in with a short Playwright snippet that reads the project's *test*
login from environment variables. The session file is a credential: keep it out of the repo and
delete it at the end. Local or test environments and test accounts only.

### 4. Write the script (`videos/<name>.src.json`)
Every step is in `references/script-format.md`. Skeleton:

```json
{ "ancho": 1280, "alto": 800, "idioma": "en-US", "pausaMs": 700, "pausaFinalMs": 2500, "recortarInicioSeg": 2,
  "pasos": [
    { "ir": "<app-url>" },
    { "esperarA": "<selector that proves the page is ready>", "ms": 1200 },
    { "tarjeta": "<div style=\"font-size:16px;letter-spacing:3px;opacity:.75\">PRODUCT · FEATURE</div><div style=\"font-size:40px;font-weight:700\">Headline</div><div style=\"font-size:40px;font-weight:700;color:#7fd1ff\">second line</div>", "ms": 600 },
    { "narrar": "One or two spoken sentences that frame the demo." },
    { "tarjeta": "", "ms": 500 },
    { "subtitulo": "What the viewer is about to see." },
    { "clic": "role=button[name=\"Save\"]" },
    { "subtitulo": "Shown text.", "voz": "Spoken text when it should differ." },
    { "tarjeta": "<div style=\"font-size:36px;font-weight:700\">Closing line</div>", "ms": 600 },
    { "narrar": "Closing sentence." }
  ] }
```
- Every `subtitulo` is also spoken; `voz` changes only what is said (phonetic spelling of product
  names the voice gets wrong).
- Desktop 1280×800. Mobile: `"ancho": 390, "alto": 844, "movil": true` (recorded at 2×), and move
  subtitles to the top with `subtituloCss` so they do not cover the input.
- Wait for slow results with `esperarOculto` on the spinner/Stop button, not fixed pauses.
- Voice input features: `dictar` plays a spoken clip into a fake microphone.

### 5. Record, and look at what was recorded
```bash
python3 scripts/narrate.py prep videos/<name>.src.json work/<name>.json work/audio
node scripts/record.mjs grabar work/<name>.json --sesion session.json --salida work/<name>.mp4
```
A failed step prints the step and saves `…-fallo-pasoN.png`; read it before changing a selector.
After a full take, extract frames (`ffmpeg -sseof -3 -i work/<name>.mp4 -frames:v 1 last.png`) and
read every dynamic result on screen: it can differ from what the probe returned. If a take is wrong,
reset and record again; if it keeps failing, change the beat.

### 6. Voice, trim, check
```bash
python3 scripts/narrate.py mux work/<name>-crudo work/<name>.mp4 work/<name>-audio.mp4
python3 scripts/finish.py work/<name>-audio.mp4 work/<name>-crudo videos/<name>.mp4
python3 scripts/check.py videos/<name>.mp4
```
`check.py` must report no frozen+silent stretch. Open the contact sheet and confirm each AC beat is
visible, no subtitle covers the control in use, and no real personal data, secrets or tokens appear.

### 7. Deliver
- Send the MP4 and say what it shows, which AC it covers and which it does not, and anything odd seen
  while recording (a bug found on camera is worth a ticket).
- Offer a chat message: title line, 3–5 numbered beats, one sentence on why it matters.
- Reset the demo state; delete `work/` (the `*-crudo` folders hold every raw frame) and the session file.

## Prompt to start it

> Build a demo video for these tickets: <keys / CSV / pasted list>. Use their acceptance criteria as
> the storyboard. Desktop 1280×800, title card, English subtitles and voice-over, no frozen stretches.
> The app runs at <url>; test login is <where to find it>. Verify every dynamic result before recording.

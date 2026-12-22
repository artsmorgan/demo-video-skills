# demo-video-skills

Agent skills for making product demo videos of web apps.

## ticket-demo

Turns a list of tickets and their acceptance criteria into a narrated demo video (MP4) of the real app:
title card, English subtitles, voice-over, and no frozen or empty stretches. Playwright drives and
records the browser, macOS `say` speaks, ffmpeg assembles. Everything runs locally.

### Install

Copy `ticket-demo/` into your skills folder (`~/.claude/skills/` or a project's `.claude/skills/`), then:

```bash
cd ticket-demo && npm install && npx playwright install chromium
```

Requires `ffmpeg`/`ffprobe` and macOS `say` (or swap in another local TTS in `scripts/narrate.py`).

### Use

> Build a demo video for these tickets: <keys / CSV / pasted list>. Use their acceptance criteria as
> the storyboard. Desktop 1280×800, title card, English subtitles and voice-over, no frozen stretches.
> The app runs at <url>; test login is <where to find it>. Verify every dynamic result before recording.

See `ticket-demo/SKILL.md` for the workflow and `ticket-demo/references/script-format.md` for the script steps.

---
name: demo-video
description: "Use when the user says /demo-video, 'make a demo video', 'record a walkthrough', 'video tutorial', 'tutorial videos for <app>', or wants a narrated screen recording of a feature or flow in any web app (Bobb, FLG CRM, Meerkat, client sites). Modes: sales or walkthrough."
argument-hint: "[sales|walkthrough] <app or repo> <feature or flows>"
---

# /demo-video

Turns a feature or flow in any web app into a narrated, captioned video: the real app in a framed window, a gliding cursor with click rings, a voice reading the script, one-line captions timed to the voice, a title card in the app's brand. Runs only when asked.

First run: six FLG CRM tutorials, 2026-11-21 (`examples/flg-crm`). Setup for a new machine is in `README.md`.

## Modes

| Mode | Length | Shape |
|---|---|---|
| `walkthrough` (default) | under 2 min, ideally 25–45 s per flow | One flow start to finish. Every click and keystroke visible. A step label (`"step"`) on each screen. One video per flow. |
| `sales` | 60–90 s | Opens on the pain, 3 app steps, a price/offer `end` card, one call to action. |

## How a run goes

1. **Learn the app from its repo.** How to start it locally, how to seed demo data, how to sign in, where the feature lives. Use the repo's own run or `verify-<app>` skill when it has one.
2. **Data: a throwaway local copy with fake data, never production, never a real send.** If the only local copy holds real customer data, make another (see Gotchas). Prove it is fake by counting, not reading: e.g. every email on the fake domain. A real company's public site is fine only when the video judges output quality.
3. **Brand** from the app's own CSS and site: accent color, font (Google Fonts CSS URL), logo file. Goes in the board's `brand`.
4. **Write one storyboard per video** (`references/boards.md`). Script rules: `references/script.md`.
5. **Rehearse free** until every board records clean: `rehearse.py` (estimated timing, no voice spend) then `clip.mjs`. A missing or covered target stops the run with `failed.png`; fix the board, never skip the step.
6. **Voice, then record for real, then finish** (below).
7. **Check before handover.** Read `check/sheet.jpg` and every `check/line-NN.jpg` yourself, plus `check/report.json`. Look for: the step actually happened on screen, nothing skipped, caption not hiding anything, fake data only. Say plainly that you cannot hear the voice.
8. **Deliver**: the mp4s + `poster.jpg` in chat, plus a share link (Artifact). Hosting on a product site only when asked.

## Commands

Tools live in `tools/`. A plugin update replaces this folder, so install the Node packages whenever `tools/node_modules` is missing (first line below). Output: `~/code/scratch/demo-video/<date>-<slug>/`, with `boards/` and `runs/<board>/`.

```bash
T=${CLAUDE_SKILL_DIR}/tools
[ -d $T/node_modules ] || (cd $T && npm install && npx playwright-core install chromium-headless-shell)
python3 $T/rehearse.py board.json runs/x/tts && node $T/clip.mjs $URL board.json runs/x/tts runs/x   # rehearsal
DEMO_URL=$URL $T/run.sh board.json runs/x                      # voice + record + finish, one machine
$T/run.sh --stage voice|record|finish board.json runs/x        # one stage at a time
```

- **Voice**: ElevenLabs **Eric**, `elevenlabs/eleven-v4-turbo`, through OpenRouter (`voice.py`). Key: `OPENROUTER_API_KEY_DEMO_VIDEO`, else `OPENROUTER_API_KEY`, in the environment. About 4¢ per 1,000 characters. A failed call stops the run: no fallback voice, ever.
- **Caption timing**: Whisper, locally on an Apple Silicon Mac (`align.py`, `mlx-community/whisper-large-v3-turbo`, downloaded on first use): `uv run --python 3.12 --with mlx-whisper python align.py runs/x/tts`.
- **Finish**: `compose.py` (1920×1200 H.264, title card, framed window, captions, step labels, end card, voice, click and key sounds, loudnorm −16 LUFS, poster) and `check.py`.

## Gotchas

- **Secrets over SSH**: a key manager that reads the macOS keychain fails in an SSH session. Read the key where you are and pipe it to the remote command's stdin (`… | ssh host 'IFS= read -r K; export OPENROUTER_API_KEY_DEMO_VIDEO="$K"; …'`). Never write it to a file.
- **Split machines are fine.** The board's run folder is portable (relative frame paths). Typical split: app + `clip.mjs` where the fake-data app runs; `voice.py`, `align.py`, `compose.py`, `check.py` on the machine with ffmpeg, Whisper and uv. Copy `tts/timeline.json` to the recorder and the run folder back.
- **Twenty apps (FLG CRM)**: `twenty local start <ver> --test` gives a second instance on :2021 (`twenty-app-dev-test`), separate from the real-data :2040. The test volume can hold leftovers; count before trusting it. Rename the demo workspace and the demo user (and the FLG app's `_staffMember` row for the login) so "Apple"/"Tim Apple" don't show; then `redis-cli FLUSHALL` in the container. Each run creates real records: soft-delete everything created after a cutoff between takes.
- **Lists don't live-update in the FLG CRM**: after closing a side panel, click Refresh. The Red Zone card on the left only updates when the household is reopened (a CRM bug, 2026-11-21): reopen it on camera.
- **Hover overlays block clicks**: a table cell's hover box covers its own text, and Twenty's search shows a preview card that repeats the record name. Use `"force": true` on a click you know is right, and target search results by their row (`button[data-selection-appearance]:has-text("…"):has-text("Household"):not(:has-text("member"))`). `:text-matches()` did not match there; `:has-text` did.
- **The first click on a field after typing a title only blurs the title** (Twenty's Assignee): click it twice.
- **Voice lines shorter than their actions are normal** in walkthroughs: the recorder waits for the actions, then the voice length + 0.45 s. Keep the words for a line about what that line's actions show.
- **Fake data reads as Latin**: notes in faker exports are lorem ipsum. Fine for tutorials; never swap in real notes to make it read better.

## Never

- Record, screenshot or narrate a workspace with real client data, or send a real email/message from a demo.
- Put client names or record contents in the board, the script, a commit or chat.
- Fall back to another voice when ElevenLabs fails.

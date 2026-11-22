# /demo-video setup

One-time setup on the Mac that will run it (Apple Silicon, for local Whisper):

1. Copy this folder to `~/.claude/skills/demo-video`.
2. Install the tools: `brew install ffmpeg node uv`, then `cd ~/.claude/skills/demo-video/tools && npm install && npx playwright-core install chromium-headless-shell`.
3. Get an OpenRouter key (https://openrouter.ai/settings/keys; a cap of $10 a month is plenty) and have it in your environment as `OPENROUTER_API_KEY` when you run the skill.

Then in Claude Code: `/demo-video walkthrough <app> <the flow to show>`. It records on a local copy of the app with fake data, never real customer data.

A video costs a few cents of voice. The first caption run downloads the Whisper model (about 1.6 GB).

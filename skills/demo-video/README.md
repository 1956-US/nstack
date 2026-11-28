# /demo-video setup

One-time setup on the Mac that will run it (Apple Silicon, for local Whisper):

1. Install the nstack plugin (see the top-level README).
2. Install the system tools: `brew install ffmpeg node uv`. The skill installs its Node packages itself on first run.
3. Get an OpenRouter key (https://openrouter.ai/settings/keys; a cap of $10 a month is plenty) and have it in your environment as `OPENROUTER_API_KEY` when you run the skill.

Then in Claude Code: `/demo-video walkthrough <app> <the flow to show>`. It records on a local copy of the app with fake data, never real customer data.

A video costs a few cents of voice. The first caption run downloads the Whisper model (about 1.6 GB).

#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: DEMO_URL=http://localhost:PORT run.sh <board.json> [out-dir]
       run.sh --stage voice|record|finish <board.json> <out-dir>

voice   ElevenLabs lines + Whisper timing into <out-dir>/tts (needs the OpenRouter key and uv)
record  the screencast into <out-dir> (needs DEMO_URL and the app running)
finish  compose + check (needs ffmpeg)
With no --stage, runs all three. Needs OPENROUTER_API_KEY in the environment.
EOF
  exit 64
}

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
stage=all
if [ "${1:-}" = "--stage" ]; then stage="${2:-}"; shift 2; fi
board="${1:-}"; [ -n "$board" ] && [ -f "$board" ] || usage
name="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["name"])' "$board")"
out="${2:-$HOME/code/scratch/demo-video/$(date +%Y-%m-%d)-$name}"
mkdir -p "$out"
die() { echo "demo-video: $*" >&2; exit 1; }

[ -d "$HERE/node_modules/playwright-core" ] || (cd "$HERE" && npm install --silent --no-audit --no-fund) || die "npm install in $HERE failed"

if [ "$stage" = all ] || [ "$stage" = voice ]; then
  for t in ffmpeg ffprobe uv; do command -v "$t" >/dev/null || die "$t is not installed"; done
  python3 "$HERE/voice.py" "$board" "$out/tts"
  uv run --quiet --python 3.12 --with mlx-whisper python "$HERE/align.py" "$out/tts"
fi
if [ "$stage" = all ] || [ "$stage" = record ]; then
  [ -n "${DEMO_URL:-}" ] || die "DEMO_URL is not set (the running app's base URL, local only)"
  node "$HERE/clip.mjs" "$DEMO_URL" "$board" "$out/tts" "$out"
fi
if [ "$stage" = all ] || [ "$stage" = finish ]; then
  for t in ffmpeg ffprobe node; do command -v "$t" >/dev/null || die "$t is not installed"; done
  python3 "$HERE/compose.py" "$board" "$out" "$out/tts"
  python3 "$HERE/check.py" "$board" "$out" || echo "demo-video: check found problems; see $out/check/report.json" >&2
fi
echo "demo-video: $out"

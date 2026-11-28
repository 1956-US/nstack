USAGE = """Voice for one storyboard: one ElevenLabs call per line through OpenRouter, default voice Eric on Eleven v4 Turbo.
Writes line-NN.wav (48 kHz mono) into the output folder. align.py then times the captions.

Usage: python3 voice.py <board.json> <out-dir>

Key: $OPENROUTER_API_KEY_DEMO_VIDEO, else $OPENROUTER_API_KEY.
Voice: the board's "voice" ({"model", "voice"}), else Eric. Each line is cached by model, voice and words under
$DEMO_VIDEO_CACHE (default ~/.cache/demo-video/tts). A failed call stops the run; there is no fallback voice.
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

URL = "https://openrouter.ai/api/v1/audio/speech"
DEFAULT = {"model": "elevenlabs/eleven-v4-turbo", "voice": "eric"}
KEY_NAMES = ("OPENROUTER_API_KEY_DEMO_VIDEO", "OPENROUTER_API_KEY")


class VoiceError(Exception):
    pass


def api_key(env=os.environ):
    for name in KEY_NAMES:
        if env.get(name):
            return env[name]
    raise VoiceError(f"no OpenRouter key: set {' or '.join(KEY_NAMES)} ")


def synthesize(text, voice, key, urlopen=urllib.request.urlopen):
    body = json.dumps({"model": voice["model"], "input": text, "voice": voice["voice"], "response_format": "mp3"}).encode()
    req = urllib.request.Request(URL, data=body, method="POST", headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    try:
        res = urlopen(req, timeout=180)
        raw = res.read()
    except urllib.error.HTTPError as e:
        raise VoiceError(f"OpenRouter answered {e.code} for {voice['model']} {voice['voice']}: {e.read()[:300].decode('utf8', 'replace')}") from e
    except urllib.error.URLError as e:
        raise VoiceError(f"OpenRouter unreachable: {e.reason}") from e
    if len(raw) < 1000 or raw[:1] == b"{":
        raise VoiceError(f"OpenRouter returned no audio for {text[:60]!r}: {raw[:200]!r}")
    return raw


def to_wav(mp3, wav):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", mp3, "-ar", "48000", "-ac", "1", wav], check=True)


def seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


def cache_key(text, voice):
    return hashlib.sha256(json.dumps({"url": URL, **voice, "text": text}, sort_keys=True).encode()).hexdigest()[:24]


def run(board_path, out_dir, key=None, cache_dir=None, urlopen=urllib.request.urlopen):
    board = json.load(open(board_path))
    voice = {**DEFAULT, **(board.get("voice") or {})}
    os.makedirs(out_dir, exist_ok=True)
    if cache_dir:
        os.makedirs(cache_dir, exist_ok=True)
    lines = []
    for i, line in enumerate(board["lines"]):
        spoken = line["say"]
        k = cache_key(spoken, voice)
        mp3 = os.path.join(out_dir, f"line-{i:02d}.mp3")
        wav = os.path.join(out_dir, f"line-{i:02d}.wav")
        cached = os.path.join(cache_dir, f"{k}.mp3") if cache_dir else None
        if cached and os.path.exists(cached):
            shutil.copyfile(cached, mp3)
        else:
            raw = synthesize(spoken, voice, key or api_key(), urlopen)
            open(mp3, "wb").write(raw)
            if cached:
                shutil.copyfile(mp3, cached)
        to_wav(mp3, wav)
        lines.append({"voice": k, "say": spoken, "caption": line.get("caption", spoken), "duration": round(seconds(wav), 3)})
    json.dump({"voice": voice, "lines": lines}, open(os.path.join(out_dir, "voice.json"), "w"), indent=1)
    total = sum(l["duration"] for l in lines)
    print(board["name"], voice["voice"], [l["duration"] for l in lines], f"{total:.1f}s", f"{sum(len(l['say']) for l in lines)} chars")
    return lines


def main(argv):
    if len(argv) < 2:
        print(USAGE, file=sys.stderr)
        return 64
    cache = os.environ.get("DEMO_VIDEO_CACHE") or os.path.expanduser("~/.cache/demo-video/tts")
    try:
        run(argv[0], argv[1], None, cache)
    except VoiceError as e:
        print(f"demo-video: voice for {argv[0]}: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

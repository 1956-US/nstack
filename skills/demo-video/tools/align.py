USAGE = """Caption timing: runs Whisper on each voice line to get word start times, then splits each caption into one-line
phrases timed to the voice. Reads voice.json from voice.py, writes words-NN.json and timeline.json.

Usage: uv run --python 3.12 --with mlx-whisper python align.py <tts-dir>

Model: $DEMO_VIDEO_WHISPER (default mlx-community/whisper-large-v3-turbo, downloaded from Hugging Face on first use).
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from captions import chunks_of  # noqa: E402

MODEL = os.environ.get("DEMO_VIDEO_WHISPER", "mlx-community/whisper-large-v3-turbo")


def words_for(wav, prompt):
    import mlx_whisper

    res = mlx_whisper.transcribe(wav, path_or_hf_repo=MODEL, word_timestamps=True, language="en", initial_prompt=prompt)
    return [{"word": w["word"], "start": round(w["start"], 3), "end": round(w["end"], 3)} for s in res.get("segments", []) for w in s.get("words", [])]


def main(argv):
    if len(argv) < 1:
        print(USAGE, file=sys.stderr)
        return 64
    tts = argv[0]
    voice = json.load(open(os.path.join(tts, "voice.json")))
    timeline = []
    for i, line in enumerate(voice["lines"]):
        wav = os.path.join(tts, f"line-{i:02d}.wav")
        cache = os.path.join(tts, f"words-{i:02d}.json")
        if os.path.exists(cache) and json.load(open(cache)).get("say") == line["say"]:
            words = json.load(open(cache))["words"]
        else:
            words = words_for(wav, line["say"])
            json.dump({"say": line["say"], "words": words}, open(cache, "w"), indent=1)
        if not words:
            print(f"demo-video: Whisper heard no words in line {i + 1} ({wav}); captions for it fall back to even spacing", file=sys.stderr)
        timeline.append({"voice": line["voice"], "duration": line["duration"], "chunks": chunks_of(line["caption"], words, line["duration"])})
    json.dump(timeline, open(os.path.join(tts, "timeline.json"), "w"), indent=1)
    print(f"timed {len(timeline)} lines, {sum(len(t['chunks']) for t in timeline)} captions")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

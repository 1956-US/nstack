USAGE = """Rehearsal timing: writes <out-dir>/timeline.json with each line's length estimated from its words (about 2.6 words a
second), so clip.mjs can rehearse a storyboard against the app before any paid voice call. Not for a final cut.

Usage: python3 rehearse.py <board.json> <out-dir>
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from captions import chunks_of  # noqa: E402


def main(argv):
    if len(argv) < 2:
        print(USAGE, file=sys.stderr)
        return 64
    board = json.load(open(argv[0]))
    os.makedirs(argv[1], exist_ok=True)
    timeline = []
    for line in board["lines"]:
        dur = round(max(1.6, len(line["say"].split()) / 2.6), 3)
        timeline.append({"voice": "rehearsal", "duration": dur, "chunks": chunks_of(line.get("caption", line["say"]), [], dur)})
    json.dump(timeline, open(os.path.join(argv[1], "timeline.json"), "w"), indent=1)
    print(f"rehearsal timeline: {len(timeline)} lines, {sum(t['duration'] for t in timeline):.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

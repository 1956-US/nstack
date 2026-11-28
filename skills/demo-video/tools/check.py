USAGE = """Checks a finished video before handover: grabs the frame at the end of every voice line from the final mp4 (captions
included) into check/line-NN.jpg and one contact sheet, measures loudness, flags captions too wide for one line and
a length outside the mode's range. Read the sheet and every line frame yourself: this script cannot judge them.

Usage: python3 check.py <board.json> <run-dir>
Writes <run-dir>/check/ and prints a JSON report. Exit 1 when a hard check fails.
"""

import json
import os
import re
import subprocess
import sys

RANGES = {"sales": (55, 95), "walkthrough": (10, 120)}


def main(argv):
    if len(argv) < 2:
        print(USAGE, file=sys.stderr)
        return 64
    board = json.load(open(argv[0]))
    run_dir = os.path.abspath(argv[1])
    mp4 = f"{run_dir}/{board['name']}.mp4"
    timing = json.load(open(f"{run_dir}/timing.json"))
    comp = json.load(open(f"{run_dir}/compose.json"))
    out = f"{run_dir}/check"
    os.makedirs(out, exist_ok=True)
    problems, notes = [], []

    timeline = json.load(open(f"{run_dir}/tts/timeline.json"))
    shots = []
    for i, s in enumerate(timing["starts"]):
        at = comp["t0"] + s + max(0.3, timeline[i]["duration"] - 0.25)
        path = f"{out}/line-{i + 1:02d}.jpg"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{at:.3f}", "-i", mp4, "-frames:v", "1", "-q:v", "3", path], check=True)
        shots.append(path)
    cols = 3
    rows = (len(shots) + cols - 1) // cols
    listing = f"{out}/sheet.txt"
    open(listing, "w").write("\n".join(f"file '{p}'\nduration 1" for p in shots) + "\n")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", listing, "-vf", f"scale=640:-1,tile={cols}x{rows}:padding=8:color=white", "-frames:v", "1", "-q:v", "3", f"{out}/sheet.jpg"], check=True)

    loud = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", mp4, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    lufs = re.findall(r"I:\s+(-?[\d.]+) LUFS", loud)
    peak = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", loud)
    lufs_v = float(lufs[-1]) if lufs else None
    peak_v = float(peak[-1]) if peak else None
    if lufs_v is None or not -18.5 <= lufs_v <= -13.5:
        problems.append(f"loudness {lufs_v} LUFS is outside -18.5 to -13.5")
    if peak_v is not None and peak_v > -0.5:
        problems.append(f"true peak {peak_v} dBFS is above -0.5")

    over = json.load(open(f"{run_dir}/assets/overflow.json")) if os.path.exists(f"{run_dir}/assets/overflow.json") else []
    for o in over:
        problems.append(f"caption {o['file']} is {o['width']}px wide, over one line; shorten its caption")

    mode = board.get("mode", "walkthrough")
    lo, hi = RANGES[mode]
    if not lo <= comp["total"] <= hi:
        notes.append(f"{mode} runs {comp['total']:.0f}s; the target is {lo}-{hi}s")
    if len(timing["starts"]) != len(board["lines"]):
        problems.append(f"{len(timing['starts'])} recorded lines for {len(board['lines'])} in the board")

    report = {"video": mp4, "seconds": round(comp["total"], 1), "lufs": lufs_v, "true_peak": peak_v, "captions": comp["captions"], "clicks": len(timing["clicks"]), "keys": len(timing.get("keys", [])), "sheet": f"{out}/sheet.jpg", "line_frames": shots, "problems": problems, "notes": notes}
    json.dump(report, open(f"{out}/report.json", "w"), indent=1)
    print(json.dumps(report, indent=1))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

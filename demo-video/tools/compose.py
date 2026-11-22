USAGE = """Turns one recording (clip.mjs) and its voice (voice.py + align.py) into the finished video: a title card, the app in a
framed window on the soft background, one-line captions in the band below timed to the voice, a step label per walkthrough
step, an optional end card, the voice, click and key sounds. Also writes a poster with a play button.

Usage: python3 compose.py <board.json> <run-dir> <tts-dir>
Writes <run-dir>/<board name>.mp4 (1920x1200, H.264 + AAC, faststart) and <run-dir>/poster.jpg.
"""

import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def look_for(board):
    look = json.load(open(os.path.join(HERE, "look.json")))
    look.update(board.get("brand") or {})
    return look


def caption_spans(timeline, starts, rec, t0):
    chunks = []
    for i, line in enumerate(timeline):
        line_end = starts[i] + line["duration"] + 0.15
        cs = line["chunks"]
        for j, c in enumerate(cs):
            s = starts[i] + c["t"]
            e = starts[i] + cs[j + 1]["t"] if j + 1 < len(cs) else line_end
            e = max(e, s + 0.9)
            chunks.append({"id": f"{i:02d}-{j:02d}", "text": c["text"], "s": round(s + t0, 3), "e": round(min(e, rec) + t0, 3)})
    for a, b in zip(chunks, chunks[1:]):
        a["e"] = min(a["e"], b["s"])
        a["cut"] = b["s"] - a["e"] < 0.25
    return [c for c in chunks if c["e"] - c["s"] > 0.05]


def step_spans(board, starts, rec, t0):
    out, current = [], None
    for i, line in enumerate(board["lines"]):
        if line.get("step"):
            if current:
                current["e"] = round(starts[i] + t0, 3)
                out.append(current)
            current = {"id": f"{i:02d}", "text": line["step"], "s": round(starts[i] + t0, 3)}
    if current:
        current["e"] = round(rec + t0, 3)
        out.append(current)
    return out


def filter_graph(L, chunks, steps, starts, clicks, keys, rec, t0, end_s, run_dir, tts_dir, assets):
    fps = L["FPS"]
    total = t0 + rec + end_s
    loop = lambda d, path: ["-loop", "1", "-framerate", str(fps), "-t", f"{d:.3f}", "-i", path]
    inp = [*loop(total, f"{assets}/bg.png"), "-f", "concat", "-safe", "0", "-i", f"{run_dir}/frames.txt", *loop(rec, f"{assets}/mask.png"), *loop(t0, f"{assets}/title.png")]
    f = [
        f"[1:v]fps={fps},scale={L['WW']}:{L['WH']}:flags=lanczos,format=rgba,trim=duration={rec:.3f}[win0]",
        f"[2:v]format=gray,scale={L['WW']}:{L['WH']}[mask]",
        f"[win0][mask]alphamerge,setpts=PTS-STARTPTS+{t0:.3f}/TB[win]",
        f"[0:v][win]overlay={L['WX']}:{L['WY']}:eof_action=repeat[v0]",
        f"[3:v]format=rgba,fade=out:st={max(0, t0 - 0.4):.3f}:d=0.4:alpha=1[title]",
        "[v0][title]overlay=0:0:eof_action=pass[v1]",
    ]
    k, prev, n = 4, "v1", 1
    if end_s:
        inp += loop(end_s, f"{assets}/end.png")
        f.append(f"[{k}:v]format=rgba,fade=in:st=0:d=0.45:alpha=1,setpts=PTS-STARTPTS+{t0 + rec:.3f}/TB[endc]")
        f.append(f"[{prev}][endc]overlay=0:0:eof_action=pass[v{n + 1}]")
        prev, n, k = f"v{n + 1}", n + 1, k + 1
    for s in steps:
        inp += loop(s["e"] - s["s"], f"{assets}/step-{s['id']}.png")
        f.append(f"[{k}:v]format=rgba,fade=in:st=0:d=0.25:alpha=1,setpts=PTS-STARTPTS+{s['s']:.3f}/TB[s{k}]")
        f.append(f"[{prev}][s{k}]overlay=0:0:eof_action=pass[v{n + 1}]")
        prev, n, k = f"v{n + 1}", n + 1, k + 1
    for c in chunks:
        dur = c["e"] - c["s"]
        inp += loop(dur, f"{assets}/cap-{c['id']}.png")
        fade_out = "" if c.get("cut") else f",fade=out:st={max(0, dur - 0.16):.3f}:d=0.16:alpha=1"
        f.append(f"[{k}:v]format=rgba,fade=in:st=0:d=0.22:alpha=1{fade_out},setpts=PTS-STARTPTS+{c['s']:.3f}/TB[c{k}]")
        y = f"{L['CAP_Y']}+10*pow(max(0\\,1-(t-{c['s']:.3f})/0.26)\\,3)"
        f.append(f"[{prev}][c{k}]overlay=x=0:y='{y}':eval=frame:eof_action=pass[v{n + 1}]")
        prev, n, k = f"v{n + 1}", n + 1, k + 1
    f.append(f"[{prev}]format=yuv420p[vout]")

    alabels = []
    for i, s in enumerate(starts):
        inp += ["-i", f"{tts_dir}/line-{i:02d}.wav"]
        d = int(round((s + t0) * 1000))
        f.append(f"[{k}:a]adelay={d}|{d},aresample=48000,aformat=channel_layouts=stereo[a{k}]")
        alabels.append(f"[a{k}]")
        k += 1
    for sound, times, vol in (("click", clicks, 0.6), ("key", keys, 0.18)):
        for c in times:
            inp += ["-i", f"{assets}/{sound}.wav"]
            d = int(round((c + t0) * 1000))
            f.append(f"[{k}:a]adelay={d}|{d},volume={vol},aformat=channel_layouts=stereo[a{k}]")
            alabels.append(f"[a{k}]")
            k += 1
    f.append("".join(alabels) + f"amix=inputs={len(alabels)}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[aout]")
    return inp, f, total


def graph_flag(script):
    first = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout.split("\n")[0]
    try:
        major = int(first.split()[2].split(".")[0].lstrip("n"))
    except (IndexError, ValueError):
        major = 7
    return ["-/filter_complex", script] if major >= 7 else ["-filter_complex_script", script]


def tone(path, expr):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", expr, path], check=True)


def main(argv):
    if len(argv) < 3:
        print(USAGE, file=sys.stderr)
        return 64
    board_path, run_dir, tts_dir = os.path.abspath(argv[0]), os.path.abspath(argv[1]), os.path.abspath(argv[2])
    board = json.load(open(board_path))
    L = look_for(board)
    timing = json.load(open(f"{run_dir}/timing.json"))
    timeline = json.load(open(f"{tts_dir}/timeline.json"))
    starts, rec = timing["starts"], timing["recEnd"] - timing["recStart"]
    t0 = float(L["CARD_S"])
    end_s = float(L["END_S"]) if board.get("end") else 0.0
    assets = f"{run_dir}/assets"
    os.makedirs(assets, exist_ok=True)

    chunks = caption_spans(timeline, starts, rec, t0)
    steps = step_spans(board, starts, rec, t0)
    logo = (board.get("brand") or {}).get("logo")
    if logo and not logo.startswith("http") and not os.path.isabs(logo):
        logo = os.path.join(os.path.dirname(board_path), logo)
    spec = {"look": L, "chunks": chunks, "steps": steps, "title": board["title"], "subtitle": board.get("subtitle"), "end": board.get("end"), "logo": logo}
    json.dump(spec, open(f"{assets}/spec.json", "w"))
    subprocess.run(["node", os.path.join(HERE, "render-assets.mjs"), f"{assets}/spec.json", assets], check=True)
    tone(f"{assets}/click.wav", "aevalsrc=0.5*sin(2*PI*2400*t)*exp(-120*t)+0.35*sin(2*PI*900*t)*exp(-60*t):d=0.08:s=48000")
    tone(f"{assets}/key.wav", "aevalsrc=0.4*sin(2*PI*3200*t)*exp(-260*t)+0.2*sin(2*PI*1400*t)*exp(-180*t):d=0.04:s=48000")
    inp, f, total = filter_graph(L, chunks, steps, starts, timing["clicks"], timing.get("keys", []), rec, t0, end_s, run_dir, tts_dir, assets)
    script = f"{assets}/graph.txt"
    open(script, "w").write(";\n".join(f))
    out = f"{run_dir}/{board['name']}.mp4"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", *inp, *graph_flag(script),
         "-map", "[vout]", "-map", "[aout]", "-t", f"{total:.3f}", "-r", str(L["FPS"]), "-c:v", "libx264", "-preset", "slow", "-crf", "21",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out],
        check=True,
    )
    poster_at = t0 + (timing["settled"][0] if timing["settled"] else 1.0)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{poster_at:.3f}", "-i", out, "-i", f"{assets}/play.png",
         "-filter_complex", "[0:v][1:v]overlay=0:0", "-frames:v", "1", "-q:v", "3", f"{run_dir}/poster.jpg"],
        check=True,
    )
    json.dump({"t0": t0, "rec": rec, "end": end_s, "total": total, "captions": len(chunks), "steps": len(steps)}, open(f"{run_dir}/compose.json", "w"))
    print(out, f"{total:.1f}s", len(chunks), "captions", len(steps), "steps")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

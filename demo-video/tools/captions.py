import re

WEAK = {"a", "an", "the", "to", "of", "in", "on", "at", "for", "with", "and", "or", "your", "you", "is", "it", "each", "about"}


def groups_of(caption, max_words=6):
    def fits(g):
        return len(g) <= 7 and len(" ".join(g)) <= 42

    clauses, cur = [], []
    for w in caption.split():
        cur.append(w)
        if re.search(r"[.,;:?!]$", w):
            clauses.append(cur)
            cur = []
    if cur:
        clauses.append(cur)
    groups = []
    for c in clauses:
        while not fits(c):
            n = min(len(c) - 2, max(3, (len(c) + 1) // 2 if len(c) <= 10 else max_words))
            while n > 3 and (c[n - 1].lower() in WEAK or not fits(c[:n])):
                n -= 1
            groups.append(c[:n])
            c = c[n:]
        if groups and len(c) < 3 and fits(groups[-1] + c) and not re.search(r"[.?!]$", groups[-1][-1]):
            groups[-1] += c
        else:
            groups.append(c)
    return groups


def chunks_of(caption, words, duration, max_words=6):
    groups = groups_of(caption, max_words)
    total = max(1, sum(len(" ".join(g)) + 1 for g in groups))
    spoken_len = max(1, sum(len(w["word"].strip()) + 1 for w in words))
    starts, pos = [], 0
    for w in words:
        starts.append((pos, w["start"]))
        pos += len(w["word"].strip()) + 1
    out, acc = [], 0
    for g in groups:
        frac = acc / total
        if starts:
            idx = frac * spoken_len
            t = min(starts, key=lambda s: abs(s[0] - idx))[1]
        else:
            t = frac * duration
        out.append({"t": round(max(0.0, t), 3), "text": " ".join(g)})
        acc += len(" ".join(g)) + 1
    out[0]["t"] = 0.0
    for a, b in zip(out, out[1:]):
        if b["t"] <= a["t"]:
            b["t"] = round(a["t"] + 0.4, 3)
    return out

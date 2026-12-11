"""Lengthen the window AFTER each candlestick (and volume) example to find_examples.AFTER candles,
keeping the same examples, using the bundled practice data (data/market). Rewrites the outcome
sentence of each note to cover the longer window. Chart-pattern examples already show 25-30 candles after.

  python scripts/extend_examples.py
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import find_examples as F  # noqa: E402

ROOT = F.ROOT
OLD_STOP = re.compile(r"Stop loss \((low|high) at ([\d,\.]+)\) (held|was HIT) in the next \d+ (sessions|candles); close moved [-+][\d\.]+% over them\.")
OLD_CLOSE = re.compile(r"Close moved [-+][\d\.]+% over the next \d+ (sessions|candles)\.")
CACHE = {}


def series(sym, tf):
    key = (sym, tf)
    if key not in CACHE:
        CACHE[key] = F.load_market(sym, "1d" if tf == "1D" else "1h")
    return CACHE[key]


def locate(e):
    cs = series(e["symbol"], e["timeframe"])
    idx = {c["t"]: k for k, c in enumerate(cs)}
    k0 = idx[e["candles"][0][0]]
    for j, r in enumerate(e["candles"]):  # the bundle must hold the very same candles
        c = cs[k0 + j]
        assert c["t"] == r[0] and abs(c["c"] - r[4]) <= abs(r[4]) * 1e-4 + 0.01, (e["symbol"], r[0])
    return cs, k0


def extend_candles(e):
    cs, k0 = locate(e)
    pe = k0 + e["patternEnd"]
    after = cs[pe + 1:pe + 1 + F.AFTER]
    unit = "candles" if e["timeframe"] != "1D" else "sessions"
    note = e["note"]
    m = OLD_STOP.search(note)
    if m:
        d = "bullish" if m.group(1) == "low" else "bearish"
        stop = float(m.group(2).replace(",", ""))
        first, sent = F.outcome(cs[pe]["c"], after, d, stop, unit)
        was_hit = m.group(3) == "was HIT"
        assert was_hit == bool(first and first <= F.JUDGE), (e["symbol"], e["date"], m.group(0), first)
    else:
        m = OLD_CLOSE.search(note)
        assert m, note
        first, sent = F.outcome(cs[pe]["c"], after, "neutral", None, unit)
    e["note"] = note[:m.start()] + sent + note[m.end():]
    e["candles"] = [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))]
                    for c in cs[k0:pe + 1 + F.AFTER]]


def extend_volume(e):
    cs, k0 = locate(e)
    pe = k0 + e["patternEnd"]
    end = min(len(cs) - 1, pe + F.AFTER)
    n = end - pe
    nxt = F.pct(cs[pe]["c"], cs[end]["c"])
    e["note"] = re.sub(r"(Next 5 sessions: [-+][\d\.]+%)", lambda m: "%s; next %d: %+.1f%%" % (m.group(1), n, nxt), e["note"], count=1)
    e["candles"] = [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))]
                    for c in cs[k0:end + 1]]
    av = [None if k < 10 else round(sum(c["v"] for c in cs[k - 10:k]) / 10, 2) for k in range(k0, end + 1)]
    for p in e.get("panes", []):
        if p.get("kind") == "volume" and "avg" in p:
            p["avg"] = av


def load(path, marker):
    txt = open(path).read()
    i = txt.index(marker) + len(marker)
    j = i + len(txt[i:]) - len(txt[i:].lstrip())
    obj, end = json.JSONDecoder().raw_decode(txt, j)
    return txt, j, end, obj


def save(path, txt, j, end, obj):
    open(path, "w").write(txt[:j] + json.dumps(obj, separators=(",", ":")) + txt[end:])


def main():
    p = os.path.join(ROOT, "data", "examples.js")
    txt, j, end, d = load(p, "window.MP_EXAMPLES = ")
    n = 0
    for topic, exs in d.items():
        for e in exs:
            if len(e["candles"]) - 1 - e["patternEnd"] < F.AFTER and (OLD_STOP.search(e["note"]) or OLD_CLOSE.search(e["note"])):
                extend_candles(e)
                n += 1
    save(p, txt, j, end, d)
    print("candle examples extended:", n)
    p = os.path.join(ROOT, "data", "examples-more.js")
    txt, j, end, d = load(p, "Object.assign(window.MP_EXAMPLES || {},")
    for e in d.get("volume", []):
        if len(e["candles"]) - 1 - e["patternEnd"] < F.AFTER:
            extend_volume(e)
    save(p, txt, j, end, d)
    print("volume examples extended:", len(d.get("volume", [])))


if __name__ == "__main__":
    main()

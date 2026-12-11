"""Real NSE examples for the volume, Fibonacci, pivot point, VWAP and SuperTrend
lessons, plus the real-chart volume drill. Writes data/examples-more.js.

Same idea as find_examples.py: download real candles (yfinance), apply the rules
the lessons teach, keep a small window around each hit. Every example is
"verified": false until a person checks it on TradingView.

The indicator maths here must match js/indicators.js:
  ATR       Wilder smoothing (RMA), seeded with the simple mean of the first n TRs
  SuperTrend  (H+L)/2 +- m*ATR, TradingView's band and flip rules, (10, 3)
  VWAP      running sum((H+L+C)/3 * V) / running sum(V), reset every session
  Pivots    from the previous period's H, L, C; daily charts use the previous MONTH (as Kite does)
  Volume    high/low = today's volume vs the average of the previous 10 sessions (Varsity)

Usage
  pip install yfinance
  python scripts/find_more_examples.py                 # download daily (6y) and 15-minute (60 days) data
  python scripts/find_more_examples.py --cache /tmp/mpdata   # reuse/save downloads as JSON in that folder
"""
import argparse
import json
import os
import random
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import find_examples as F  # noqa: E402  (stock list, downloader, pick())

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "examples-more.js")
INTRADAY = ["RELIANCE", "HDFCBANK", "ICICIBANK", "INFY", "TCS", "SBIN", "AXISBANK", "LT", "BHARTIARTL", "ITC",
            "TATASTEEL", "MARUTI", "BAJFINANCE", "KOTAKBANK", "HINDALCO"]
FIB = [0.236, 0.382, 0.5, 0.618, 0.786]
GREEN, RED, BLUE, GRAY, ORANGE, PURPLE = "#16a34a", "#e11d48", "#2563eb", "#64748b", "#ea580c", "#7c3aed"


# ---------------------------------------------------------------- data
def load(cache, sym, yahoo, intraday=False):
    p = os.path.join(cache, sym + (".15m" if intraday else "") + ".json") if cache else None
    if p and os.path.exists(p):
        return json.load(open(p))
    if intraday:
        import yfinance as yf
        df = yf.Ticker(yahoo).history(period="60d", interval="15m", auto_adjust=False)
        cs = [{"t": ts.strftime("%Y-%m-%d %H:%M"), "o": float(r.Open), "h": float(r.High), "l": float(r.Low),
               "c": float(r.Close), "v": float(r.Volume or 0)} for ts, r in df.iterrows() if r.Open == r.Open]
    else:
        cs = F.load_yf(yahoo, 6)
    if p:
        json.dump(cs, open(p, "w"))
    return cs


def daily(cache):
    for y, (ex, sym) in F.INDICES.items():
        try:
            yield ex, sym, load(cache, sym, y)
        except Exception as e:
            print("skip", sym, e, file=sys.stderr)
    for s in F.STOCKS:
        try:
            cs = load(cache, s, s + ".NS")
            if cs:
                yield "NSE", s, cs
        except Exception as e:
            print("skip", s, e, file=sys.stderr)


# ---------------------------------------------------------------- maths (mirror js/indicators.js)
def atr(cs, n):
    out = [None] * len(cs)
    tr = []
    for i, c in enumerate(cs):
        if i == 0:
            tr.append(c["h"] - c["l"])
        else:
            pc = cs[i - 1]["c"]
            tr.append(max(c["h"] - c["l"], abs(c["h"] - pc), abs(c["l"] - pc)))
    if len(cs) < n:
        return out
    a = sum(tr[:n]) / n
    out[n - 1] = a
    for i in range(n, len(cs)):
        a = (a * (n - 1) + tr[i]) / n
        out[i] = a
    return out


def supertrend(cs, n=10, m=3.0):
    at = atr(cs, n)
    line, dirs = [None] * len(cs), [None] * len(cs)
    up = dn = None
    d = -1
    for i, c in enumerate(cs):
        if at[i] is None:
            continue
        mid = (c["h"] + c["l"]) / 2
        bu, bl = mid + m * at[i], mid - m * at[i]
        pc = cs[i - 1]["c"] if i else c["c"]
        nu = bu if (up is None or bu < up or pc > up) else up
        nl = bl if (dn is None or bl > dn or pc < dn) else dn
        if up is not None:
            d = (1 if c["c"] > nu else -1) if d == -1 else (-1 if c["c"] < nl else 1)
        up, dn = nu, nl
        dirs[i] = d
        line[i] = dn if d == 1 else up
    return line, dirs


def vwap(cs):
    out, pv, vv, cur = [], 0.0, 0.0, None
    for c in cs:
        k = c["t"][:10]
        if k != cur:
            cur, pv, vv = k, 0.0, 0.0
        pv += (c["h"] + c["l"] + c["c"]) / 3 * c["v"]
        vv += c["v"]
        out.append(pv / vv if vv else None)
    return out


def pivots(h, l, c):
    p = (h + l + c) / 3
    return {"P": p, "R1": 2 * p - l, "S1": 2 * p - h, "R2": p + (h - l), "S2": p - (h - l)}


def pct(a, b):
    return (b - a) / a * 100


def f2(x):
    return "{:,.2f}".format(x)


def rows(cs):
    return [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))] for c in cs]


def rnd(vals):
    return [None if v is None else round(v, 2) for v in vals]


def base(ex, sym, tf, date, kind, note, a, b, cs, start=None):
    return {"symbol": sym, "exchange": ex, "tv": F.tv(ex, sym), "timeframe": tf, "date": date, "startDate": start,
            "kind": kind, "verified": False, "note": note, "patternStart": a, "patternEnd": b, "candles": rows(cs)}


def clean(cs, a, b, is_index):
    """find_examples.clean, plus: no overnight gap over 20%. Yahoo's daily data is not adjusted for
    bonus issues and splits (e.g. TRENT on 2026-01-01), and those show up as fake 30% gaps."""
    if not F.clean(cs, a, b, is_index):
        return False
    return all(abs(cs[k]["o"] / cs[k - 1]["c"] - 1) <= 0.2 for k in range(max(1, a), b + 1))


def vol_avg(cs, i, n=10):
    if i < n:
        return None
    return sum(c["v"] for c in cs[i - n:i]) / n


# ---------------------------------------------------------------- volume
VOL_CASES = {  # (price up?, volume high?) -> Varsity's table
    (True, True): ("Bullish", "price up on high volume"),
    (True, False): ("Caution: weak hands buying", "price up on low volume"),
    (False, True): ("Bearish", "price down on high volume"),
    (False, False): ("Caution: weak hands selling", "price down on low volume"),
}


def scan_volume(series):
    hits, drill = [], []
    for ex, sym, cs in series:
        if sym in ("NIFTY", "BANKNIFTY"):
            continue  # Yahoo has no index volume
        for i in range(40, len(cs) - 21):
            av = vol_avg(cs, i)
            if not av:
                continue
            chg = pct(cs[i - 1]["c"], cs[i]["c"])
            ratio = cs[i]["v"] / av
            if abs(chg) < 1.2 or not (ratio >= 1.6 or ratio <= 0.7):
                continue
            a, b = i - 25, i + 20  # lesson chart shows 20 sessions after; the drill still uses 5
            if not clean(cs, a - 10, b, False):
                continue
            up, high = chg > 0, ratio >= 1.6
            label, words = VOL_CASES[(up, high)]
            nxt = pct(cs[i]["c"], cs[i + 5]["c"])
            nxt20 = pct(cs[i]["c"], cs[i + 20]["c"])
            avg_line = [vol_avg(cs, k) for k in range(a, b + 1)]
            # The drill shows the window ENDING on the day; the next 5 days are revealed after.
            drill.append({"symbol": sym, "tv": F.tv(ex, sym), "date": cs[i]["t"], "answer": label, "chg": round(chg, 2), "ratio": round(ratio, 2),
                          "next5": round(nxt, 2), "candles": [r[1:] for r in rows(cs[i - 25:i + 6])], "day": 25,
                          "avg": [None if v is None else int(v) for v in avg_line[:31]]})
            agree = (nxt > 0) == up
            if high:
                kind = "textbook" if agree and abs(nxt) >= 2 else "failed" if (not agree and abs(nxt) >= 2) else None
            else:
                kind = "imperfect" if abs(nxt) >= 1 else None
            if not kind:
                continue
            note = ("%s %s (%+.1f%%, volume %.1f× its 10-day average) → Varsity reads it as %s. "
                    "Next 5 sessions: %+.1f%%; next 20: %+.1f%%%s.") % (sym, words, chg, ratio, label.lower().replace("caution: ", "caution, "),
                                                     nxt, nxt20, "" if kind != "failed" else ", so the high-volume move did NOT follow through")
            e = base(ex, sym, "1D", cs[i]["t"], kind, note, 25, 25, cs[a:b + 1])
            e["panes"] = [{"kind": "volume", "title": "Volume (orange = 10-day avg)", "avg": rnd(avg_line)}]
            e["labels"] = [{"i": 25, "text": label.replace("Caution: ", ""), "pos": "above" if up else "below", "color": GREEN if label == "Bullish" else RED if label == "Bearish" else ORANGE}]
            e["score"] = abs(chg) * (ratio if high else 1 / ratio) + abs(nxt)
            e["case"] = label
            hits.append(e)
    return hits, drill


def pick_volume(hits, n=15):
    out = []
    want = {"Bullish": 4, "Bearish": 4, "Caution: weak hands buying": 3, "Caution: weak hands selling": 2}
    used = set()
    hits = sorted(hits, key=lambda e: -e["score"])
    for case, k in want.items():
        got = 0
        for e in hits:
            if e["case"] == case and e["kind"] != "failed" and got < k and e["symbol"] not in used:
                out.append(e); used.add(e["symbol"]); got += 1
    got = 0
    for e in hits:
        if e["kind"] == "failed" and got < 2 and e["symbol"] not in used:
            out.append(e); used.add(e["symbol"]); got += 1
    for e in out:
        e.pop("score", None); e.pop("case", None)
    return out


def pick_drill(drill, n=80, seed=7):
    random.seed(seed)
    by = defaultdict(list)
    for d in drill:
        by[d["answer"]].append(d)
    out = []
    for k, lst in by.items():
        random.shuffle(lst)
        seen = defaultdict(int)
        for d in lst:
            if seen[d["symbol"]] < 2 and len([x for x in out if x["answer"] == k]) < n // 4:
                out.append(d); seen[d["symbol"]] += 1
    random.shuffle(out)
    return out


# ---------------------------------------------------------------- Fibonacci
def swing_lows(cs, k=10):
    return [i for i in range(k, len(cs) - k) if cs[i]["l"] == min(c["l"] for c in cs[i - k:i + k + 1])]


def scan_fib(series):
    hits = []
    for ex, sym, cs in series:
        lows = swing_lows(cs)
        for L in lows:
            # highest high in the next 15..60 sessions, and it must be a swing high
            seg = range(L + 15, min(L + 60, len(cs) - 30))
            if not seg:
                continue
            H = max(seg, key=lambda j: cs[j]["h"])
            if H in (seg[0], seg[-1]) or cs[H]["h"] < max(c["h"] for c in cs[max(L, H - 10):H + 11]) - 1e-9:
                continue
            lo, hi = cs[L]["l"], cs[H]["h"]
            if pct(lo, hi) < 15:
                continue
            # follow the pullback until a close above the high (resumed) or below the low (failed)
            deep, D, end, resumed = hi, H, None, None
            for j in range(H + 1, min(H + 80, len(cs))):
                if cs[j]["l"] < deep:
                    deep, D = cs[j]["l"], j
                if cs[j]["c"] > hi:
                    end, resumed = j, True
                    break
                if cs[j]["c"] < lo:
                    end, resumed = j, False
                    break
            if end is None:
                continue
            r = (hi - deep) / (hi - lo)
            if r < 0.2:
                continue
            if resumed and 0.33 <= r <= 0.66:
                kind = "textbook"
            elif resumed and r <= 0.8:
                kind = "imperfect"
            elif not resumed or r > 0.8:
                kind = "failed"
            else:
                continue
            a, b = max(0, L - 8), min(len(cs) - 1, end + 5)
            if b - a > 110 or not clean(cs, a, b, sym in ("NIFTY", "BANKNIFTY")):
                continue
            lv = {x: hi - (hi - lo) * x for x in FIB}
            near = min(FIB, key=lambda x: abs(lv[x] - deep))
            if resumed:
                note = ("Rally %s → %s (+%.0f%%). The pullback bottomed at %s, a %.0f%% retracement (nearest level %.1f%%), "
                        "then price closed above the old high on %s.") % (f2(lo), f2(hi), pct(lo, hi), f2(deep), r * 100, near * 100, cs[end]["t"])
            else:
                note = ("Rally %s → %s (+%.0f%%). The pullback went through every Fibonacci level and closed below the "
                        "swing low on %s: the retracement levels did not hold.") % (f2(lo), f2(hi), pct(lo, hi), cs[end]["t"])
            e = base(ex, sym, "1D", cs[D]["t"], kind, note, D - a, D - a, cs[a:b + 1], start=cs[L]["t"])
            e["hlines"] = [{"price": round(hi, 2), "text": "0% (high)", "color": GRAY, "from": H - a, "dash": False},
                           {"price": round(lo, 2), "text": "100% (low)", "color": GRAY, "from": L - a, "dash": False}] + \
                          [{"price": round(lv[x], 2), "text": ("%.1f%%" % (x * 100)).replace(".0%", "%"),
                            "color": BLUE if x in (0.382, 0.618) else PURPLE if x == 0.5 else GRAY, "from": H - a} for x in FIB]
            e["zones"] = [{"lo": round(lv[0.618], 2), "hi": round(lv[0.382], 2), "color": BLUE, "from": H - a, "text": ""}]
            e["labels"] = [{"i": L - a, "text": "Swing low", "pos": "below", "color": GRAY},
                           {"i": H - a, "text": "Swing high", "pos": "above", "color": GRAY},
                           {"i": D - a, "text": "%.0f%%" % (r * 100), "pos": "below", "color": GREEN if kind == "textbook" else ORANGE if kind == "imperfect" else RED}]
            e["score"] = pct(lo, hi) - abs(r - 0.5) * 20
            hits.append(e)
    return hits


# ---------------------------------------------------------------- pivot points (monthly, for a daily chart)
def scan_pivots(series):
    hits = []
    for ex, sym, cs in series:
        months = defaultdict(list)
        for i, c in enumerate(cs):
            months[c["t"][:7]].append(i)
        keys = sorted(months)
        for mi in range(1, len(keys) - 1):
            prev, cur = months[keys[mi - 1]], months[keys[mi]]
            h = max(cs[i]["h"] for i in prev)
            l = min(cs[i]["l"] for i in prev)
            c = cs[prev[-1]]["c"]
            pv = pivots(h, l, c)
            event = None
            for i in cur[:-1]:
                k = cs[i]
                if k["l"] <= pv["S1"] * 1.003 and k["o"] > pv["S1"]:
                    event = ("S1", i, 1)
                    break
                if k["h"] >= pv["R1"] * 0.997 and k["o"] < pv["R1"]:
                    event = ("R1", i, -1)
                    break
            if not event or event[1] + 6 >= len(cs):
                continue
            lvl, i, side = event
            price = pv[lvl]
            nxt = cs[i + 1:i + 6]
            broke = any((side == 1 and x["c"] < price * 0.99) or (side == -1 and x["c"] > price * 1.01) for x in cs[i:i + 3])
            away = max(pct(price, x["c"]) * side for x in nxt)
            if broke:
                kind = "failed"
            elif away >= 3:
                kind = "textbook"
            elif away >= 1:
                kind = "imperfect"
            else:
                continue
            a, b = cur[0] - 3, min(cur[-1], i + 8)
            if not clean(cs, a, b, sym in ("NIFTY", "BANKNIFTY")):
                continue
            word = "support" if side == 1 else "resistance"
            if kind == "failed":
                note = "Monthly %s at %s (from %s's high %s, low %s, close %s) was tested on %s and broken: price closed more than 1%% beyond it within 3 sessions." % (
                    lvl, f2(price), keys[mi - 1], f2(h), f2(l), f2(c), cs[i]["t"])
            else:
                note = "Monthly %s at %s (from %s's high %s, low %s, close %s) acted as %s on %s; price moved %.1f%% away from it over the next 5 sessions." % (
                    lvl, f2(price), keys[mi - 1], f2(h), f2(l), f2(c), word, cs[i]["t"], away)
            e = base(ex, sym, "1D", cs[i]["t"], kind, note, i - a, i - a, cs[a:b + 1], start=cs[cur[0]]["t"])
            cols = {"P": BLUE, "R1": RED, "R2": RED, "S1": GREEN, "S2": GREEN}
            e["hlines"] = [{"price": round(v, 2), "text": n + " " + f2(v), "color": cols[n], "from": 3, "dash": n != "P"} for n, v in pv.items()]
            e["labels"] = [{"i": i - a, "text": "Tests " + lvl, "pos": "below" if side == 1 else "above", "color": cols[lvl]}]
            e["score"] = away if kind != "failed" else 5
            hits.append(e)
    return hits


# ---------------------------------------------------------------- VWAP (15-minute, one session)
def scan_vwap(cache):
    hits = []
    for s in INTRADAY:
        try:
            cs = load(cache, s, s + ".NS", intraday=True)
        except Exception as e:
            print("skip", s, e, file=sys.stderr)
            continue
        vw = vwap(cs)
        days = defaultdict(list)
        for i, c in enumerate(cs):
            days[c["t"][:10]].append(i)
        for d, idx in days.items():
            if len(idx) < 24 or sum(cs[i]["v"] <= 0 for i in idx) > 1:
                continue
            later = idx[4:]  # after the first hour
            above = sum(cs[i]["c"] > vw[i] for i in later) / len(later)
            crosses = sum((cs[i]["c"] > vw[i]) != (cs[i - 1]["c"] > vw[i - 1]) for i in later)
            o, c = cs[idx[0]]["o"], cs[idx[-1]]["c"]
            move = pct(o, c)
            if above >= 0.9 and move >= 1:
                kind, why = "textbook", "Trend day up: after the first hour price closed above VWAP on %d%% of bars and the day closed %+.1f%%." % (above * 100, move)
            elif above <= 0.1 and move <= -1:
                kind, why = "textbook", "Trend day down: after the first hour price closed below VWAP on %d%% of bars and the day closed %+.1f%%." % ((1 - above) * 100, move)
            elif crosses >= 6 and abs(move) < 0.6:
                kind, why = "failed", "Choppy day: price crossed VWAP %d times and the day closed %+.1f%%. Above/below VWAP gave no lasting signal." % (crosses, move)
            elif crosses <= 3 and abs(move) >= 1 and 0.3 <= above <= 0.7:
                kind, why = "imperfect", "Turning day: price switched sides of VWAP %d time(s) and then trended; the day closed %+.1f%%." % (crosses, move)
            else:
                continue
            a, b = idx[0], idx[-1]
            e = base("NSE", s, "15m", d, kind, why, 0, len(idx) - 1, cs[a:b + 1])
            e["highlight"] = []
            e["overlays"] = [{"values": rnd(vw[a:b + 1]), "color": ORANGE, "text": "VWAP"}]
            e["panes"] = [{"kind": "volume", "title": "Volume"}]
            e["score"] = abs(move) + (crosses if kind == "failed" else 0)
            hits.append(e)
    return hits


def pick_spread(hits, want):
    """Best examples per kind, one per symbol per kind (intraday data covers only ~60 days,
    so find_examples.pick's one-per-month rule would leave too few)."""
    out = []
    order = {"textbook": 0, "imperfect": 1, "failed": 2}
    for kind, n in want.items():
        seen = set()
        for e in sorted(hits, key=lambda e: -e["score"]):
            if e["kind"] == kind and e["symbol"] not in seen and len(seen) < n:
                seen.add(e["symbol"]); out.append(e)
    out.sort(key=lambda e: order[e["kind"]])
    for e in out:
        e.pop("score", None)
    return out


# ---------------------------------------------------------------- SuperTrend (10, 3) daily
def scan_supertrend(series):
    hits = []
    for ex, sym, cs in series:
        line, dirs = supertrend(cs, 10, 3)
        flips = [i for i in range(12, len(cs)) if dirs[i] is not None and dirs[i - 1] is not None and dirs[i] != dirs[i - 1]]
        for k, i in enumerate(flips):
            j = flips[k + 1] if k + 1 < len(flips) else None  # the flip that ended this trend
            if j is None:
                continue
            d = dirs[i]
            entry, exit_ = cs[i]["c"], cs[j]["c"]
            res = pct(entry, exit_) * d
            best = max(pct(entry, x["c"]) * d for x in cs[i:j + 1])
            bars = j - i
            if bars <= 6 and res < 0:
                kind = "failed"
            elif res >= 6 and bars >= 12:
                kind = "textbook"
            elif res > 0:
                kind = "imperfect"
            else:
                continue
            a, b = i - 20, min(len(cs) - 1, j + 4)
            if b - a > 100 or a < 15 or not clean(cs, a, b, sym in ("NIFTY", "BANKNIFTY")):
                continue
            side = "Buy" if d == 1 else "Sell"
            note = "%s signal on %s: close %s %s the SuperTrend line. The opposite signal came %d sessions later at %s: %+.1f%% for a %s (best %+.1f%% along the way)." % (
                side, cs[i]["t"], f2(entry), "above" if d == 1 else "below", bars, f2(exit_), res, "long" if d == 1 else "short", best)
            if kind == "failed":
                note += " A whipsaw: the trend reversed almost at once."
            e = base(ex, sym, "1D", cs[i]["t"], kind, note, i - a, i - a, cs[a:b + 1])
            ln, dr = line[a:b + 1], dirs[a:b + 1]
            e["overlays"] = [{"values": rnd([v if x == 1 else None for v, x in zip(ln, dr)]), "color": GREEN, "text": "SuperTrend (up)"},
                             {"values": rnd([v if x == -1 else None for v, x in zip(ln, dr)]), "color": RED, "text": "SuperTrend (down)"}]
            e["labels"] = [{"i": i - a, "text": side, "pos": "below" if d == 1 else "above", "color": GREEN if d == 1 else RED},
                           {"i": j - a, "text": "Exit", "pos": "above" if d == 1 else "below", "color": GRAY}]
            e["score"] = abs(res)
            hits.append(e)
    return hits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", help="folder to keep downloaded candles as JSON (re-used on the next run)")
    ap.add_argument("--per-topic", type=int, default=12)
    args = ap.parse_args()
    if args.cache:
        os.makedirs(args.cache, exist_ok=True)
    series = list(daily(args.cache))
    vol_hits, drill = scan_volume(series)
    out = {
        "volume": pick_volume(vol_hits),
        "fibonacci": F.pick(scan_fib(series), args.per_topic),
        "pivot-points": F.pick(scan_pivots(series), args.per_topic),
        "vwap": pick_spread(scan_vwap(args.cache), {"textbook": 6, "imperfect": 3, "failed": 3}),
        "supertrend": F.pick(scan_supertrend(series), args.per_topic),
    }
    for k, v in out.items():
        print(k, len(v), dict((kind, sum(e["kind"] == kind for e in v)) for kind in ("textbook", "imperfect", "failed")), file=sys.stderr)
    dr = pick_drill(drill)
    print("volume drill", len(dr), file=sys.stderr)
    with open(OUT, "w") as f:
        f.write("/* REAL chart examples for the volume, Fibonacci, pivot, VWAP and SuperTrend lessons,\n"
                "   generated by scripts/find_more_examples.py. All unchecked until a person verifies them.\n"
                "   Extra keys on top of data/examples.js: overlays, panes (volume avg), highlight. */\n")
        f.write("window.MP_EXAMPLES = Object.assign(window.MP_EXAMPLES || {}, " + json.dumps(out, separators=(",", ":")) + ");\n")
        f.write("/* Volume drill: real days where the rule gives a clear answer. candles are [o,h,l,c,v]; day = index of the\n"
                "   day in question (the candles after it are the reveal); avg = 10-day average volume before each candle. */\n")
        f.write("window.MP_VOLUME_DRILL = " + json.dumps(dr, separators=(",", ":")) + ";\n")
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB", file=sys.stderr)


if __name__ == "__main__":
    main()

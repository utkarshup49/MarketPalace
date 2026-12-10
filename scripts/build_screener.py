"""Stock screener and market stats for every NSE main-board stock.

Runs every weekday evening after the NSE close (.github/workflows/screener-data.yml)
and can be run by hand. One download of ~3 years of daily candles per stock (Yahoo,
in batches), then:

  1. Picks: each liquid stock is scored on the DAILY chart and on the WEEKLY chart
     (weeks built from the daily candles) against the site's trade checklist, for
     four setups:
        buy  "Bounce at support"      price tests a support level, RSI was below 40
        buy  "Breakout"               price closes above a resistance level, RSI above 60
        sell "Rejected at resistance" price tests a resistance level, RSI was above 60
        sell "Breakdown"              price closes below a support level, RSI below 40
     A stock is only listed when it is in the zone (point 3 below). The 9 points:
        1 pattern     a candlestick pattern from the lessons in the last 3 candles agrees
                      (daily: a chart pattern from the lessons in the last 5 sessions also counts)
        2 trend       the trend before fits the setup
        3 zone        at support / resistance, or just broke through it (required)
        4 volume      last candle's volume at least the 10-candle average (1.5x for breakouts)
        5 rsi         RSI(14) below 40 / above 60 (the setup decides which)
        6 macd        MACD(12,26,9) agrees
        7 ema         9 EMA agrees (price above it for a bounce; 9 above 21 for a breakout)
        8 rr          reward to risk at least 1.5 (stop below the level, target = next level)
        9 big         long-term trend agrees (above/below the 200-day or 40-week average)
     Every number comes from candles up to the last close: nothing looks ahead.

  2. Market stats: one row per stock (price, 1D/1W/1M change, volume, turnover,
     volume vs average, RSI, 52-week high/low, above 200-day average). The page
     builds top gainers/losers, most active, 52-week highs/lows and counts from them.

  3. Track record: every pick is kept for 60 sessions and graded on the candles
     that came after it (target first, stop first, or still open; result in R).

Writes:
    data/screener/picks.js     MP.screenerPicks = {asOf, built, ..., d: {buy, sell}, w: {buy, sell}, track: [...]}
    data/screener/stats.js     MP.screenerStats = {asOf, cols, rows, indices}
    data/screener/history.json every pick ever made (last 120 days), input for the track record

Usage:
    pip install yfinance
    python scripts/build_screener.py
    python scripts/build_screener.py --cache /tmp/scr --limit 300    # quicker test run
"""
import argparse
import json
import math
import os
import pickle
import re
import sys
import time
from datetime import datetime, timezone, date, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patterns as P  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "screener")
SYMS = os.path.join(ROOT, "data", "symbols", "nse.js")
BATCH = 150
TOP = 10                 # picks kept per setup per timeframe
MIN_SCORE = 5            # of 9 points
MIN_PRICE = 20.0         # rupees
MIN_TURNOVER = 5e7       # 20-day average traded value: Rs 5 crore a day
TRACK_SESSIONS = 60      # grade picks for this many sessions
INDICES = [("^NSEI", "Nifty 50"), ("^NSEBANK", "Nifty Bank"), ("^CNXIT", "Nifty IT"),
           ("NIFTY_MIDCAP_100.NS", "Nifty Midcap 100"), ("^CNXSC", "Nifty Smallcap 100"), ("^INDIAVIX", "India VIX")]
NEUTRAL = ("doji", "spinning-top")


# ---------------------------------------------------------------- data
def load_symbols():
    txt = open(SYMS).read()
    rows = json.loads(txt[txt.index("= [") + 2:txt.rindex("]") + 1])
    return [(r[0], r[1], r[2]) for r in rows]


def download_all(tickers, cache):
    """{yahoo ticker: [(date str, o, h, l, c, v), ...]} for ~3 years of daily candles."""
    path = os.path.join(cache, "daily.pkl") if cache else None
    if path and os.path.exists(path):
        got = pickle.load(open(path, "rb"))
        if all(t in got for t in tickers):
            return got
    import yfinance as yf
    out = {}
    for b in range(0, len(tickers), BATCH):
        part = tickers[b:b + BATCH]
        for attempt in range(3):
            try:
                df = yf.download(part, period="3y", interval="1d", auto_adjust=False, group_by="ticker",
                                 threads=True, progress=False)
                break
            except Exception as ex:  # rate limit: wait and retry
                print("retry batch", b, ex, file=sys.stderr)
                time.sleep(10 * (attempt + 1))
        else:
            continue
        for t in part:
            try:
                d = df[t] if len(part) > 1 else df
            except KeyError:
                continue
            rows = []
            for ts, r in d.iterrows():
                o, h, l, c, v = r["Open"], r["High"], r["Low"], r["Close"], r["Volume"]
                if any(x != x for x in (o, h, l, c)) or c <= 0:
                    continue
                h2, l2 = max(h, o, c), min(l, o, c)
                rows.append((ts.strftime("%Y-%m-%d"), float(o), float(h2), float(l2), float(c), float(v if v == v else 0)))
            if rows:
                out[t] = rows
        print("downloaded %d/%d" % (min(b + BATCH, len(tickers)), len(tickers)), file=sys.stderr)
        time.sleep(1)
    if path:
        os.makedirs(cache, exist_ok=True)
        pickle.dump(out, open(path, "wb"))
    return out


def candles(rows):
    return [{"t": r[0], "o": r[1], "h": r[2], "l": r[3], "c": r[4], "v": r[5]} for r in rows]


def weekly(cs):
    """Weekly candles (Monday to Friday) from daily ones; t = the week's first session."""
    out, key = [], None
    for c in cs:
        d = date.fromisoformat(c["t"])
        k = (d - timedelta(days=d.weekday())).isoformat()
        if k != key:
            out.append(dict(c))
            key = k
        else:
            w = out[-1]
            w["h"], w["l"], w["c"], w["v"] = max(w["h"], c["h"]), min(w["l"], c["l"]), c["c"], w["v"] + c["v"]
    return out


# ---------------------------------------------------------------- indicators (same formulas as js/indicators.js)
def sma(xs, n):
    out, s = [None] * len(xs), 0.0
    for i, x in enumerate(xs):
        s += x
        if i >= n:
            s -= xs[i - n]
        if i >= n - 1:
            out[i] = s / n
    return out


def ema(xs, n):
    out, k, e = [None] * len(xs), 2 / (n + 1), None
    for i, x in enumerate(xs):
        if i == n - 1:
            e = sum(xs[:n]) / n
        elif i >= n:
            e = x * k + e * (1 - k)
        out[i] = e
    return out


def rsi(xs, n=14):
    out = [None] * len(xs)
    if len(xs) <= n:
        return out
    g = l = 0.0
    for j in range(1, n + 1):
        d = xs[j] - xs[j - 1]
        g += max(d, 0)
        l += max(-d, 0)
    g, l = g / n, l / n
    out[n] = 100.0 if l == 0 else 100 - 100 / (1 + g / l)
    for j in range(n + 1, len(xs)):
        d = xs[j] - xs[j - 1]
        g = (g * (n - 1) + max(d, 0)) / n
        l = (l * (n - 1) + max(-d, 0)) / n
        out[j] = 100.0 if l == 0 else 100 - 100 / (1 + g / l)
    return out


def macd(xs):
    f, s = ema(xs, 12), ema(xs, 26)
    m = [a - b if a is not None and b is not None else None for a, b in zip(f, s)]
    first = next((i for i, x in enumerate(m) if x is not None), len(m))
    sig = [None] * len(m)
    sv = ema(m[first:], 9) if len(m) - first >= 9 else []
    for i, x in enumerate(sv):
        sig[first + i] = x
    return m, sig


def atr(cs, i, n=14):
    trs = [max(cs[j]["h"] - cs[j]["l"], abs(cs[j]["h"] - cs[j - 1]["c"]), abs(cs[j]["l"] - cs[j - 1]["c"]))
           for j in range(max(1, i - n + 1), i + 1)]
    return sum(trs) / len(trs) if trs else cs[i]["h"] - cs[i]["l"]


def pivots(cs, a, upto, k):
    """Swing highs/lows confirmed by k candles each side, up to index `upto` (none after it)."""
    out = []
    for i in range(max(a, k), upto - k + 1):
        win = cs[i - k:i + k + 1]
        if cs[i]["h"] >= max(c["h"] for c in win):
            out.append(("H", i, cs[i]["h"]))
        if cs[i]["l"] <= min(c["l"] for c in win):
            out.append(("L", i, cs[i]["l"]))
    return out


# ---------------------------------------------------------------- the checklist
def candle_pattern(cs, i, side):
    """Newest pattern from the lessons that ends in the last 3 candles and points the same way."""
    want = "bullish" if side > 0 else "bearish"
    best = None
    for topic, det in P.DETECTORS.items():
        if topic in NEUTRAL:
            continue
        variants = [{}]
        if topic in ("morning-star", "evening-star"):
            variants = [{}, {"strict": False}, {"need_gaps": False}, {"strict": False, "need_gaps": False}]
        for j in range(i - 2, i + 1):
            for opts in variants:
                hit = det(cs[:j + 1], j, **opts)
                if hit and hit["dir"] == want and hit.get("breakout", hit["end"]) <= i:
                    if best is None or j > best[1]:
                        best = (topic, j, hit)
                    break
    return best


def score(cs, side, kind, tf, ind):
    """Run the checklist on the last candle for one setup. None if the stock is not in the zone."""
    i = len(cs) - 1
    cl, c = ind["cl"], cs[i]["c"]
    A = atr(cs, i)
    k = 5 if tf == "d" else 3
    lookback = 250 if tf == "d" else 156
    piv = pivots(cs, max(0, i - lookback), i - 1, k)
    highs = [p for p in piv if p[0] == "H"]
    lows = [p for p in piv if p[0] == "L"]
    pts, why = {}, {}
    level = stop = target = None
    long = side > 0

    if kind == "bounce":
        # Zone: one of the last 3 candles tested a level (within half an ATR) and the close held on the right side.
        lv = lows if long else highs
        probe = min(x["l"] for x in cs[i - 2:i + 1]) if long else max(x["h"] for x in cs[i - 2:i + 1])
        cand = [p for p in lv if p[1] < i - 2 and abs(probe - p[2]) <= 0.5 * A and (c > p[2] if long else c < p[2])]
        if not cand:
            return None
        lvl = max(cand, key=lambda p: (sum(1 for q in lv if abs(q[2] - p[2]) <= 0.5 * A), p[1]))
        level = lvl[2]
        touches = sum(1 for q in lv if abs(q[2] - level) <= 0.5 * A)
        stop = (min(probe, level) - 0.1 * A) if long else (max(probe, level) + 0.1 * A)
        pts["zone"] = True
        why["zone"] = "%s %s tested %s %.2f (%s from %s, %d swing %s near it)" % (
            "Low" if long else "High", "of the last 3 candles", "support" if long else "resistance", level,
            "a swing low" if long else "a swing high", cs[lvl[1]]["t"], touches, ("low" if long else "high") + ("" if touches == 1 else "s"))
        r3 = [x for x in ind["rsi"][i - 2:i + 1] if x is not None]
        rv = min(r3) if long else max(r3)
        pts["rsi"] = rv < 40 if long else rv > 60
        why["rsi"] = "RSI %s of the last 3 candles: %.0f (%s)" % ("low" if long else "high", rv, "below 40" if long else "above 60")
        tr = P.prior_trend(cs, i - 2)
        pts["trend"] = tr == ("down" if long else "up")
        chg = (cs[i - 3]["c"] / cs[i - 10]["c"] - 1) * 100  # the same candles prior_trend(cs, i - 2) compares
        why["trend"] = "Before the test: %+.1f%% over 8 candles (%s wants a %s of 5%%+)" % (chg, "a bounce" if long else "a rejection", "fall" if long else "rise")
        m, s = ind["macd"][i], ind["sig"][i]
        h0, h1, h2 = (ind["macd"][j] - ind["sig"][j] for j in (i - 2, i - 1, i))
        pts["macd"] = (m > s or (h2 > h1 > h0)) if long else (m < s or (h2 < h1 < h0))
        why["macd"] = "MACD %s signal line%s" % ("above" if m > s else "below",
                                               ", histogram rising" if h2 > h1 > h0 else ", histogram falling" if h2 < h1 < h0 else "")
        e9 = ind["e9"][i]
        pts["ema"] = c > e9 if long else c < e9
        why["ema"] = "Close %s the 9 EMA (%.2f): %s" % ("above" if c > e9 else "below", e9, "the first sign of a turn" if pts["ema"] else "not turned yet")
        vneed = 1.0
    else:  # breakout / breakdown
        lv = highs if long else lows
        cross = None
        for j in range(i - 2, i + 1):
            for p in lv:
                if p[1] >= j - 5:
                    continue
                if (cs[j]["c"] > p[2] >= cs[j - 1]["c"]) if long else (cs[j]["c"] < p[2] <= cs[j - 1]["c"]):
                    if cross is None or (p[2] > cross[1][2] if long else p[2] < cross[1][2]):
                        cross = (j, p)
        if not cross or not ((c > cross[1][2]) if long else (c < cross[1][2])):
            return None
        j, p = cross
        level = p[2]
        stop = (min(level, cs[j]["l"]) - 0.2 * A) if long else (max(level, cs[j]["h"]) + 0.2 * A)
        # do not let a huge breakout candle make the stop silly: cap at 2.5 ATR from the close
        stop = max(stop, c - 2.5 * A) if long else min(stop, c + 2.5 * A)
        pts["zone"] = True
        hi52 = max(x["h"] for x in cs[max(0, i - (250 if tf == "d" else 52)):i - 2])
        why["zone"] = "Closed %s %s %.2f (%s from %s) on %s%s" % (
            "above" if long else "below", "resistance" if long else "support", level, "swing high" if long else "swing low",
            cs[p[1]]["t"], cs[j]["t"], " · a new 52-week high" if long and c > hi52 else "")
        rv = ind["rsi"][i]
        pts["rsi"] = rv > 60 if long else rv < 40
        why["rsi"] = "RSI %.0f (%s)" % (rv, "momentum zone above 60" if long else "weak zone below 40")
        s20, s50 = ind["s20"][i], ind["s50"][i]
        pts["trend"] = bool(s20 and s50 and (s20 >= s50 if long else s20 <= s50))
        why["trend"] = "20 average %s the 50 average" % ("above" if s20 and s50 and s20 >= s50 else "below")
        m, s = ind["macd"][i], ind["sig"][i]
        pts["macd"] = (m > s and m > 0) if long else (m < s and m < 0)
        why["macd"] = "MACD %.2f %s signal %.2f, %s zero" % (m, "above" if m > s else "below", s, "above" if m > 0 else "below")
        e9, e21 = ind["e9"][i], ind["e21"][i]
        pts["ema"] = e9 > e21 if long else e9 < e21
        why["ema"] = "9 EMA %s 21 EMA" % ("above" if e9 > e21 else "below")
        vneed = 1.5

    # Volume on the last candle (or the breakout candle) vs the 10 before it
    vj = i if kind == "bounce" else cross[0]
    va = sum(x["v"] for x in cs[vj - 10:vj]) / 10
    vx = cs[vj]["v"] / va if va > 0 else 0
    pts["volume"] = vx >= vneed
    why["volume"] = "Volume %.1fx the 10-candle average (wants %sx)" % (vx, "1" if vneed == 1 else "1.5")

    # Pattern
    pat = candle_pattern(cs, i, side)
    pts["pattern"] = bool(pat)
    pinfo = None
    if pat:
        pinfo = {"p": pat[0], "e": cs[pat[1]]["t"]}
        why["pattern"] = "%s on %s" % (pat[0], cs[pat[1]]["t"])
        if kind == "bounce" and "stop" in pat[2]:
            ps = pat[2]["stop"]
            stop = min(stop, ps - 0.05 * A) if long else max(stop, ps + 0.05 * A)
    else:
        why["pattern"] = "No candle pattern from the lessons in the last 3 candles"

    # Reward to risk: target = the next swing level in the trade's direction
    risk = abs(c - stop)
    tgts = sorted([q[2] for q in (highs if long else lows) if (q[2] > c + 0.25 * A if long else q[2] < c - 0.25 * A)],
                  reverse=not long)
    if tgts:
        target = tgts[0]
        rr = abs(target - c) / risk if risk > 0 else 0
        pts["rr"] = rr >= 1.5
        why["rr"] = "Stop %.2f, target %.2f (next %s): %.1f to 1" % (stop, target, "swing high" if long else "swing low", rr)
    else:
        target = c + (2 if long else -2) * risk
        rr = 2.0
        pts["rr"] = True
        why["rr"] = "Nothing %s in the last %s, so the target is 2R: %.2f (stop %.2f)" % (
            "overhead" if long else "below", "year" if tf == "d" else "3 years", target, stop)

    lt = ind["s200"][i]
    if lt is None:
        pts["big"] = False
        why["big"] = "Not enough history for the long-term average"
    else:
        pts["big"] = c > lt if long else c < lt
        why["big"] = "Close %s the %s average (%.2f)" % ("above" if c > lt else "below", "200-day" if tf == "d" else "40-week", lt)

    out = {"k": kind, "side": side, "pts": pts, "why": why, "entry": round(c, 2), "stop": round(stop, 2), "target": round(target, 2),
           "rr": round(rr, 2), "level": round(level, 2), "rsi": round(ind["rsi"][i], 1), "atr": round(A, 2), "pat": pinfo,
           "risk": round(risk / c * 100, 2)}
    out["score"] = sum(1 for v in pts.values() if v)
    return out


def indicators(cs, tf):
    cl = [c["c"] for c in cs]
    m, s = macd(cl)
    return {"cl": cl, "rsi": rsi(cl), "macd": m, "sig": s, "e9": ema(cl, 9), "e21": ema(cl, 21),
            "s20": sma(cl, 20), "s50": sma(cl, 50), "s200": sma(cl, 200 if tf == "d" else 40)}


SETUPS = [(1, "bounce"), (1, "breakout"), (-1, "bounce"), (-1, "breakout")]
LISTS = ["buyBounce", "buyBreak", "sellBounce", "sellBreak"]
POINT_ORDER = ["zone", "pattern", "trend", "volume", "rsi", "macd", "ema", "rr", "big"]


def scan_stock(cs, tf):
    if len(cs) < (220 if tf == "d" else 60):
        return []
    ind = indicators(cs, tf)
    if ind["sig"][-1] is None or ind["rsi"][-1] is None:
        return []
    out = []
    for side, kind in SETUPS:
        try:
            r = score(cs, side, kind, tf, ind)
        except (ZeroDivisionError, TypeError, IndexError):
            r = None
        if r:
            out.append(r)
    return out


def chart_pattern(sym, cs, side):
    """A chart pattern from the lessons (double bottom, flag, ...) that ended in the last 5 sessions, same direction."""
    try:
        import build_forward as BF
        sigs = BF.chart_signals(sym, cs, False)
    except Exception as ex:  # a finder hiccup must not stop the scan
        print("chart patterns", sym, ex, file=sys.stderr)
        return None
    sigs = [s for s in sigs if s["d"] == side]
    return max(sigs, key=lambda s: s["e"]) if sigs else None


# ---------------------------------------------------------------- stats rows
STAT_COLS = ["sym", "name", "tier", "c", "d1", "w1", "m1", "y1", "vol", "val", "volx", "rsi", "hi52", "lo52", "pHi", "a200", "last"]


def stat_row(sym, name, tier, cs):
    i = len(cs) - 1
    cl = [c["c"] for c in cs]
    ch = lambda n: round((cl[i] / cl[i - n] - 1) * 100, 2) if i >= n and cl[i - n] > 0 else None  # noqa: E731
    yr = cs[max(0, i - 250):i]
    hi = max(c["h"] for c in yr) if yr else None
    lo = min(c["l"] for c in yr) if yr else None
    v20 = [c["v"] for c in cs[max(0, i - 20):i]]
    va = sum(v20) / len(v20) if v20 else 0
    r = rsi(cl[-120:]) if len(cl) > 20 else [None]
    s200 = sum(cl[i - 199:i + 1]) / 200 if i >= 199 else None
    return [sym, name, tier, round(cl[i], 2), ch(1), ch(5), ch(21), ch(250),
            int(cs[i]["v"]), round(cs[i]["v"] * cl[i] / 1e7, 2),             # turnover in Rs crore
            round(cs[i]["v"] / va, 2) if va > 0 else None,
            round(r[-1], 1) if r[-1] is not None else None,
            1 if hi is not None and len(yr) >= 200 and cs[i]["h"] > hi else 0,
            1 if lo is not None and len(yr) >= 200 and cs[i]["l"] < lo else 0,
            round((cl[i] / hi - 1) * 100, 1) if hi else None,
            None if s200 is None else int(cl[i] > s200), cs[i]["t"]]


# ---------------------------------------------------------------- track record
def grade(pick, cs):
    """Follow a pick on the daily candles after its day: target or stop first (stop wins a tie), else open."""
    k = next((j for j, c in enumerate(cs) if c["t"] == pick["asOf"]), None)
    if k is None:
        return None
    long, e, s, t = pick["side"] > 0, pick["entry"], pick["stop"], pick["target"]
    risk = abs(e - s)
    res = {"state": "open", "n": 0}
    for j in range(k + 1, min(len(cs), k + 1 + TRACK_SESSIONS)):
        x = cs[j]
        res["n"] = j - k
        hs = x["l"] <= s if long else x["h"] >= s
        ht = x["h"] >= t if long else x["l"] <= t
        if hs:
            px = x["o"] if (x["o"] < s if long else x["o"] > s) else s
            res.update(state="stop", exit=round(px, 2), on=x["t"], r=round(((px - e) if long else (e - px)) / risk, 2))
            return res
        if ht:
            res.update(state="target", exit=round(t, 2), on=x["t"], r=round(abs(t - e) / risk, 2))
            return res
    last = cs[min(len(cs) - 1, k + TRACK_SESSIONS)]
    res.update(state="open" if res["n"] < TRACK_SESSIONS else "time", exit=round(last["c"], 2), on=last["t"],
               r=round(((last["c"] - e) if long else (e - last["c"])) / risk, 2) if risk else 0)
    return res


# ---------------------------------------------------------------- main
def make_picks(series, as_of):
    """Score every liquid stock that has a candle on as_of (candles after it are ignored)."""
    last_day = date.fromisoformat(as_of)
    found = {"d": [], "w": []}
    for sym, (name, tier, cs) in series.items():
        k = len(cs)
        while k and cs[k - 1]["t"] > as_of:
            k -= 1
        cs = cs[:k]
        if not cs or cs[-1]["t"] != as_of or cs[-1]["c"] < MIN_PRICE or len(cs) < 260:
            continue
        turn = sum(c["c"] * c["v"] for c in cs[-20:]) / 20
        if turn < MIN_TURNOVER:
            continue
        for tf, ser in (("d", cs), ("w", weekly(cs))):
            for r in scan_stock(ser, tf):
                r.update(sym=sym, name=name.replace(" Ltd", "").replace(" Limited", ""), tier=tier, turn=round(turn / 1e7, 1),
                         sp=[round(x["c"], 2) for x in ser[-60:]])
                r["_cs"] = cs if tf == "d" else None
                found[tf].append(r)

    # Chart patterns only for the daily shortlist (the finders are slow and tuned for daily candles).
    for r in found["d"]:
        if r["score"] >= MIN_SCORE - 1 and r["pts"]["rsi"] and not r["pts"]["pattern"]:
            cp = chart_pattern(r["sym"], r["_cs"], r["side"])
            if cp:
                r["pts"]["pattern"] = True
                r["score"] += 1
                r["pat"] = {"p": cp["p"], "e": cp["e"], "chart": 1}
                r["why"]["pattern"] = "%s, breakout on %s" % (cp["p"], cp["e"])

    # Lists: one per setup, so a bounce (RSI under 40 at support) is not crowded out by breakouts,
    # which tick the trend, MACD and EMA points more easily.
    picks = {}
    for tf in ("d", "w"):
        picks[tf] = {}
        for (side, kind), key in zip(SETUPS, LISTS):
            lst = [r for r in found[tf] if r["side"] == side and r["k"] == kind and r["score"] >= MIN_SCORE
                   and r["pts"]["rsi"]]  # the RSI zone names the list (under 40 / over 60), so it is required
            lst.sort(key=lambda r: (-r["score"], -min(r["rr"], 4), -r["turn"]))
            out = []
            for r in lst[:TOP]:
                r = dict(r)
                r["pass"] = [p for p in POINT_ORDER if r["pts"][p]]
                r["why"] = [r["why"][p] for p in POINT_ORDER]
                del r["pts"], r["side"], r["k"], r["_cs"]
                out.append(r)
            picks[tf][key] = out
        print("%s %s: %d setups in the zone; picks %s" % (as_of, tf, len(found[tf]), {k: len(v) for k, v in picks[tf].items()}), file=sys.stderr)
    return picks


def dedupe(hist):
    """A stock often stays in a list for several days (weekly lists for the whole week). Count it once:
    drop a pick when the same stock was in the same list less than 7 calendar days earlier (14 for weekly)."""
    last, out = {}, []
    for h in sorted(hist, key=lambda h: h["asOf"]):
        key = (h["tf"], h["list"], h["sym"])
        d = date.fromisoformat(h["asOf"])
        if key in last and (d - last[key]).days < (14 if h["tf"] == "w" else 7):
            continue
        last[key] = d
        out.append(h)
    return out


def summarize(track):
    """Per list: picks, target first, stop first, still open, average R of closed ones."""
    out = {}
    for h in track:
        k = h["tf"] + ":" + h["list"]
        s = out.setdefault(k, {"n": 0, "tg": 0, "st": 0, "open": 0, "rSum": 0.0, "closed": 0})
        s["n"] += 1
        if h["state"] == "target":
            s["tg"] += 1
        elif h["state"] == "stop":
            s["st"] += 1
        if h["state"] == "open":
            s["open"] += 1
        else:
            s["closed"] += 1
            s["rSum"] += h["r"]
    for s in out.values():
        s["avgR"] = round(s.pop("rSum") / s["closed"], 2) if s["closed"] else None
    return out


def add_history(hist, picks, as_of):
    hist = [h for h in hist if h["asOf"] != as_of]
    for tf in ("d", "w"):
        for (side, kind), key in zip(SETUPS, LISTS):
            for r in picks[tf][key]:
                hist.append({"asOf": as_of, "tf": tf, "sym": r["sym"], "side": side, "list": key, "score": r["score"],
                             "entry": r["entry"], "stop": r["stop"], "target": r["target"]})
    return dedupe(hist)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--backfill", type=int, help="also pick on the N sessions before the last one (fills the track record)")
    args = ap.parse_args()

    syms = load_symbols()
    if args.limit:
        syms = syms[:args.limit]
    tickers = [s[0] + ".NS" for s in syms] + [x[0] for x in INDICES]
    data = download_all(tickers, args.cache)
    print("got %d of %d" % (len(data), len(tickers)), file=sys.stderr)

    series = {}
    for sym, name, tier in syms:
        rows = data.get(sym + ".NS")
        if rows and len(rows) >= 30:
            series[sym] = (name, tier, candles(rows))
    if len(series) < min(200, len(syms) // 2):
        sys.exit("Too few stocks downloaded (%d); not writing anything" % len(series))
    lasts = [v[2][-1]["t"] for v in series.values()]
    as_of = max(set(lasts), key=lasts.count)

    # ---- stats
    rows = [stat_row(sym, name.replace(" Ltd", "").replace(" Limited", ""), tier, cs) for sym, (name, tier, cs) in series.items()]
    idx = []
    for y, nm in INDICES:
        r = data.get(y)
        if not r or len(r) < 30:
            continue
        cs = candles(r)
        cl = [c["c"] for c in cs]
        idx.append({"y": y, "name": nm, "c": round(cl[-1], 2), "d1": round((cl[-1] / cl[-2] - 1) * 100, 2),
                    "w1": round((cl[-1] / cl[-6] - 1) * 100, 2), "m1": round((cl[-1] / cl[-22] - 1) * 100, 2), "last": cs[-1]["t"],
                    "sp": [round(x, 2) for x in cl[-60:]]})

    # ---- picks (and, once, earlier sessions for the track record: --backfill N)
    last_day = date.fromisoformat(as_of)
    week_done = last_day.weekday() == 4  # Friday; a Friday holiday leaves it "forming" until Monday's run
    os.makedirs(OUT, exist_ok=True)
    hpath = os.path.join(OUT, "history.json")
    hist = json.load(open(hpath)) if os.path.exists(hpath) else []
    if args.backfill:
        ref = series.get("RELIANCE") or next(iter(series.values()))
        days = [c["t"] for c in ref[2] if c["t"] < as_of][-args.backfill:]
        for d in days:
            hist = add_history(hist, make_picks(series, d), d)
    picks = make_picks(series, as_of)
    hist = add_history(hist, picks, as_of)

    # ---- track record
    cutoff = (last_day - timedelta(days=120)).isoformat()
    hist = [h for h in hist if h["asOf"] >= cutoff]
    track = []
    for h in hist:
        if h["asOf"] == as_of or h["sym"] not in series:
            continue
        g = grade(h, series[h["sym"]][2])
        if g:
            track.append(dict(h, **g))
    since = min((h["asOf"] for h in track), default=None)
    summary = summarize(track)
    track.sort(key=lambda h: h["asOf"], reverse=True)
    track = track[:60]  # the page lists the latest picks; the summary covers all of them

    built = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    meta = {"asOf": as_of, "built": built, "weekDone": week_done, "scanned": len(series), "liquid": sum(1 for v in series.values()
            if v[2][-1]["t"] == as_of and v[2][-1]["c"] >= MIN_PRICE and len(v[2]) >= 260 and sum(c["c"] * c["v"] for c in v[2][-20:]) / 20 >= MIN_TURNOVER),
            "rules": {"minScore": MIN_SCORE, "minPrice": MIN_PRICE, "minTurnoverCr": MIN_TURNOVER / 1e7, "top": TOP}}

    def write(fname, var, obj, note):
        path = os.path.join(OUT, fname)
        if os.path.exists(path):  # same data as last time (holiday, backup run)? keep the file so nothing is committed
            txt = open(path).read()
            try:
                old = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])
                if {k: v for k, v in old.items() if k != "built"} == json.loads(json.dumps({k: v for k, v in obj.items() if k != "built"})):
                    return
            except ValueError:
                pass
        with open(path, "w") as f:
            f.write("/* %s Generated by scripts/build_screener.py after the NSE close. Do not edit. */\n" % note)
            f.write("MP.%s = %s;\n" % (var, json.dumps(obj, separators=(",", ":"), ensure_ascii=False)))

    write("picks.js", "screenerPicks", dict(meta, d=picks["d"], w=picks["w"], track=track, trackSum=summary, trackSince=since),
          "Today's screener picks (daily and weekly charts) and how earlier picks did.")
    write("stats.js", "screenerStats", {"asOf": as_of, "built": built, "cols": STAT_COLS, "rows": rows, "indices": idx},
          "Market stats for every NSE main-board stock.")
    with open(hpath, "w") as f:
        json.dump(hist, f, separators=(",", ":"))
        f.write("\n")
    print("as of", as_of, "·", len(rows), "stocks", file=sys.stderr)


if __name__ == "__main__":
    main()

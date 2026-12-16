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

ANCHOR = "2023-01-02"    # first daily candle downloaded (fixed, so the all-time-high bookkeeping stays simple)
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


def download_all(tickers, cache, start=None, end=None, name="daily", splits=None, period=None, interval="1d"):
    """{yahoo ticker: [(date str, o, h, l, c, v), ...]} of daily candles from `start` (default ANCHOR).
    If `splits` is a dict, it is filled with {ticker: [(date str, ratio), ...]} (splits and bonus issues)."""
    start = None if period else (start or ANCHOR)
    path = os.path.join(cache, name + ".pkl") if cache else None
    if path and os.path.exists(path):
        got, sp = pickle.load(open(path, "rb"))
        if sum(1 for t in tickers if t in got) >= 0.99 * len(tickers):
            if splits is not None:
                splits.update(sp)
            return got
    import yfinance as yf
    out, sp = {}, {}
    for b in range(0, len(tickers), BATCH):
        part = tickers[b:b + BATCH]
        for attempt in range(3):
            try:
                df = yf.download(part, start=start, end=end, period=period, interval=interval, auto_adjust=False, group_by="ticker",
                                 actions=True, threads=True, progress=False)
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
                rows.append((ts.strftime("%Y-%m-%d" if interval == "1d" else "%Y-%m-%d %H:%M"), float(o), float(h2), float(l2), float(c), float(v if v == v else 0)))
            if rows:
                out[t] = rows
            if "Stock Splits" in d:
                ss = d["Stock Splits"]
                ss = ss[ss > 0]
                if len(ss):
                    sp[t] = [(ts.strftime("%Y-%m-%d"), float(x)) for ts, x in ss.items()]
        print("downloaded %d/%d" % (min(b + BATCH, len(tickers)), len(tickers)), file=sys.stderr)
        time.sleep(1)
    if path:
        os.makedirs(cache, exist_ok=True)
        pickle.dump((out, sp), open(path, "wb"))
    if splits is not None:
        splits.update(sp)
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



# ---------------------------------------------------------------- scanners (all-time highs, 52 weeks, momentum, weekly)
ATH_FILE = os.path.join(OUT, "ath.json")


def load_ath(series, splits, as_of, cache, save=True):
    """Highest high BEFORE ANCHOR for each stock (the daily download starts at ANCHOR).
    Kept in data/screener/ath.json as {sym: [high, date of that high, day it was measured]}, so only
    new symbols need the long download. Prices are in the terms of the day measured: a later split
    or bonus (Yahoo's 'Stock Splits') divides it. null = listed after ANCHOR (no earlier history)."""
    doc = json.load(open(ATH_FILE)) if os.path.exists(ATH_FILE) else {}
    if doc.get("anchor") != ANCHOR:
        doc = {"anchor": ANCHOR, "pre": {}}
    pre = doc["pre"]
    missing = [s for s in series if s not in pre]
    if missing:
        print("long history for %d stocks" % len(missing), file=sys.stderr)
        old = download_all([m + ".NS" for m in missing], cache, start="1994-01-01", end=ANCHOR, name="pre")
        for m in missing:
            rows = old.get(m + ".NS")
            if rows:
                top = max(rows, key=lambda r: r[2])
                pre[m] = [round(top[2], 2), top[0], as_of]
            elif series[m][2][0]["t"] > "2023-01-31":   # listed after ANCHOR: the download holds its whole life
                pre[m] = None
            # else: Yahoo did not answer for it this time; try again next run
    out = {}
    for sym, v in pre.items():
        if v is None:
            out[sym] = (None, None)
            continue
        f = 1.0
        for d, r in splits.get(sym + ".NS", []):
            if d > v[2]:
                f *= r
        out[sym] = (v[0] / f, v[1])
    if not save:
        return out
    with open(ATH_FILE, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"), sort_keys=True)
        fh.write("\n")
    return out


def stdev(xs):
    m = sum(xs) / len(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / len(xs))


def features(sym, cs, ath_pre, nifty):
    """Scanner facts for one stock at its last candle (nothing after it). Keys are short: see SCAN_KEYS in js/pages/screener.js."""
    i = len(cs) - 1
    k = cs[i]
    cl = [c["c"] for c in cs]
    f = {"sym": sym, "c": round(k["c"], 2), "d1": round((cl[i] / cl[i - 1] - 1) * 100, 2)}
    # all-time high
    if sym in ath_pre:
        ph, pd = ath_pre[sym]
        prev_hi = max(c["h"] for c in cs[:i])
        prev_d = max(cs[:i], key=lambda c: c["h"])["t"]
        if ph is not None and ph > prev_hi:
            prev_hi, prev_d = ph, pd
        ath, ath_d = (k["h"], k["t"]) if k["h"] > prev_hi else (prev_hi, prev_d)
        f.update(ath=round(ath, 2), athD=ath_d, pAth=round((k["c"] / ath - 1) * 100, 2), athNew=int(k["h"] > prev_hi),
                 athClose=int(k["c"] > prev_hi))
    # 52 weeks
    yr = cs[max(0, i - 250):i]
    h52, l52 = max(c["h"] for c in yr), min(c["l"] for c in yr)
    f.update(hi52=round(max(h52, k["h"]), 2), lo52=round(min(l52, k["l"]), 2), new52=int(k["h"] > h52), new52lo=int(k["l"] < l52),
             pHi52=round((k["c"] / max(h52, k["h"]) - 1) * 100, 2), pLo52=round((k["c"] / min(l52, k["l"]) - 1) * 100, 2))
    # volume, range, breakouts
    v20 = [c["v"] for c in cs[i - 20:i]]
    va = sum(v20) / 20
    f["volx"] = round(k["v"] / va, 2) if va > 0 else None
    hi20, lo20 = max(c["h"] for c in cs[i - 20:i]), min(c["l"] for c in cs[i - 20:i])
    f["brk20"] = 1 if k["c"] > hi20 else -1 if k["c"] < lo20 else 0
    f["gap"] = 1 if k["o"] > cs[i - 1]["h"] else -1 if k["o"] < cs[i - 1]["l"] else 0
    f["cnh"] = round((k["c"] - k["l"]) / (k["h"] - k["l"]), 2) if k["h"] > k["l"] else 0.5
    base = cs[i - 15:i + 1]
    f["base"] = round((max(c["h"] for c in base) - min(c["l"] for c in base)) / k["c"] * 100, 1)
    # trend and averages
    s20, s50, s200 = sma(cl, 20), sma(cl, 50), sma(cl, 200)
    f["tr"] = 1 if cl[i] > s50[i] and s20[i] > s50[i] else -1 if cl[i] < s50[i] and s20[i] < s50[i] else 0
    f["a50"] = int(cl[i] > s50[i])
    f["a200"] = None if s200[i] is None else int(cl[i] > s200[i])
    cross = 0
    for j in range(i - 9, i + 1):
        if s200[j - 1] is not None and s200[j] is not None:
            if s50[j - 1] <= s200[j - 1] and s50[j] > s200[j]:
                cross = 1
            elif s50[j - 1] >= s200[j - 1] and s50[j] < s200[j]:
                cross = -1
    f["cross"] = cross
    r = rsi(cl)
    f["rsi"] = round(r[i], 1)
    # Bollinger squeeze: band width among the narrowest 10% of the last 120 days, in the last 5 days
    bw = [None] * len(cl)
    for j in range(i - 125, i + 1):
        w = cl[j - 19:j + 1]
        m = sum(w) / 20
        bw[j] = 4 * stdev(w) / m
    recent = bw[i - 120:i + 1]
    tight = sorted(recent)[len(recent) // 10]
    sq = any(bw[j] <= tight for j in range(i - 5, i))
    w = cl[i - 19:i + 1]
    m, sd = sum(w) / 20, stdev(w)
    f["sqz"] = (1 if k["c"] > m + 2 * sd else -1 if k["c"] < m - 2 * sd else 2) if sq else 0
    # relative strength vs Nifty 50 (3 and 6 months)
    for n, key in ((63, "rs3"), (126, "rs6")):
        nd = nifty.get(cs[i - n]["t"]) if i >= n else None
        nn = nifty.get(k["t"])
        f[key] = round(((cl[i] / cl[i - n]) - (nn / nd)) * 100, 1) if nd and nn else None
    f["r3"] = round((cl[i] / cl[i - 63] - 1) * 100, 1)
    # weekly chart
    wk = weekly(cs)
    wc = [c["c"] for c in wk]
    j = len(wk) - 1
    w10, w40 = sma(wc, 10), sma(wc, 40)
    f["wTr"] = 1 if wc[j] > w10[j] > w40[j] else -1 if wc[j] < w10[j] < w40[j] else 0
    wr = rsi(wc)
    f["wRsi"] = round(wr[j], 1)
    f["wRsiX"] = 1 if wr[j] > 60 and min(wr[j - 2:j]) <= 60 else -1 if wr[j] < 40 and max(wr[j - 2:j]) >= 40 else 0
    wm, ws = macd(wc)
    f["wMacdX"] = 0
    for q in (j - 1, j):
        if wm[q - 1] <= ws[q - 1] and wm[q] > ws[q]:
            f["wMacdX"] = 1
        elif wm[q - 1] >= ws[q - 1] and wm[q] < ws[q]:
            f["wMacdX"] = -1
    prior = wk[max(0, j - 26):j]
    f["wBrk"] = 1 if wc[j] > max(c["h"] for c in prior) else -1 if wc[j] < min(c["l"] for c in prior) else 0
    # Priority: how many signs of strength (or weakness) line up, 0-100
    up = 20 * (f["wTr"] == 1) + 15 * (f["tr"] == 1) + 15 * (f["pHi52"] >= -5) + (min(15, f["rs3"] / 2) if f["rs3"] and f["rs3"] > 0 else 0) \
        + 10 * bool(f["volx"] and f["volx"] >= 1.5) + 10 * (55 <= f["rsi"] <= 75) + 10 * (f["base"] <= 8) + 5 * (f["cnh"] >= 0.7)
    dn = 20 * (f["wTr"] == -1) + 15 * (f["tr"] == -1) + 15 * (f["pLo52"] <= 5) + (min(15, -f["rs3"] / 2) if f["rs3"] and f["rs3"] < 0 else 0) \
        + 10 * bool(f["volx"] and f["volx"] >= 1.5) + 10 * (25 <= f["rsi"] <= 45) + 10 * (f["base"] <= 8) + 5 * (f["cnh"] <= 0.3)
    f["up"], f["dn"] = round(up), round(dn)
    return f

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
def liquid(cs, as_of):
    return cs[-1]["t"] == as_of and cs[-1]["c"] >= MIN_PRICE and len(cs) >= 260 and \
        sum(c["c"] * c["v"] for c in cs[-20:]) / 20 >= MIN_TURNOVER


def cut(cs, as_of):
    k = len(cs)
    while k and cs[k - 1]["t"] > as_of:
        k -= 1
    return cs[:k]


def make_scan(series, as_of, ath, nifty):
    """Scanner facts for every liquid stock with a candle on as_of (later candles ignored)."""
    scan = []
    for sym, (name, tier, cs) in series.items():
        cs = cut(cs, as_of)
        if not cs or not liquid(cs, as_of):
            continue
        try:
            f = features(sym, cs, ath, nifty)
        except (ZeroDivisionError, TypeError, IndexError, ValueError) as ex:
            print("scan", sym, ex, file=sys.stderr)
            continue
        f.update(name=name.replace(" Ltd", "").replace(" Limited", ""), tier=tier)
        scan.append(f)
    return scan


def in_any_list(f):
    """Rows the page's scanner lists can show (a loose superset): kept in the daily archive."""
    return bool(f.get("athNew") or (f.get("pAth") is not None and (f["pAth"] >= -5 or (f["pAth"] <= -50 and f["a50"])))
                or f["new52"] or f["pHi52"] >= -3 or f["new52lo"] or f["pLo52"] <= 3 or f["rsi"] < 30
                or (f["brk20"] and f["volx"] and f["volx"] >= 1.5) or f["sqz"] or (f["rs3"] and f["rs3"] >= 10 and f["wTr"] == 1)
                or f["cross"] or (f["gap"] and f["volx"] and f["volx"] >= 1.5) or (f["wTr"] == 1 and f["rsi"] < 45)
                or (f["wTr"] == -1 and f["rsi"] > 55) or f["wBrk"] or f["wRsiX"] or f["wMacdX"])


DAYS = os.path.join(OUT, "days")
KEEP_DAYS = 23          # about one month of trading days


SCAN_DROP = ("name", "cnh", "rs6")


def columns(rows):
    """Rows as {cols: [...], rows: [[...], ...]}: a third of the size of a list of objects."""
    cols = sorted({k for r in rows for k in r if k not in SCAN_DROP})
    return {"cols": cols, "rows": [[r.get(k) for k in cols] for r in rows]}


def archive_day(as_of, built, week_done, picks, scan):
    """data/screener/days/<date>.js: that evening's checklist picks and scanner lists, so the page can show past days."""
    os.makedirs(DAYS, exist_ok=True)
    path = os.path.join(DAYS, as_of + ".js")
    day = {"asOf": as_of, "built": built, "weekDone": week_done, "d": picks["d"], "w": picks["w"],
           "scan": columns([f for f in scan if in_any_list(f)])}
    if os.path.exists(path):  # same picks as the last run (backup run)? leave the file alone
        txt = open(path).read()
        try:
            old = json.loads(txt[txt.index("= {") + 2:txt.rindex("}") + 1])
            if {k: v for k, v in old.items() if k != "built"} == json.loads(json.dumps({k: v for k, v in day.items() if k != "built"})):
                return
        except ValueError:
            pass
    with open(path, "w") as fh:
        fh.write("/* Screener picks and scanner lists after the %s close. Generated by scripts/build_screener.py. */\n" % as_of)
        fh.write("MP.screenerDays = MP.screenerDays || {}; MP.screenerDays[%s] = %s;\n" % (json.dumps(as_of), json.dumps(day, separators=(",", ":"), ensure_ascii=False)))


def write_day_index():
    files = sorted(f[:-3] for f in os.listdir(DAYS) if re.match(r"\d{4}-\d\d-\d\d\.js$", f))
    for old in files[:-KEEP_DAYS]:
        os.remove(os.path.join(DAYS, old + ".js"))
    keep = files[-KEEP_DAYS:]
    with open(os.path.join(DAYS, "index.js"), "w") as fh:
        fh.write("/* Days with a saved screener (newest last). Generated by scripts/build_screener.py. */\n")
        fh.write("MP.screenerDayList = %s;\n" % json.dumps(keep))


def make_picks(series, as_of):
    """Score every liquid stock that has a candle on as_of (candles after it are ignored)."""
    last_day = date.fromisoformat(as_of)
    found = {"d": [], "w": []}
    for sym, (name, tier, cs) in series.items():
        cs = cut(cs, as_of)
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


def write_live(out, series, as_of, ist, scan, rows, idx, data):
    """Provisional picks while the market is open: plain JSON (the page fetches it from the live-data branch)."""
    picks = make_picks(series, as_of)
    built = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    open_now = ist.weekday() < 5 and (9, 15) <= (ist.hour, ist.minute) < (15, 30)
    meta = {"asOf": as_of, "built": built, "live": True, "closed": as_of < ist.strftime("%Y-%m-%d") or not open_now and (ist.hour, ist.minute) >= (15, 30),
            "weekDone": False, "scanned": len(series), "liquid": sum(1 for v in series.values() if liquid(v[2], as_of)),
            "rules": {"minScore": MIN_SCORE, "minPrice": MIN_PRICE, "minTurnoverCr": MIN_TURNOVER / 1e7, "top": TOP}}
    os.makedirs(out, exist_ok=True)
    for name, obj in (("picks", dict(meta, d=picks["d"], w=picks["w"])),
                      ("scan", {"asOf": as_of, "built": built, "live": True, "weekDone": False, "rows": scan}),
                      ("stats", {"asOf": as_of, "built": built, "live": True, "cols": STAT_COLS, "rows": rows, "indices": idx})):
        with open(os.path.join(out, name + ".json"), "w") as fh:
            json.dump(obj, fh, separators=(",", ":"), ensure_ascii=False)
    print("live picks for", as_of, "at", ist.strftime("%H:%M IST"), file=sys.stderr)


def merge_hourly(data, tickers, cache, replace):
    """Yahoo's daily bars are patchy: a session (often yesterday, sometimes for days) can be missing for
    many stocks while their hourly bars have it. Rebuild the last 5 sessions from hourly bars and add
    them where the daily data lacks that date (replace=True: overwrite, for live picks on the forming day)."""
    hourly = download_all(tickers, cache, name="hourly", period="5d", interval="60m")
    filled = 0
    for t, hrs in hourly.items():
        days = {}
        for r in hrs:
            d = r[0][:10]
            if d not in days:
                days[d] = [d, r[1], r[2], r[3], r[4], r[5]]
            else:
                x = days[d]
                x[2], x[3], x[4], x[5] = max(x[2], r[2]), min(x[3], r[3]), r[4], x[5] + r[5]
        have = {r[0]: r for r in data.get(t, [])}
        if not have:
            continue
        for d, x in days.items():
            if replace or d not in have:
                filled += d not in have
                have[d] = tuple(x)
        data[t] = sorted(have.values())
    print("hourly bars filled %d missing daily candles" % filled, file=sys.stderr)


def published_as_of(path):
    """asOf of the data already published at path (None if there is none)."""
    if not os.path.exists(path):
        return None
    m = re.search(r'"asOf":"([0-9-]+)"', open(path).read(4000))
    return m.group(1) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--backfill", type=int, help="also pick on the N sessions before the last one (fills the track record)")
    ap.add_argument("--live", metavar="DIR", help="during market hours: provisional picks on today's forming candle, written as JSON to DIR "
                    "(published on the live-data branch by screener-live.yml); nothing in data/screener changes")
    args = ap.parse_args()

    syms = load_symbols()
    if args.limit:
        syms = syms[:args.limit]
    tickers = [s[0] + ".NS" for s in syms] + [x[0] for x in INDICES]
    splits = {}
    data = download_all(tickers, args.cache, splits=splits)
    # Yahoo's long daily history can miss the newest session (even yesterday's, while today trades);
    # a short request has it. Merge the last 5 sessions in by date.
    recent = download_all(tickers, args.cache, start=None, name="recent", period="5d")
    for t, rows in recent.items():
        have = {r[0]: r for r in data.get(t, [])}
        have.update({r[0]: r for r in rows})
        data[t] = sorted(have.values())
    merge_hourly(data, tickers, args.cache, replace=bool(args.live))
    print("got %d of %d" % (len(data), len(tickers)), file=sys.stderr)

    # GitHub can start a scheduled run hours late, even during market hours. A candle for today
    # before the close is still forming: leave it out so picks are only ever made on closed candles.
    ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    if ist.weekday() < 5 and (ist.hour, ist.minute) < (15, 50) and not args.live:
        today = ist.strftime("%Y-%m-%d")
        data = {t: [r for r in rows if r[0] != today] for t, rows in data.items()}
        print("market still open (%s IST): ignoring today's forming candle" % ist.strftime("%H:%M"), file=sys.stderr)

    series = {}
    for sym, name, tier in syms:
        rows = data.get(sym + ".NS")
        if rows and len(rows) >= 30:
            series[sym] = (name, tier, candles(rows))
    if len(series) < min(200, len(syms) // 2):
        sys.exit("Too few stocks downloaded (%d); not writing anything" % len(series))
    lasts = [v[2][-1]["t"] for v in series.values()]
    as_of = max(set(lasts), key=lasts.count)
    newer = [d for d in set(lasts) if d > as_of and lasts.count(d) >= 0.1 * len(lasts)]
    if newer:  # Yahoo has a newer session for only part of the market: wait for a later run rather than mix days
        sys.exit("Yahoo has %s for only %d of %d stocks; not writing anything (a later run will)." % (max(newer), lasts.count(max(newer)), len(lasts)))
    old = None if args.live else published_as_of(os.path.join(OUT, "picks.js"))
    if old and as_of < old:  # Yahoo dropped the newest session again: never replace newer data with older
        print("Yahoo's newest complete session is %s, older than the published %s; keeping what is there." % (as_of, old), file=sys.stderr)
        return

    # ---- scanners: every liquid stock's facts (all-time high, 52 weeks, momentum, weekly chart)
    ath = load_ath(series, splits, as_of, args.cache, save=not args.live)
    nifty = {r[0]: r[4] for r in data.get("^NSEI", [])}
    scan = make_scan(series, as_of, ath, nifty)
    print("scanners: %d stocks, %d at an all-time high" % (len(scan), sum(1 for f in scan if f.get("athNew"))), file=sys.stderr)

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
    if args.live:
        write_live(args.live, series, as_of, ist, scan, rows, idx, data)
        return
    os.makedirs(OUT, exist_ok=True)
    hpath = os.path.join(OUT, "history.json")
    hist = json.load(open(hpath)) if os.path.exists(hpath) else []
    hist = [h for h in hist if h["asOf"] <= as_of]  # e.g. picks once made on a forming candle
    if args.backfill:
        ref = series.get("RELIANCE") or next(iter(series.values()))
        days = [c["t"] for c in ref[2] if c["t"] < as_of][-args.backfill:]
        for d in days:
            pk = make_picks(series, d)
            hist = add_history(hist, pk, d)
            if d in days[-(KEEP_DAYS - 1):]:
                archive_day(d, "backfill", date.fromisoformat(d).weekday() == 4, pk, make_scan(series, d, ath, nifty))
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
    write("scan.js", "screenerScan", {"asOf": as_of, "built": built, "weekDone": week_done, "rows": scan},
          "Scanner facts for every liquid NSE stock: all-time and 52-week highs/lows, breakouts, momentum, weekly chart.")
    archive_day(as_of, built, week_done, picks, scan)
    write_day_index()
    write("stats.js", "screenerStats", {"asOf": as_of, "built": built, "cols": STAT_COLS, "rows": rows, "indices": idx},
          "Market stats for every NSE main-board stock.")
    with open(hpath, "w") as f:
        json.dump(hist, f, separators=(",", ":"))
        f.write("\n")
    print("as of", as_of, "·", len(rows), "stocks", file=sys.stderr)


if __name__ == "__main__":
    main()

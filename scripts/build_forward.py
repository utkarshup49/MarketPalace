"""Forward test data: today's Nifty 50 charts and the patterns found on them.

Runs every weekday evening after the NSE close (see .github/workflows/forward-data.yml)
and can be run by hand. It is lighter than build_market_data.py: daily candles only.

Writes:
    data/forward/today.js       MP.forwardToday = {asOf, built, symbols: {SYM: context}, signals: [...]}
    data/forward/<SYMBOL>.js    daily candles since ANCHOR, used to draw the chart and to grade calls

The candle files always start on the same date (ANCHOR) so each nightly commit only
appends one candle: the git history stays small.

Signals use the SAME detectors as the lessons and practice modes
(scripts/patterns.py, scripts/chart_finders.py), but only on candles up to the
last close: nothing here looks ahead. A signal's note never says what happened next.

Signal fields: sym, p pattern id, d direction (1 bullish, -1 bearish, 0 neutral),
s/e first/last date, q quality on the day (t textbook, i imperfect),
cf confirmation by the next candle (1 yes, 0 no, null = not known yet),
sl stop loss, tg measured target (chart patterns), n plain-English note.

Usage:
    pip install yfinance
    python scripts/build_forward.py
    python scripts/build_forward.py --cache /tmp/fwd     # reuse downloads while testing
"""
import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patterns as P  # noqa: E402
import find_examples as FE  # noqa: E402
import chart_finders as CF  # noqa: E402
import build_market_data as BM  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "forward")
ANCHOR = "2025-06-02"   # first candle kept in the per-symbol files (fixed on purpose, see above)
RECENT = 5              # signals from the last 5 sessions
YEARS = 3               # history used by the detectors (chart patterns look back up to ~170 sessions)


def recent_rows(yahoo):
    """The last few daily candles. Yahoo's long daily history can miss the newest
    session for some hours after the close, and a short request sometimes has that
    session with no close yet. Then the close comes from the last hourly candle
    of the day (the high and low also take in the hourly candles)."""
    import yfinance as yf
    df = yf.Ticker(yahoo).history(period="5d", interval="1d", auto_adjust=False)
    rows = []
    for ts, r in df.iterrows():
        o, h, l, c = r["Open"], r["High"], r["Low"], r["Close"]
        v = float(r.get("Volume", 0) or 0)
        if c != c and ts == df.index[-1]:
            hr = yf.Ticker(yahoo).history(period="1d", interval="60m", auto_adjust=False)
            hr = hr[[t.strftime("%Y-%m-%d") == ts.strftime("%Y-%m-%d") for t in hr.index]]
            if len(hr) and hr.index[-1].hour >= 15 and hr["Close"].iloc[-1] == hr["Close"].iloc[-1]:
                c = float(hr["Close"].iloc[-1])
                o = o if o == o else float(hr["Open"].iloc[0])
                h = max(x for x in (h, float(hr["High"].max()), c) if x == x)
                l = min(x for x in (l, float(hr["Low"].min()), c) if x == x)
        if not any(x != x for x in (o, h, l, c)):
            rows.append((ts, float(o), float(h), float(l), float(c), v))
    return rows


def download(yahoo, cache):
    for attempt in range(4):
        try:
            rows = BM.download(yahoo, "1d", YEARS, cache)
            fresh = {r[0].strftime("%Y-%m-%d"): r for r in recent_rows(yahoo)}
            rows = [r for r in rows if r[0].strftime("%Y-%m-%d") not in fresh]
            return sorted(rows + list(fresh.values()), key=lambda r: r[0])
        except Exception as ex:  # Yahoo sometimes rate-limits: wait and retry
            if attempt == 3:
                raise
            print("retry", yahoo, ex, file=sys.stderr)
            time.sleep(5 * (attempt + 1))


def sma(xs, n, i):
    return sum(xs[i - n + 1:i + 1]) / n if i >= n - 1 else None


def rsi(cs, i, n=14):
    """Wilder's RSI at candle i."""
    if i < n + 1:
        return None
    g = l = 0.0
    for j in range(1, n + 1):
        d = cs[j]["c"] - cs[j - 1]["c"]
        g += max(d, 0)
        l += max(-d, 0)
    g, l = g / n, l / n
    for j in range(n + 1, i + 1):
        d = cs[j]["c"] - cs[j - 1]["c"]
        g = (g * (n - 1) + max(d, 0)) / n
        l = (l * (n - 1) + max(-d, 0)) / n
    return 100.0 if l == 0 else 100 - 100 / (1 + g / l)


def atr(cs, i, n=14):
    trs = [max(cs[j]["h"] - cs[j]["l"], abs(cs[j]["h"] - cs[j - 1]["c"]), abs(cs[j]["l"] - cs[j - 1]["c"]))
           for j in range(max(1, i - n + 1), i + 1)]
    return sum(trs) / len(trs)


def context(cs):
    """Where the stock stands at the last close: trend, RSI, volume, 52-week range."""
    i = len(cs) - 1
    cl = [c["c"] for c in cs]
    s20, s50, s200 = sma(cl, 20, i), sma(cl, 50, i), sma(cl, 200, i)
    # Same trend rule as the multi-timeframe drill: up = close > SMA50 and SMA20 > SMA50.
    trend = 0
    if s20 and s50:
        if cl[i] > s50 and s20 > s50:
            trend = 1
        elif cl[i] < s50 and s20 < s50:
            trend = -1
    yr = cs[max(0, i - 247):i + 1]
    hi, lo = max(c["h"] for c in yr), min(c["l"] for c in yr)
    vols = [c["v"] for c in cs[i - 10:i] if c["v"]]
    out = {"c": round(cl[i], 2), "chg": round((cl[i] / cl[i - 1] - 1) * 100, 2), "tr": trend,
           "rsi": round(rsi(cs, i), 1), "atr": round(atr(cs, i), 2),
           "s50": round(s50, 2) if s50 else None, "s200": round(s200, 2) if s200 else None,
           "hi52": round(hi, 2), "lo52": round(lo, 2)}
    if vols and cs[i]["v"]:
        out["vol"] = round(cs[i]["v"] / (sum(vols) / len(vols)), 2)
    return out


def candle_signals(sym, cs, is_index):
    n = len(cs)
    out = []
    for topic, det in P.DETECTORS.items():
        variants = [{}]
        if topic in ("morning-star", "evening-star"):
            variants = [{}, {"strict": False}, {"need_gaps": False}, {"strict": False, "need_gaps": False}]
        for i in range(n - RECENT - 1, n):
            hit = None
            for opts in variants:
                hit = det(cs[:i + 1], i, **opts)  # the detector sees nothing after candle i
                if hit:
                    break
            if not hit:
                continue
            end = hit.get("breakout", hit["end"])
            if end < n - RECENT or not FE.clean(cs, max(0, hit["start"] - 10), end, is_index):
                continue
            note, kind, _ = FE.describe(topic, hit, cs[:end + 1], None)
            conf = P.confirmation(cs, hit) if end + 1 < n else None
            d = {"bullish": 1, "bearish": -1}.get(hit["dir"], 0)
            ev = {"sym": sym, "p": topic, "d": d, "s": cs[hit["start"]]["t"], "e": cs[end]["t"], "q": kind[0],
                  "cf": None if conf is None else int(conf), "n": note}
            if "stop" in hit:
                ev["sl"] = round(hit["stop"], 2)
            out.append(ev)
    # inside-bar can be found at several i for the same mother candle: keep one per (pattern, end)
    seen, uniq = set(), []
    for e in out:
        k = (e["p"], e["e"], e["d"])
        if k not in seen:
            seen.add(k)
            uniq.append(e)
    return uniq


HINDSIGHT = re.compile(r"(The measured target (was|was not) reached[^.]*\.|Price closed back through[^:]*: the pattern failed\.|In the 25 sessions after[^.]*\.)\s*")


def chart_signals(sym, cs, is_index):
    n = len(cs)
    out = []
    found = CF.scan([("NSE", sym, cs)])
    for topic, exs in found.items():
        if topic == "support-resistance":
            continue  # a level needs sessions after the last touch to judge; shown as context instead
        for e in exs:
            a = next((k for k, c in enumerate(cs) if c["t"] == e["candles"][0][0]), None)
            if a is None:
                continue
            end = e["patternEnd"] + a
            # "failed" here means the setup was already cancelled (never confirmed, or broke the other way)
            if end < n - RECENT or e["kind"] == "failed":
                continue
            tg = [h["price"] for h in e["hlines"] if h["text"] == "Target"]
            note = HINDSIGHT.sub("", e["note"]).strip()
            ev = {"sym": sym, "p": topic, "s": cs[e["patternStart"] + a]["t"], "e": cs[end]["t"],
                  "q": e["kind"][0], "cf": None, "n": note,
                  "d": (1 if tg[0] > cs[end]["c"] else -1) if tg else 0}
            if tg:
                ev["tg"] = round(tg[0], 2)
            day = lambda i: cs[min(n - 1, i + a)]["t"]  # noqa: E731
            # The pattern's own lines, pinned to dates so the page can draw them
            ev["ln"] = [[day(l["a"][0]), l["a"][1], day(l["b"][0]), l["b"][1]] for l in e["lines"]]
            ev["hl"] = [[h["price"], h["text"]] for h in e["hlines"]]
            for k in ("ln", "hl"):
                if not ev[k]:
                    del ev[k]
            out.append(ev)
    return out


def write_candles(sym, cs):
    keep = [c for c in cs if c["t"] >= ANCHOR]
    data = BM.pack(keep, "1d")
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, sym + ".js"), "w") as f:
        f.write("/* Real NSE daily prices from Yahoo Finance since %s. Generated by scripts/build_forward.py. Do not edit. */\n" % ANCHOR)
        f.write("MP.forwardData.add(%s,%s);\n" % (json.dumps(sym), json.dumps(data, separators=(",", ":"))))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    ap.add_argument("--symbols", nargs="*")
    args = ap.parse_args()

    symbols, signals, last_dates, failed = {}, [], {}, []
    for yahoo, sym in BM.yahoo_symbols():
        if args.symbols and sym not in args.symbols:
            continue
        try:
            rows = download(yahoo, args.cache)
        except Exception as ex:
            print("skip", sym, ex, file=sys.stderr)
            failed.append(sym)
            continue
        cs = BM.to_candles(rows, "1d")
        # GitHub can start a scheduled run hours late, even during market hours: never use today's forming candle.
        ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
        if ist.weekday() < 5 and (ist.hour, ist.minute) < (15, 50):
            cs = [c for c in cs if c["t"] != ist.strftime("%Y-%m-%d")]
        if len(cs) < 250:
            print("skip", sym, "only", len(cs), "candles", file=sys.stderr)
            failed.append(sym)
            continue
        is_index = sym in ("NIFTY", "BANKNIFTY")
        sig = candle_signals(sym, cs, is_index) + chart_signals(sym, cs, is_index)
        signals += sig
        ctx = context(cs)
        ctx.update({"name": BM.NAMES.get(sym, sym), "tv": FE.tv("NSE", sym), "index": is_index, "last": cs[-1]["t"]})
        symbols[sym] = ctx
        last_dates[sym] = cs[-1]["t"]
        write_candles(sym, cs)
        print("%-11s %s %2d signals" % (sym, cs[-1]["t"], len(sig)), file=sys.stderr)

    if len(symbols) < 10:
        sys.exit("Too few symbols downloaded (%d); not writing today.js" % len(symbols))
    # The trading day = the date most symbols end on (a stale symbol is flagged by its own 'last').
    dates = sorted(last_dates.values())
    as_of = max(set(dates), key=dates.count)
    signals.sort(key=lambda e: (e["e"], e["sym"], e["p"]), reverse=True)
    today = {"asOf": as_of, "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "anchor": ANCHOR,
             "symbols": symbols, "signals": signals, "missing": failed}
    path = os.path.join(OUT, "today.js")
    # Same data as last time (holiday, or a backup run)? Keep the old file so nothing is committed.
    if os.path.exists(path):
        txt = open(path).read()
        try:
            old = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])
            if {k: v for k, v in old.items() if k != "built"} == {k: v for k, v in today.items() if k != "built"}:
                print("no change since", old["built"], file=sys.stderr)
                return
        except ValueError:
            pass
    with open(path, "w") as f:
        f.write("/* Today's Nifty 50 charts and the patterns found on them (no look-ahead).\n"
                "   Generated by scripts/build_forward.py after the NSE close. Do not edit. */\n")
        f.write("MP.forwardToday = %s;\n" % json.dumps(today, separators=(",", ":"), sort_keys=True))
    print("as of", as_of, len(symbols), "symbols", len(signals), "signals", file=sys.stderr)


if __name__ == "__main__":
    main()

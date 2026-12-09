"""Download real NSE price history and bundle it for the Practice modes.

Writes, for every symbol and timeframe:
    data/market/1d/<SYMBOL>.js   daily candles (default 6 years)
    data/market/1h/<SYMBOL>.js   hourly candles (Yahoo keeps about 730 days)
and a small index, data/market/index.js, that lists the symbols and how many
pattern events each file holds.

Event fields: p pattern id, s/e first/last candle index, d direction (1 bullish,
-1 bearish, 0 neutral), k kind with hindsight (t textbook, i imperfect, f failed),
q quality judged on the day without the later candles (t or i), sl stop loss,
n the plain-English note (it mentions what happened next).

Each symbol file also carries the pattern events found by the SAME detectors
that fill the lesson examples (scripts/patterns.py for candles,
scripts/chart_finders.py for chart patterns), with their kind
(textbook / imperfect / failed) and the plain-English note. The browser never
invents prices: every candle in the practice modes comes from these files.

Usage:
    pip install yfinance
    python scripts/build_market_data.py                 # everything
    python scripts/build_market_data.py --symbols RELIANCE NIFTY
    python scripts/build_market_data.py --cache /tmp/mkt   # reuse downloads
    python scripts/build_market_data.py --from-bundle --topics tweezer cup-handle
        # no download: keep the bundled prices and every other event, add/refresh only these patterns

Prices are as Yahoo gives them with auto_adjust=False: adjusted for splits and
bonuses, not for dividends. TradingView shows the same split-adjusted prices.
"""
import argparse
import json
import os
import pickle
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patterns as P  # noqa: E402
import find_examples as FE  # noqa: E402
import chart_finders as CF  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "market")

# Hourly charts: 5% in 8 candles almost never happens inside a day, so the
# prior-trend test uses 2% on hourly charts. Every other rule is unchanged.
HOURLY_TREND_PCT = 2.0

NAMES = {"NIFTY": "Nifty 50 index", "BANKNIFTY": "Nifty Bank index"}
SKIP = {"TATAMOTORS"}  # no Yahoo data after the 2025 demerger


def yahoo_symbols():
    out = [(y, sym) for y, (_, sym) in FE.INDICES.items()]
    out += [(s + ".NS", s) for s in FE.STOCKS if s not in SKIP]
    return out


def download(yahoo, interval, years, cache):
    path = os.path.join(cache, "%s_%s.pkl" % (yahoo.replace("^", "_"), interval)) if cache else None
    if path and os.path.exists(path):
        return pickle.load(open(path, "rb"))
    import yfinance as yf
    period = "%dy" % years if interval == "1d" else "730d"
    df = yf.Ticker(yahoo).history(period=period, interval=interval, auto_adjust=False)
    rows = []
    for ts, r in df.iterrows():
        vals = [r["Open"], r["High"], r["Low"], r["Close"]]
        if any(v != v for v in vals):  # NaN
            continue
        rows.append((ts, float(r["Open"]), float(r["High"]), float(r["Low"]), float(r["Close"]), float(r.get("Volume", 0) or 0)))
    if path:
        os.makedirs(cache, exist_ok=True)
        pickle.dump(rows, open(path, "wb"))
    return rows


def to_candles(rows, interval):
    cs = []
    for ts, o, h, l, c, v in rows:
        if interval == "1d":
            t = ts.strftime("%Y-%m-%d")
        else:
            t = ts.strftime("%Y-%m-%d %H:%M")
        # Repair tiny float noise only (a high a hair below the body); real bad bars are dropped.
        h2, l2 = max(h, o, c), min(l, o, c)
        if h2 - h > 0.002 * c or l - l2 > 0.002 * c or h2 == l2:
            continue
        cs.append({"t": t, "ts": ts, "o": o, "h": h2, "l": l2, "c": c, "v": v})
    return cs


def candle_events(cs, is_index, tf):
    """Every candlestick pattern the lesson rules find, as compact rows."""
    out = []
    saved = P.RULES["TREND_PCT"]
    if tf == "1h":
        P.RULES["TREND_PCT"] = HOURLY_TREND_PCT
    try:
        for topic, det in P.DETECTORS.items():
            variants = [{}]
            if topic in ("morning-star", "evening-star"):
                variants = [{}, {"strict": False}, {"need_gaps": False}, {"strict": False, "need_gaps": False}]
            for i in range(30, len(cs) - 1):
                hit = None
                for opts in variants:
                    hit = det(cs, i, **opts)
                    if hit:
                        break
                if not hit:
                    continue
                end = hit.get("breakout", hit["end"])
                if not FE.clean(cs, max(0, hit["start"] - 10), min(len(cs) - 1, end + 1), is_index):
                    continue
                conf = P.confirmation(cs, hit)
                note, kind, _ = FE.describe(topic, hit, cs, conf)
                # Quality as a trader would judge it ON the day, without looking ahead:
                # the same rules with the future candles cut off (t=textbook, i=imperfect).
                _, pre, _ = FE.describe(topic, hit, cs[:end + 1], None)
                if tf == "1h":
                    note = note.replace("sessions", "candles").replace("10-day average", "10-candle average")
                d = {"bullish": 1, "bearish": -1}.get(hit["dir"], 0)
                ev = {"p": topic, "s": hit["start"], "e": end, "d": d, "k": kind[0], "q": pre[0], "n": note}
                if "stop" in hit:
                    ev["sl"] = round(hit["stop"], 2)
                if hit.get("trend"):
                    ev["tr"] = hit["trend"]
                out.append(ev)
    finally:
        P.RULES["TREND_PCT"] = saved
    out.sort(key=lambda e: (e["e"], e["p"]))
    return out


def chart_events(sym, cs, is_index):
    """Chart patterns from chart_finders, with drawings in absolute candle indexes."""
    idx = {c["t"]: i for i, c in enumerate(cs)}
    found = CF.scan([("NSE", sym, cs)])
    out = []
    for topic, exs in found.items():
        for e in exs:
            a = idx.get(e["candles"][0][0])
            if a is None:
                continue
            sh = lambda i: None if i is None else i + a  # noqa: E731
            ev = {"p": topic, "s": e["patternStart"] + a, "e": e["patternEnd"] + a, "k": e["kind"][0], "n": e["note"],
                  "lines": [{"a": [sh(l["a"][0]), l["a"][1]], "b": [sh(l["b"][0]), l["b"][1]], "text": l["text"], "color": l["color"]} for l in e["lines"]],
                  "hlines": [{"price": h["price"], "text": h["text"], "color": h["color"], "from": sh(h["from"]), "to": sh(h["to"])} for h in e["hlines"]],
                  "zones": [{"lo": z["lo"], "hi": z["hi"], "text": z["text"], "color": z["color"], "from": sh(z["from"]), "to": sh(z["to"])} for z in e["zones"]],
                  "labels": [{"i": sh(l["i"]), "text": l["text"], "pos": l["pos"]} for l in e["labels"]]}
            # Direction the pattern points to: where its measured target sits versus the breakout close.
            tg = [h["price"] for h in e["hlines"] if h["text"] == "Target"]
            ev["d"] = (1 if tg[0] > cs[ev["e"]]["c"] else -1) if tg else 0
            for k in ("lines", "hlines", "zones", "labels"):
                if not ev[k]:
                    del ev[k]
            out.append(ev)
    out.sort(key=lambda e: (e["e"], e["p"]))
    return out


def pack(cs, tf):
    """Columnar arrays. Time: days since 1970-01-01 (daily) or minutes since epoch, UTC (hourly),
    stored as differences from the previous candle to keep the files small (first value is absolute)."""
    if tf == "1d":
        t = [(datetime.strptime(c["t"], "%Y-%m-%d") - datetime(1970, 1, 1)).days for c in cs]
    else:
        t = [int(c["ts"].astimezone(timezone.utc).timestamp() // 60) for c in cs]
    t = [t[0]] + [t[i] - t[i - 1] for i in range(1, len(t))]
    r2 = lambda x: round(x, 2)  # noqa: E731
    return {"t": t, "o": [r2(c["o"]) for c in cs], "h": [r2(c["h"]) for c in cs], "l": [r2(c["l"]) for c in cs],
            "c": [r2(c["c"]) for c in cs], "v": [int(c["v"]) for c in cs]}


def rebuild_events(index, symbols=None, topics=None):
    """Re-run the detectors on the prices already in data/market and rewrite only the events.
    With topics, only those patterns are re-run and every other event is kept exactly as it was
    (the bundle stores prices rounded to 2 decimals, so a full re-run can shift a few borderline events)."""
    for sym in sorted(index["symbols"]):
        if symbols and sym not in symbols:
            continue
        entry = index["symbols"][sym]
        for tf in ("1d", "1h"):
            path = os.path.join(OUT, tf, sym + ".js")
            if not os.path.exists(path):
                continue
            txt = open(path).read()
            head, rest = txt.split("MP.market.add(", 1)
            data = json.loads(rest[rest.index("{"):rest.rindex("}") + 1])
            cs = FE.load_market(sym, tf)
            is_index = entry.get("index", False)
            evs = candle_events(cs, is_index, tf)
            if tf == "1d":
                evs += chart_events(sym, cs, is_index)
            if topics:
                evs = [e for e in data.get("events", []) if e["p"] not in topics] + [e for e in evs if e["p"] in topics]
                evs.sort(key=lambda e: (e["e"], e["p"]))
            data["events"] = evs
            with open(path, "w") as f:
                f.write(head + "MP.market.add(%s,%s,%s);\n" % (json.dumps(sym), json.dumps(tf), json.dumps(data, separators=(",", ":"))))
            counts = {}
            for e in evs:
                key = e["p"] + ":" + e["k"]
                counts[key] = counts.get(key, 0) + 1
            entry[tf]["events"] = counts
            print("%-11s %s %5d candles %5d events" % (sym, tf, len(cs), len(evs)), file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", type=int, default=6)
    ap.add_argument("--symbols", nargs="*")
    ap.add_argument("--cache")
    ap.add_argument("--from-bundle", action="store_true", help="no download: re-run the pattern rules on the bundled prices")
    ap.add_argument("--topics", nargs="*", help="with --from-bundle: re-run only these patterns, keep every other event")
    args = ap.parse_args()

    index_path = os.path.join(OUT, "index.js")
    index = {"built": datetime.now().strftime("%Y-%m-%d"), "symbols": {}}
    if os.path.exists(index_path):
        txt = open(index_path).read()
        try:
            index["symbols"] = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])["symbols"]
        except ValueError:
            pass

    if args.from_bundle:
        rebuild_events(index, args.symbols, args.topics)
        yahoo_list = []
    else:
        yahoo_list = yahoo_symbols()
    for yahoo, sym in yahoo_list:
        if args.symbols and sym not in args.symbols:
            continue
        is_index = sym in ("NIFTY", "BANKNIFTY")
        entry = {"name": NAMES.get(sym, sym), "index": is_index, "tv": FE.tv("NSE", sym)}
        for tf in ("1d", "1h"):
            try:
                rows = download(yahoo, "1d" if tf == "1d" else "60m", args.years, args.cache)
            except Exception as ex:  # network or symbol problems: skip, keep going
                print("skip", sym, tf, ex, file=sys.stderr)
                continue
            cs = to_candles(rows, tf)
            if len(cs) < 200:
                print("skip", sym, tf, "only", len(cs), "candles", file=sys.stderr)
                continue
            evs = candle_events(cs, is_index, tf)
            if tf == "1d":
                evs += chart_events(sym, cs, is_index)
            data = pack(cs, tf)
            data["events"] = evs
            os.makedirs(os.path.join(OUT, tf), exist_ok=True)
            with open(os.path.join(OUT, tf, sym + ".js"), "w") as f:
                f.write("/* Real NSE prices from Yahoo Finance. Generated by scripts/build_market_data.py. Do not edit. */\n")
                f.write("MP.market.add(%s,%s,%s);\n" % (json.dumps(sym), json.dumps(tf), json.dumps(data, separators=(",", ":"))))
            counts = {}
            for e in evs:
                key = e["p"] + ":" + e["k"]
                counts[key] = counts.get(key, 0) + 1
            entry[tf] = {"n": len(cs), "from": cs[0]["t"], "to": cs[-1]["t"], "events": counts}
            print("%-11s %s %5d candles %5d events" % (sym, tf, len(cs), len(evs)), file=sys.stderr)
        if "1d" in entry:
            index["symbols"][sym] = entry

    with open(index_path, "w") as f:
        f.write("/* Which symbols have bundled price data, and how many pattern events each holds\n"
                "   (key = pattern:kind, kind t=textbook i=imperfect f=failed). Generated by scripts/build_market_data.py. */\n")
        f.write("MP.marketIndex = %s;\n" % json.dumps(index, separators=(",", ":"), sort_keys=True))
    print("wrote", index_path, file=sys.stderr)


if __name__ == "__main__":
    main()

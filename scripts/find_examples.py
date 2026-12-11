"""Find REAL examples of each candlestick pattern and write them to data/examples.js.

It downloads daily candles for NSE stocks and indices (with yfinance), runs the
same rules the site teaches (scripts/patterns.py), and saves a small window of
candles around each hit, with symbol, date and timeframe so you can open it on
TradingView.

Every example it writes is marked "verified": false. Open it on a real chart,
check it, and set "verified": true by hand. Examples already marked verified
are kept when you run the script again.

Usage
  pip install yfinance
  python scripts/find_examples.py                  # Nifty 50 + indices, 5 years daily
  python scripts/find_examples.py --per-pattern 15 --years 8
  python scripts/find_examples.py --csv-dir mydata # use your own CSVs instead of downloading
  python scripts/find_examples.py --from-market --topics tweezer cup-handle
     # use the bundled practice data (data/market, no download) and refresh only these topics
     (one file per symbol, named SYMBOL.csv, columns: Date,Open,High,Low,Close,Volume)
"""
import argparse
import csv
import json
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patterns as P  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "examples.js")

# Yahoo symbol -> (TradingView exchange, TradingView symbol)
INDICES = {"^NSEI": ("NSE", "NIFTY"), "^NSEBANK": ("NSE", "BANKNIFTY")}
# Nifty 50 members (check the current list on niftyindices.com; edit freely).
STOCKS = """ADANIENT ADANIPORTS APOLLOHOSP ASIANPAINT AXISBANK BAJAJ-AUTO BAJFINANCE BAJAJFINSV BEL BHARTIARTL
CIPLA COALINDIA DRREDDY EICHERMOT ETERNAL GRASIM HCLTECH HDFCBANK HDFCLIFE HEROMOTOCO HINDALCO HINDUNILVR
ICICIBANK INDUSINDBK INFY ITC JIOFIN JSWSTEEL KOTAKBANK LT M&M MARUTI NESTLEIND NTPC ONGC POWERGRID RELIANCE
SBILIFE SBIN SHRIRAMFIN SUNPHARMA TATACONSUM TATAMOTORS TATASTEEL TCS TECHM TITAN TRENT ULTRACEMCO WIPRO""".split()

BEFORE, AFTER = 25, 20
# The worked/failed label still judges the short-term trade: confirmation candle + stop held for JUDGE sessions.
# The note then tells the whole AFTER-session story (stop hit later? best move? close after 10 and 20?).
JUDGE = 8


def load_yf(yahoo, years):
    import yfinance as yf
    df = yf.Ticker(yahoo).history(period="%dy" % years, interval="1d", auto_adjust=False)
    out = []
    for ts, r in df.iterrows():
        if any(r[k] != r[k] for k in ("Open", "High", "Low", "Close")):  # NaN
            continue
        out.append({"t": ts.strftime("%Y-%m-%d"), "o": float(r["Open"]), "h": float(r["High"]),
                    "l": float(r["Low"]), "c": float(r["Close"]), "v": float(r.get("Volume", 0) or 0)})
    return out


def load_csv(path):
    out = []
    with open(path, newline="") as f:
        for r in csv.DictReader(f):
            try:
                out.append({"t": r["Date"][:10], "o": float(r["Open"]), "h": float(r["High"]),
                            "l": float(r["Low"]), "c": float(r["Close"]), "v": float(r.get("Volume") or 0)})
            except (KeyError, ValueError):
                continue
    return out


def load_market(sym, tf="1d"):
    """Candles from the bundled practice data (data/market/<tf>/<SYM>.js), so no download is needed."""
    from datetime import datetime, timedelta
    txt = open(os.path.join(ROOT, "data", "market", tf, sym + ".js")).read()
    d = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])
    out, t = [], 0
    for k in range(len(d["t"])):
        t += d["t"][k]
        ts = (datetime(1970, 1, 1) + timedelta(days=t)) if tf == "1d" else (datetime(1970, 1, 1) + timedelta(minutes=t + 330))
        out.append({"t": ts.strftime("%Y-%m-%d" if tf == "1d" else "%Y-%m-%d %H:%M"), "o": d["o"][k], "h": d["h"][k],
                    "l": d["l"][k], "c": d["c"][k], "v": d["v"][k]})
    return out


def market_symbols():
    return sorted(f[:-3] for f in os.listdir(os.path.join(ROOT, "data", "market", "1d")) if f.endswith(".js"))


def universe(args):
    if getattr(args, "from_market", False):
        for sym in market_symbols():
            yield "NSE", sym, load_market(sym)
        return
    if args.csv_dir:
        for fn in sorted(os.listdir(args.csv_dir)):
            if fn.endswith(".csv"):
                sym = fn[:-4]
                yield "NSE", sym, load_csv(os.path.join(args.csv_dir, fn))
        return
    for y, (ex, sym) in INDICES.items():
        yield ex, sym, load_yf(y, args.years)
    for s in STOCKS:
        try:
            yield "NSE", s, load_yf(s + ".NS", args.years)
        except Exception as e:  # network or symbol problems: skip, keep going
            print("skip", s, e, file=sys.stderr)


TV_SYMBOL = {"M&M": "M_M", "BAJAJ-AUTO": "BAJAJ_AUTO"}
NAMES = {"marubozu": "Marubozu", "spinning-top": "Spinning top", "doji": "Doji", "hammer": "Hammer",
         "hanging-man": "Hanging man", "inverted-hammer": "Inverted hammer", "shooting-star": "Shooting star",
         "engulfing": "Engulfing", "piercing": "Piercing pattern", "dark-cloud": "Dark cloud cover",
         "harami": "Harami", "morning-star": "Morning star", "evening-star": "Evening star", "inside-bar": "Mother candle (inside bar)",
         "kicker": "Kicker"}
# Two-way patterns whose bullish and bearish versions have their own names.
DIR_NAMES = {"tweezer": ("Tweezer bottom", "Tweezer top"), "three-soldiers": ("Three white soldiers", "Three black crows"),
             "three-inside": ("Three inside up", "Three inside down"), "three-outside": ("Three outside up", "Three outside down"),
             "three-methods": ("Rising three methods", "Falling three methods")}


def tv(ex, sym):
    return ex + ":" + TV_SYMBOL.get(sym, sym)


def clean(cs, a, b, is_index):
    """Reject windows with broken data (a high below the body, flat no-trade bars, zero volume on a stock)."""
    for k in cs[a:b + 1]:
        if k["h"] < max(k["o"], k["c"]) - 1e-6 or k["l"] > min(k["o"], k["c"]) + 1e-6 or k["h"] == k["l"]:
            return False
        if not is_index and not k.get("v"):
            return False
    return True


def pct(a, b):
    return (b - a) / a * 100


def fmt(x):
    return "{:,.2f}".format(x)


def outcome(close0, after, d, stop=None, unit="sessions"):
    """What happened in the candles after the pattern. Returns (session the stop was first hit or None, sentence)."""
    n = len(after)
    short = " (only %d %s of data so far)" % (n, unit) if n < AFTER else ""
    closes = "close %+.1f%% after %d %s" % (pct(close0, after[min(n, 10) - 1]["c"]), min(n, 10), unit)
    if n > 10:
        closes += " and %+.1f%% after %d" % (pct(close0, after[-1]["c"]), n)
    if d in ("bullish", "bearish") and stop is not None:
        bull = d == "bullish"
        hits = [j + 1 for j, c in enumerate(after) if (c["l"] < stop if bull else c["h"] > stop)]
        first = hits[0] if hits else None
        ext = [c["h"] if bull else c["l"] for c in after]
        upto = (first - 1) if first else n  # best move BEFORE the stop was hit
        if upto:
            best_j = max(range(upto), key=lambda j: ext[j] if bull else -ext[j])
            best = "Best move%s %+.1f%% (%s %d)" % (" before that" if first else "", pct(close0, ext[best_j]), unit[:-1], best_j + 1)
        else:
            best = "Stopped out straight away"
        what = "Stop loss (%s at %s) " % ("low" if bull else "high", fmt(stop))
        if first is None:
            what += "held for all %d %s%s." % (n, unit, short)
        elif first <= JUDGE:
            what += "was HIT on %s %d." % (unit[:-1], first)
        else:
            what += "held for %d %s, then was hit on %s %d." % (first - 1, unit, unit[:-1], first)
        return first, "%s %s; %s." % (what, best, closes)
    hi = max(c["h"] for c in after)
    lo = min(c["l"] for c in after)
    return None, "Over the next %d %s%s: high %+.1f%%, low %+.1f%%; %s." % (n, unit, short, pct(close0, hi), pct(close0, lo), closes)


def trend_move(cs, start):
    n = P.RULES["TREND_LEN"]
    return pct(cs[start - n]["c"], cs[start - 1]["c"])


def describe(topic, hit, cs, conf):
    """Plain-English note, a kind (textbook / imperfect / failed) and a quality score."""
    i0, i1 = hit["start"], hit.get("breakout", hit["end"])
    k = cs[hit["end"]]
    d = hit["dir"]
    s, imperfect, score = [], [], 0.0
    name = DIR_NAMES[topic][0 if d == "bullish" else 1] if topic in DIR_NAMES else NAMES[topic]
    if topic in ("engulfing", "harami", "marubozu", "inside-bar", "kicker"):
        name = d.capitalize() + " " + name[0].lower() + name[1:]
    if hit.get("cross"):
        name += " (harami cross)"
    tm = trend_move(cs, i0)
    if abs(tm) >= P.RULES["TREND_PCT"]:
        s.append("%s after a %s of %.1f%% over the previous %d sessions." % (name, "fall" if tm < 0 else "rise", abs(tm), P.RULES["TREND_LEN"]))
        score += min(abs(tm), 15) / 5
    else:
        s.append("%s (no clear prior trend; Varsity does not require one for a marubozu)." % name if topic == "marubozu" else name + ".")

    b = P.body(k)
    if topic in ("hammer", "hanging-man"):
        r = P.lower(k) / b if b else 99
        s.append("Lower shadow is %s the body%s." % ("%.1f×" % r if r < 99 else "many times", "" if P.upper(k) < 0.03 * P.rng(k) else ", with a small upper shadow"))
        score += min(r, 6) / 2
        if r < 2.5:
            imperfect.append("shadow only just passes the 2× rule")
        if P.upper(k) >= 0.10 * P.rng(k):
            imperfect.append("visible upper shadow")
        if topic == "hammer" and P.red(k):
            s.append("Red body: still valid; a green hammer is slightly stronger.")
        if topic == "hanging-man" and P.green(k):
            s.append("Green body: still valid; a red hanging man is slightly stronger.")
    if topic in ("shooting-star", "inverted-hammer"):
        r = P.upper(k) / b if b else 99
        s.append("Upper shadow is %s the body." % ("%.1f×" % r if r < 99 else "many times"))
        score += min(r, 6) / 2
        if r < 2.5:
            imperfect.append("shadow only just passes the 2× rule")
        if P.lower(k) >= 0.10 * P.rng(k):
            imperfect.append("visible lower shadow")
    if topic == "marubozu":
        rp = P.rng(k) / k["l"] * 100
        s.append("Range %.1f%% with almost no shadows." % rp)
        score += min(rp, 6)
    if topic in ("doji", "spinning-top"):
        s.append("Body is %.0f%% of the candle's range. It signals indecision only; the next candles decide the direction." % (b / P.rng(k) * 100))
        score += 3 - b / P.rng(k) * 10
    if "coverage" in hit:
        s.append("P2 closes %.0f%% into P1's body." % hit["coverage"])
        if hit["coverage"] < 60:
            imperfect.append("only just past the 50% mark")
    if topic == "engulfing":
        p1, p2 = cs[i0], cs[hit["end"]]
        ratio = P.body(p2) / max(P.body(p1), 1e-9)
        s.append("P2's body is %.1f× P1's body." % ratio)
        score += min(ratio, 3) / 2
        if P.body(p1) < 0.5 * P.avg_body(cs, i0):
            imperfect.append("P1 is a very small candle, so the engulfing says less than usual")
            score -= 2
        if not (p2["h"] >= p1["h"] and p2["l"] <= p1["l"]):
            imperfect.append("P2 engulfs P1's body but not its shadows (still valid)")
    if hit.get("version") == "nison":
        s.append("P3 closes past P1's midpoint but not past P1's open: counts under Nison's rule, not Varsity's stricter one.")
        imperfect.append("Nison version")
    if topic in ("morning-star", "evening-star"):
        p1, p2 = cs[i0], cs[i0 + 1]
        gapped = (max(p2["o"], p2["c"]) < p1["c"]) if d == "bullish" else (min(p2["o"], p2["c"]) > p1["c"])
        if not gapped:
            s.append("No gap between P1 and the star: common on daily NSE charts.")
            imperfect.append("no gap")
    if topic == "tweezer":
        p1, p2 = cs[i0], cs[hit["end"]]
        key = "h" if d == "bearish" else "l"
        s.append("Matching %s: %s and %s (%.2f%% apart)." % ("highs" if key == "h" else "lows", fmt(p1[key]), fmt(p2[key]), abs(p1[key] - p2[key]) / p2["c"] * 100))
        if hit.get("classic"):
            s.append("Classic look: P1 %s, P2 %s." % ("green" if d == "bearish" else "red", "red" if d == "bearish" else "green"))
            score += 1
        else:
            imperfect.append("both candles the same colour (allowed, but the classic tweezer has opposite colours)")
    if topic == "three-soldiers":
        bodies = [P.body(c) for c in cs[i0:hit["end"] + 1]]
        s.append("Bodies %s; each opened inside the previous body and closed near its %s." % (
            ", ".join("%.1f%%" % (b / cs[i0]["c"] * 100) for b in bodies), "high" if d == "bullish" else "low"))
        score += min(sum(bodies) / cs[i0]["c"] * 100, 9) / 3
        if bodies[2] < 0.6 * bodies[1]:
            imperfect.append("the third body is much smaller (Nison's 'stalled' warning)")
        if hit.get("base"):
            s.append("Came off a flat base at the lows rather than after a full 5% fall.")
            imperfect.append("no clear prior downtrend, only a base")
    if topic == "three-inside":
        if hit.get("strong"):
            s.append("P3 closed beyond P1's open: the whole first candle has been reversed.")
            score += 1.5
        else:
            s.append("P3 closed beyond P2's close (the rule) but not beyond P1's open.")
            imperfect.append("P3 did not reach P1's open")
    if topic == "three-outside":
        p1, p2 = cs[i0], cs[i0 + 1]
        s.append("P2's body is %.1f× P1's body; P3 closed further %s." % (P.body(p2) / max(P.body(p1), 1e-9), "up" if d == "bullish" else "down"))
        score += min(P.body(p2) / max(P.body(p1), 1e-9), 3) / 2
        if P.body(p1) < 0.5 * P.avg_body(cs, i0):
            imperfect.append("P1 is a very small candle")
    if topic == "kicker":
        p1, p2 = cs[i0], cs[hit["end"]]
        s.append("P2 opened %.1f%% %s P1's open and never filled the gap%s." % (
            abs(p2["o"] - p1["o"]) / p1["o"] * 100, "above" if d == "bullish" else "below",
            ", gapping past P1's whole range" if hit.get("fullgap") else ""))
        score += 2
    if topic == "three-methods":
        s.append("%d small candles held inside the first candle's range, then a close beyond its close." % hit["n"])
        if hit["n"] != 3:
            imperfect.append("%d small candles, not the classic 3" % hit["n"])
        else:
            score += 1
    if topic == "inside-bar":
        n_in = hit["end"] - hit["start"]
        s.append("%d inside candle%s, then a close %s the mother candle." % (n_in, "s" if n_in > 1 else "", "above" if d == "bullish" else "below"))

    vol_ok = None
    if k.get("v"):
        avgv = P.avg([c.get("v", 0) for c in cs[max(0, i1 - 10):i1]])
        if avgv > 0:
            vol_ok = cs[i1]["v"] >= avgv
            s.append("Volume %s the 10-day average." % ("above" if vol_ok else "below"))
            score += 1 if vol_ok else 0
            if not vol_ok and topic not in ("doji", "spinning-top", "hammer", "hanging-man", "shooting-star", "inverted-hammer"):
                imperfect.append("low volume")

    failed = False
    if conf is True:
        s.append("The next candle confirmed it.")
        score += 1
    elif conf is False:
        s.append("The next candle did NOT confirm it.")
        failed = True
    after = cs[i1 + 1:i1 + 1 + AFTER]
    if after:
        stop_hit, sentence = outcome(cs[i1]["c"], after, d, hit.get("stop"))
        s.append(sentence)
        if stop_hit and stop_hit <= JUDGE:
            failed = True
    if failed:
        kind = "failed"
    elif imperfect:
        kind = "imperfect"
        s.append("Imperfect: " + "; ".join(imperfect) + ".")
    else:
        kind = "textbook"
    return " ".join(s), kind, score


def scan(args):
    found = defaultdict(list)
    series = []
    for ex, sym, cs in universe(args):
        if len(cs) < BEFORE + AFTER + 5:
            continue
        series.append((ex, sym, cs))
        if args.only and args.only != "candles":
            continue
        print("scanning", sym, len(cs), "candles", file=sys.stderr)
        is_index = sym in ("NIFTY", "BANKNIFTY")
        for topic, det in P.DETECTORS.items():
            if args.topics and topic not in args.topics:
                continue
            variants = [({}, "textbook")]
            if topic in ("morning-star", "evening-star"):
                variants = [({}, "textbook"), ({"strict": False}, "imperfect"), ({"need_gaps": False}, "imperfect"),
                            ({"strict": False, "need_gaps": False}, "imperfect")]
            for i in range(BEFORE, len(cs) - AFTER):
                hit = None
                for opts in variants:
                    hit = det(cs, i, **opts[0])
                    if hit:
                        break
                if not hit:
                    continue
                a, b = i - BEFORE, i + AFTER
                if not clean(cs, a, b, is_index):
                    continue
                conf = P.confirmation(cs, hit)
                note, kind, score = describe(topic, hit, cs, conf)
                found[topic].append({
                    "symbol": sym, "exchange": ex, "tv": tv(ex, sym), "timeframe": "1D", "date": cs[hit["end"]]["t"],
                    "kind": kind, "verified": False, "note": note,
                    "patternStart": hit["start"] - a, "patternEnd": hit.get("breakout", hit["end"]) - a,
                    "score": score,
                    "candles": [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))]
                                for c in cs[a:b + 1]],
                })
    if args.from_market and not args.only == "charts":
        fill_hourly(args, found)
    return found, series


# Rare on daily NSE charts: also look on the bundled hourly charts (prior trend 2% instead of 5%, as in the practice data).
HOURLY_FILL = {"kicker"}


def fill_hourly(args, found):
    for topic in HOURLY_FILL:
        if (args.topics and topic not in args.topics) or len(found.get(topic, [])) >= args.per_pattern:
            continue
        det = P.DETECTORS[topic]
        saved = P.RULES["TREND_PCT"]
        P.RULES["TREND_PCT"] = 2.0
        try:
            for sym in market_symbols():
                is_index = sym in ("NIFTY", "BANKNIFTY")
                cs = load_market(sym, "1h")
                for i in range(BEFORE, len(cs) - AFTER):
                    hit = det(cs, i)
                    if not hit:
                        continue
                    a, b = i - BEFORE, i + AFTER
                    if not clean(cs, a, b, is_index):
                        continue
                    conf = P.confirmation(cs, hit)
                    note, kind, score = describe(topic, hit, cs, conf)
                    note = note.replace("session", "candle").replace("10-day average", "10-candle average")
                    found[topic].append({
                        "symbol": sym, "exchange": "NSE", "tv": tv("NSE", sym), "timeframe": "1H", "date": cs[hit["end"]]["t"],
                        "kind": kind, "verified": False, "note": note + " (Hourly chart.)",
                        "patternStart": hit["start"] - a, "patternEnd": hit.get("breakout", hit["end"]) - a,
                        "score": score - 1,  # daily examples first
                        "candles": [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))]
                                    for c in cs[a:b + 1]],
                    })
        finally:
            P.RULES["TREND_PCT"] = saved


def pick(hits, n, mix=(0.55, 0.25, 0.2)):
    """Best-scoring examples, spread across symbols and years.
    About 55% textbook, 25% imperfect, 20% failed; at most 2 per symbol and 3 per calendar year."""
    want = {"textbook": max(1, round(n * mix[0])), "imperfect": max(1, round(n * mix[1])), "failed": max(1, round(n * mix[2]))}
    hits = sorted(hits, key=lambda e: e["score"], reverse=True)
    out, per_sym, per_year, per_kind = [], defaultdict(int), defaultdict(int), defaultdict(int)
    per_month = defaultdict(int)
    used_dates = set()

    def ok(e, cap_year):
        return (per_sym[e["symbol"]] < 2 and per_year[e["date"][:4]] < cap_year and e not in out
                and per_month[e["date"][:7]] < (1 if cap_year <= 3 else 2)
                and (e["symbol"], e["date"]) not in used_dates)

    def add(e):
        out.append(e)
        per_sym[e["symbol"]] += 1
        per_year[e["date"][:4]] += 1
        per_kind[e["kind"]] += 1
        per_month[e["date"][:7]] += 1
        used_dates.add((e["symbol"], e["date"]))

    for kind in ("textbook", "imperfect", "failed"):
        for e in hits:
            if per_kind[kind] >= want[kind] or len(out) >= n:
                break
            if e["kind"] == kind and ok(e, 3):
                add(e)
    for cap in (3, 5, 99):  # top up if a kind had too few, textbook first
        for kind in ("textbook", "imperfect", "failed"):
            for e in hits:
                if len(out) >= n:
                    break
                if e["kind"] == kind and ok(e, cap):
                    add(e)
    order = {"textbook": 0, "imperfect": 1, "failed": 2}
    out.sort(key=lambda e: (order[e["kind"]], -e["score"]))
    for e in out:
        e.pop("score", None)
    return out


def load_existing():
    if not os.path.exists(OUT):
        return {}
    txt = open(OUT).read()
    start = txt.find("window.MP_EXAMPLES = ")
    if start < 0:
        return {}
    body = txt[start + len("window.MP_EXAMPLES = "):].strip().rstrip(";")
    try:
        return json.loads(body)
    except ValueError:
        return {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-pattern", type=int, default=15)
    ap.add_argument("--years", type=int, default=5)
    ap.add_argument("--csv-dir")
    ap.add_argument("--only", choices=["candles", "charts"], help="refresh only one group; the other is kept as it is")
    ap.add_argument("--topics", nargs="*", help="refresh only these topic ids; every other topic is kept as it is")
    ap.add_argument("--from-market", action="store_true", help="use the bundled data/market price files instead of downloading")
    args = ap.parse_args()

    found, series = scan(args)
    old = load_existing()
    result = dict(old)
    topics = []
    if args.only != "charts":
        topics += list(P.DETECTORS)
    if args.only != "candles":
        import chart_finders as CF
        found.update(CF.scan(series))
        topics += list(CF.TOPICS)
    if args.topics:
        topics = [t for t in topics if t in args.topics]
    for topic in topics:
        keep = [e for e in old.get(topic, []) if e.get("verified")]
        keys = {(e["symbol"], e["date"]) for e in keep}
        fresh = [e for e in pick(found.get(topic, []), args.per_pattern + len(keep)) if (e["symbol"], e["date"]) not in keys]
        result[topic] = keep + fresh[:max(0, args.per_pattern - len(keep))]
        print("%-16s %3d found, %2d kept verified, %2d written" % (topic, len(found.get(topic, [])), len(keep), len(result[topic])), file=sys.stderr)

    header = open(OUT).read().split("window.MP_EXAMPLES")[0] if os.path.exists(OUT) else ""
    with open(OUT, "w") as f:
        f.write(header + "window.MP_EXAMPLES = " + json.dumps(result, separators=(",", ":")) + ";\n")
    print("wrote", OUT, file=sys.stderr)


if __name__ == "__main__":
    main()

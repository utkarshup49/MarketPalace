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

BEFORE, AFTER = 25, 8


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


def universe(args):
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
         "harami": "Harami", "morning-star": "Morning star", "evening-star": "Evening star", "inside-bar": "Mother candle (inside bar)"}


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


def trend_move(cs, start):
    n = P.RULES["TREND_LEN"]
    return pct(cs[start - n]["c"], cs[start - 1]["c"])


def describe(topic, hit, cs, conf):
    """Plain-English note, a kind (textbook / imperfect / failed) and a quality score."""
    i0, i1 = hit["start"], hit.get("breakout", hit["end"])
    k = cs[hit["end"]]
    d = hit["dir"]
    s, imperfect, score = [], [], 0.0
    name = NAMES[topic]
    if topic == "engulfing" or topic == "harami" or topic == "marubozu" or topic == "inside-bar":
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
    if "stop" in hit and d in ("bullish", "bearish") and after:
        hit_stop = any(c["l"] < hit["stop"] for c in after) if d == "bullish" else any(c["h"] > hit["stop"] for c in after)
        mv = pct(cs[i1]["c"], after[-1]["c"])
        s.append("Stop loss (%s at %s) %s in the next %d sessions; close moved %+.1f%% over them." % (
            "low" if d == "bullish" else "high", fmt(hit["stop"]), "was HIT" if hit_stop else "held", len(after), mv))
        if hit_stop:
            failed = True
    elif after:
        s.append("Close moved %+.1f%% over the next %d sessions." % (pct(cs[i1]["c"], after[-1]["c"]), len(after)))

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
    return found, series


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

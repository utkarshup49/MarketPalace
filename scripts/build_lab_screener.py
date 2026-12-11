"""Lab screener: the "research picks" shown at labpicks.html (Lab section).

Same stocks, data and liquidity rule as the main screener (scripts/build_screener.py, which this
script only imports from and never changes), but the lists use the rules that held up in the
technical-only study in the Lab's Research tab (scripts/research/, lab.html#research):

  Buy points (6)                                   Sell points (5)
    trend   close above 50 and 200-day averages,     down   50-day average below the 200-day
            50 above 200                              far    25%+ below the 52-week high
    mom     up 25%+ over 60 sessions                  rally  up 10%+ over 20 sessions
    near    within 15% of the 52-week high, made      rsi    RSI(14) above 60
            in the last 30 sessions                   volm   volume 1.2x the 20-day average or more
    quiet   up less than 1.5% over 5 sessions
    lowvol  volume below its 20-day average
    atr     ATR(14) between 3% and 5% of the price

  Lists (daily chart only: the study was on daily candles, 15 sessions ahead)
    buyRest     strong stock, resting          5+ of 6 buy points
    buyBounce   bounce at support               in the main screener's support zone, 4+ buy points
    buyBreak    breakout                        closed above resistance, 5+ buy points
    sellFade    relief rally in a broken stock  4+ of 5 sell points
    sellBounce  rejected at resistance          in the resistance zone, 4+ sell points
    sellBreak   breakdown                       closed below support, 3+ sell points
  Entry = last close, stop 3 ATR away, target 4 ATR away, out after 15 sessions: the exits that did
  best in the study. Top 10 per list by points, then 3-month gain (buy) / 20-day rally (sell).

Writes data/labscreener/: picks.js (MP.labPicks), scan.js (MP.labScan: research points of every liquid
stock, for the scanner tabs), history.json, days/<date>.js + days/index.js (one month).

Usage:
    python scripts/build_lab_screener.py [--cache DIR] [--backfill N] [--live DIR]
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone, date, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_screener as S  # noqa: E402  (read only: nothing in it is changed)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "labscreener")
DAYS = os.path.join(OUT, "days")
KEEP_DAYS = 23
TOP = 10
HOLD = 15            # sessions a pick is followed
STOP_ATR, TGT_ATR = 3.0, 4.0
BUY_PTS = ["trend", "mom", "near", "quiet", "lowvol", "atr"]
SELL_PTS = ["down", "far", "rally", "rsi", "volm"]
LISTS = [  # key, side, zone kind (None = no zone needed), min points
    ("buyRest", 1, None, 5), ("buyBounce", 1, "bounce", 4), ("buyBreak", 1, "breakout", 5),
    ("sellFade", -1, None, 4), ("sellBounce", -1, "bounce", 4), ("sellBreak", -1, "breakout", 3)]


def facts(cs, ind):
    """Research facts on the last candle (nothing after it)."""
    i = len(cs) - 1
    cl = ind["cl"]
    c = cl[i]
    s50, s200 = ind["s50"][i], ind["s200"][i]
    hi = [x["h"] for x in cs[i - 249:i + 1]]
    h52 = max(hi)
    dd = len(hi) - 1 - max(k for k, v in enumerate(hi) if v == h52)
    va = sum(x["v"] for x in cs[i - 20:i]) / 20
    A = S.atr(cs, i)
    return {"c": c, "r60": c / cl[i - 60] - 1, "r20": c / cl[i - 20] - 1, "r5": c / cl[i - 5] - 1, "p52h": c / h52 - 1, "dd52": dd, "h52": h52,
            "volx": cs[i]["v"] / va if va > 0 else 0, "atrp": A / c, "atr": A, "rsi": ind["rsi"][i], "s50": s50, "s200": s200}


def points(f):
    up = f["s50"] is not None and f["s200"] is not None and f["c"] > f["s50"] and f["c"] > f["s200"] and f["s50"] > f["s200"]
    b = {
        "trend": (up, "Close %.2f, 50-day %.2f, 200-day %.2f%s" % (f["c"], f["s50"] or 0, f["s200"] or 0, ": uptrend" if up else "")),
        "mom": (f["r60"] > 0.25, "%+.1f%% over the last 60 sessions (wants +25%%)" % (f["r60"] * 100)),
        "near": (f["p52h"] > -0.15 and f["dd52"] < 30, "%.1f%% below the 52-week high %.2f, made %d sessions ago (wants within 15%%, under 30 sessions)" % (-f["p52h"] * 100, f["h52"], f["dd52"])),
        "quiet": (f["r5"] < 0.015, "%+.1f%% over the last 5 sessions (wants under +1.5%%)" % (f["r5"] * 100)),
        "lowvol": (f["volx"] < 1.0, "Volume %.2fx the 20-day average (wants below 1x)" % f["volx"]),
        "atr": (0.03 <= f["atrp"] <= 0.05, "ATR(14) %.1f%% of the price (wants 3%% to 5%%)" % (f["atrp"] * 100)),
    }
    dn = f["s50"] is not None and f["s200"] is not None and f["s50"] < f["s200"]
    s = {
        "down": (dn, "50-day %.2f %s the 200-day %.2f" % (f["s50"] or 0, "below" if dn else "above", f["s200"] or 0)),
        "far": (f["p52h"] < -0.25, "%.1f%% below the 52-week high %.2f (wants 25%%+)" % (-f["p52h"] * 100, f["h52"])),
        "rally": (f["r20"] > 0.10, "%+.1f%% over the last 20 sessions (wants +10%%)" % (f["r20"] * 100)),
        "rsi": (f["rsi"] is not None and f["rsi"] > 60, "RSI(14) %.0f (wants above 60)" % (f["rsi"] or 0)),
        "volm": (f["volx"] >= 1.2, "Volume %.2fx the 20-day average (wants 1.2x or more)" % f["volx"]),
    }
    return b, s


def liquid_cut(cs, as_of):
    cs = S.cut(cs, as_of)
    if not cs or not S.liquid(cs, as_of):
        return None, 0
    return cs, sum(c["c"] * c["v"] for c in cs[-20:]) / 20


def scan_day(series, as_of):
    """All liquid stocks on as_of: research points, zones and list candidates."""
    cands = {k[0]: [] for k in LISTS}
    sc = []
    for sym, (name, tier, cs0) in series.items():
        cs, turn = liquid_cut(cs0, as_of)
        if not cs:
            continue
        cs = cs[-320:]
        ind = S.indicators(cs, "d")
        if ind["sig"][-1] is None or ind["rsi"][-1] is None or ind["s200"][-1] is None:
            continue
        try:
            f = facts(cs, ind)
        except (ZeroDivisionError, ValueError, IndexError):
            continue
        b, s = points(f)
        bs, ss = sum(1 for v in b.values() if v[0]), sum(1 for v in s.values() if v[0])
        sc.append([sym, bs, "".join("1" if b[p][0] else "0" for p in BUY_PTS), ss, "".join("1" if s[p][0] else "0" for p in SELL_PTS)])
        for key, side, kind, mn in LISTS:
            P, order = (b, BUY_PTS) if side > 0 else (s, SELL_PTS)
            n = bs if side > 0 else ss
            if n < mn:
                continue
            zone = None
            if kind:
                try:
                    zone = S.score(cs, side, kind, "d", ind)
                except (ZeroDivisionError, TypeError, IndexError):
                    zone = None
                if not zone:
                    continue
            c, A = f["c"], f["atr"]
            stop, target = c - side * STOP_ATR * A, c + side * TGT_ATR * A
            why = [P[p][1] for p in order]
            if zone:
                why = [zone["why"]["zone"]] + why
            r = {"sym": sym, "name": name.replace(" Ltd", "").replace(" Limited", ""), "tier": tier, "turn": round(turn / 1e7, 1),
                 "score": n, "max": len(order), "pass": ([ "zone"] if zone else []) + [p for p in order if P[p][0]], "why": why,
                 "entry": round(c, 2), "stop": round(stop, 2), "target": round(target, 2), "rr": round(TGT_ATR / STOP_ATR, 2),
                 "level": round(zone["level"], 2) if zone else (round(f["h52"], 2) if side > 0 else None),
                 "rsi": round(f["rsi"], 1), "atr": round(A, 2), "risk": round(STOP_ATR * A / c * 100, 2),
                 "r60": round(f["r60"] * 100, 1), "r20": round(f["r20"] * 100, 1), "p52h": round(f["p52h"] * 100, 1),
                 "sp": [round(x["c"], 2) for x in cs[-60:]]}
            cands[key].append(r)
    picks = {}
    for key, side, kind, mn in LISTS:
        lst = cands[key]
        lst.sort(key=lambda r: (-r["score"], -(r["r60"] if side > 0 else r["r20"]), -r["turn"]))
        picks[key] = lst[:TOP]
    print("%s: %d liquid; %s" % (as_of, len(sc), {k: len(v) for k, v in picks.items()}), file=sys.stderr)
    return {"d": picks}, sc


# ---------------------------------------------------------------- track record
def grade(pick, cs):
    k = next((j for j, c in enumerate(cs) if c["t"] == pick["asOf"]), None)
    if k is None:
        return None
    long, e, s, t = pick["side"] > 0, pick["entry"], pick["stop"], pick["target"]
    risk = abs(e - s)
    res = {"state": "open", "n": 0}
    for j in range(k + 1, min(len(cs), k + 1 + HOLD)):
        x = cs[j]
        res["n"] = j - k
        if (x["l"] <= s) if long else (x["h"] >= s):
            px = x["o"] if (x["o"] < s if long else x["o"] > s) else s
            res.update(state="stop", exit=round(px, 2), on=x["t"], r=round(((px - e) if long else (e - px)) / risk, 2))
            return res
        if (x["h"] >= t) if long else (x["l"] <= t):
            res.update(state="target", exit=round(t, 2), on=x["t"], r=round(abs(t - e) / risk, 2))
            return res
    last = cs[min(len(cs) - 1, k + HOLD)]
    res.update(state="open" if res["n"] < HOLD else "time", exit=round(last["c"], 2), on=last["t"],
               r=round(((last["c"] - e) if long else (e - last["c"])) / risk, 2) if risk else 0)
    return res


def add_history(hist, picks, as_of):
    hist = [h for h in hist if h["asOf"] != as_of]
    for key, side, kind, mn in LISTS:
        for r in picks["d"][key]:
            hist.append({"asOf": as_of, "sym": r["sym"], "side": side, "list": key, "score": r["score"], "entry": r["entry"], "stop": r["stop"], "target": r["target"]})
    cutoff = (date.fromisoformat(as_of) - timedelta(days=150)).isoformat()
    return [h for h in hist if h["asOf"] >= cutoff]


def dedupe(hist):
    """A stock staying on a list for days counts once a week."""
    out, last = [], {}
    for h in sorted(hist, key=lambda h: h["asOf"]):
        k = (h["list"], h["sym"])
        if k in last and (date.fromisoformat(h["asOf"]) - date.fromisoformat(last[k])).days < 7:
            continue
        last[k] = h["asOf"]
        out.append(h)
    return out


def summarize(track):
    out = {}
    for h in track:
        x = out.setdefault(h["list"], {"n": 0, "tg": 0, "st": 0, "tm": 0, "open": 0, "sumR": 0.0, "closed": 0})
        x["n"] += 1
        x[{"target": "tg", "stop": "st", "time": "tm", "open": "open"}[h["state"]]] += 1
        if h["state"] != "open":
            x["closed"] += 1
            x["sumR"] += h["r"]
    for x in out.values():
        x["avgR"] = round(x["sumR"] / x["closed"], 2) if x["closed"] else None
        del x["sumR"]
    return out


# ---------------------------------------------------------------- files
def js(path, var, obj, note, key=None):
    """Write MP.<var> = obj (or MP.<var>[key] = obj); skip if only 'built' changed."""
    if os.path.exists(path):
        txt = open(path).read()
        try:
            old = json.loads(txt[txt.index("= {") + 2:txt.rindex("}") + 1])
            if {k: v for k, v in old.items() if k != "built"} == json.loads(json.dumps({k: v for k, v in obj.items() if k != "built"})):
                return
        except ValueError:
            pass
    with open(path, "w") as fh:
        fh.write("/* %s Generated by scripts/build_lab_screener.py. Do not edit. */\n" % note)
        if key:
            fh.write("MP.%s = MP.%s || {}; MP.%s[%s] = %s;\n" % (var, var, var, json.dumps(key), json.dumps(obj, separators=(",", ":"), ensure_ascii=False)))
        else:
            fh.write("MP.%s = %s;\n" % (var, json.dumps(obj, separators=(",", ":"), ensure_ascii=False)))


def archive_day(as_of, built, picks, sc):
    os.makedirs(DAYS, exist_ok=True)
    js(os.path.join(DAYS, as_of + ".js"), "labDays", {"asOf": as_of, "built": built, "d": picks["d"], "sc": sc},
       "Lab research picks after the %s close." % as_of, key=as_of)


def write_day_index():
    files = sorted(f[:-3] for f in os.listdir(DAYS) if re.match(r"\d{4}-\d\d-\d\d\.js$", f))
    for old in files[:-KEEP_DAYS]:
        os.remove(os.path.join(DAYS, old + ".js"))
    with open(os.path.join(DAYS, "index.js"), "w") as fh:
        fh.write("/* Days with saved Lab research picks (newest last). Generated by scripts/build_lab_screener.py. */\n")
        fh.write("MP.labDayList = %s;\n" % json.dumps(files[-KEEP_DAYS:]))


def load_series(args):
    """Same download and clean-up as build_screener.main (closed candles only, newest session complete)."""
    syms = S.load_symbols()
    if args.limit:
        syms = syms[:args.limit]
    tickers = [s[0] + ".NS" for s in syms]
    data = S.download_all(tickers, args.cache)
    recent = S.download_all(tickers, args.cache, start=None, name="recent", period="5d")
    for t, rows in recent.items():
        have = {r[0]: r for r in data.get(t, [])}
        have.update({r[0]: r for r in rows})
        data[t] = sorted(have.values())
    if args.live:
        hourly = S.download_all(tickers, args.cache, name="hourly", period="5d", interval="60m")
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
            have.update({d: tuple(x) for d, x in days.items()})
            data[t] = sorted(have.values())
    ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    if ist.weekday() < 5 and (ist.hour, ist.minute) < (15, 50) and not args.live:
        today = ist.strftime("%Y-%m-%d")
        data = {t: [r for r in rows if r[0] != today] for t, rows in data.items()}
    series = {}
    for sym, name, tier in syms:
        rows = data.get(sym + ".NS")
        if rows and len(rows) >= 30:
            series[sym] = (name, tier, S.candles(rows))
    if len(series) < min(200, len(syms) // 2):
        sys.exit("Too few stocks downloaded (%d); not writing anything" % len(series))
    lasts = [v[2][-1]["t"] for v in series.values()]
    as_of = max(set(lasts), key=lasts.count)
    newer = [d for d in set(lasts) if d > as_of and lasts.count(d) >= 0.1 * len(lasts)]
    if newer:
        sys.exit("Yahoo has %s for only part of the market; not writing anything (a later run will)." % max(newer))
    return series, as_of, ist


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--backfill", type=int, help="also pick on the N sessions before the last one")
    ap.add_argument("--live", metavar="DIR", help="provisional picks on today's forming candle, as JSON in DIR")
    args = ap.parse_args()
    series, as_of, ist = load_series(args)
    built = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    liquid = sum(1 for v in series.values() if liquid_cut(v[2], as_of)[0])
    meta = {"asOf": as_of, "built": built, "scanned": len(series), "liquid": liquid,
            "rules": {"minPrice": S.MIN_PRICE, "minTurnoverCr": S.MIN_TURNOVER / 1e7, "top": TOP, "hold": HOLD, "stopAtr": STOP_ATR, "tgtAtr": TGT_ATR,
                      "min": {k[0]: k[3] for k in LISTS}}}
    picks, sc = scan_day(series, as_of)
    if args.live:
        os.makedirs(args.live, exist_ok=True)
        for name, obj in (("picks", dict(meta, live=1, d=picks["d"])), ("scan", {"asOf": as_of, "built": built, "live": 1, "rows": sc})):
            with open(os.path.join(args.live, name + ".json"), "w") as fh:
                json.dump(obj, fh, separators=(",", ":"), ensure_ascii=False)
        print("live", as_of, ist.strftime("%H:%M IST"), file=sys.stderr)
        return
    os.makedirs(OUT, exist_ok=True)
    hpath = os.path.join(OUT, "history.json")
    hist = json.load(open(hpath)) if os.path.exists(hpath) else []
    hist = [h for h in hist if h["asOf"] <= as_of]
    if args.backfill:
        ref = series.get("RELIANCE") or next(iter(series.values()))
        days = [c["t"] for c in ref[2] if c["t"] < as_of][-args.backfill:]
        for d in days:
            pk, s2 = scan_day(series, d)
            hist = add_history(hist, pk, d)
            if d in days[-(KEEP_DAYS - 1):]:
                archive_day(d, "backfill", pk, s2)
    hist = add_history(hist, picks, as_of)
    track = []
    for h in dedupe(hist):
        if h["asOf"] == as_of or h["sym"] not in series:
            continue
        g = grade(h, series[h["sym"]][2])
        if g:
            track.append(dict(h, **g))
    summary = summarize(track)
    since = min((h["asOf"] for h in track), default=None)
    track.sort(key=lambda h: h["asOf"], reverse=True)
    js(os.path.join(OUT, "picks.js"), "labPicks", dict(meta, d=picks["d"], track=track[:60], trackSum=summary, trackSince=since),
       "Lab research picks (rules from the Lab's Research tab) and how earlier picks did.")
    js(os.path.join(OUT, "scan.js"), "labScan", {"asOf": as_of, "built": built, "cols": ["sym", "bs", "bp", "ss", "sp"], "rows": sc},
       "Research points of every liquid NSE stock (buy points of 6, sell points of 5).")
    archive_day(as_of, built, picks, sc)
    write_day_index()
    with open(hpath, "w") as fh:
        json.dump(hist, fh, separators=(",", ":"))
        fh.write("\n")
    print("as of", as_of, file=sys.stderr)


if __name__ == "__main__":
    main()

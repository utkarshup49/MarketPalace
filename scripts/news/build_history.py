"""Past news events and how the stocks moved after them, for the News page's history panel.

  python scripts/news/build_history.py --state DIR [--news DIR2] [--start 2021-01-01] [--max-days N]

DIR is a checkout of the 'news-hist' branch (may be empty); DIR2 a checkout of 'news-data' (optional: its day
archive adds the live feed's own stories to the history). Steps:
  1. NSE filings, one request per calendar day, from the last day fetched (state in DIR/raw/nse.json).
  2. Theme news (farm loan waivers, crude spikes, ...) from Google News date-range searches, half a year at a time
     (state in DIR/raw/themes.json; finished half-years are not searched again).
  3. Daily prices (split and dividend adjusted) from Yahoo for every liquid stock and the Nifty 50.
  4. For every event: event day, gap at open, day 1 / day 3 / day 5 change from the close before, the same for
     the Nifty, and the 5-day run-up before the news. Written to DIR/hist/kinds/<kind>.json, DIR/hist/themes.json
     and DIR/hist/index.json.
Event day: news before 09:15 IST counts on that day (the 9:15 trade); news during market hours counts on that day
but the day's change includes the hours before the news (mode "intraday"); news after 15:30 or on a holiday counts
on the next session. Google's old articles often carry only a date (mode "date").
"""
import argparse
import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(__file__))
import rules as R          # noqa: E402
import sources as S        # noqa: E402
import build_news as N     # noqa: E402

KEEP_NSE = {"order_win", "acquisition", "penalty", "exit", "rating", "fundraise", "buyback", "bonus_split", "results",
            "results_good", "results_bad", "default", "raid", "capacity", "fda_bad", "fda_good", "incident",
            "guidance_cut", "guidance_up", "block_deal", "spurt"}
KEEP_NEWS = {"fda_bad", "fda_good", "raid", "penalty", "order_win", "results_good", "results_bad", "guidance_cut",
             "guidance_up", "downgrade", "upgrade", "block_deal", "pledge", "stake_buy", "acquisition", "exit",
             "fundraise", "buyback", "bonus_split", "incident", "default", "big_down", "big_up"}


def read_json(p, default):
    try:
        return json.load(open(p))
    except Exception:
        return default


# ---------------------------------------------------------------- 1. NSE filings
def nse_kind(f):
    kind = R.NSE_DESC.get(f["desc"])
    text = f["text"] + " " + f["sum"]
    if kind is None:
        k = R.kind_of(text)
        return k if k in ("fda_bad", "fda_good", "raid", "penalty", "incident", "default", "order_win",
                          "guidance_cut", "guidance_up", "block_deal") else None
    if kind == "exit" and not re.search(r"\b(ceo|cfo|chief|managing director|md|chairman|whole[- ]time)\b", text, re.I):
        return None
    if kind == "bonus_split" and not re.search(r"\b(bonus|split|sub-division)\b", text, re.I):
        return None
    if kind == "results":
        if f["desc"] != "Financial Result Updates":
            return None
        k = R.kind_of(f["sum"])
        return k if k in ("results_good", "results_bad") else "results"
    if kind == "board":
        return "results" if re.search(r"financial results?|quarterly results?|audited|unaudited", text, re.I) else None
    if kind == "rating":
        if re.search(r"downgrad", text, re.I):
            return "rating_down"
        if re.search(r"upgrad", text, re.I):
            return "rating_up"
        return None
    return kind if kind in KEEP_NSE else None


def fetch_nse(state_dir, universe, start, max_days):
    p = os.path.join(state_dir, "raw", "nse.json")
    st = read_json(p, {"last": None, "events": []})
    day = date.fromisoformat(st["last"]) + timedelta(days=1) if st["last"] else start
    today = datetime.now(S.IST).date()
    n, fails = 0, 0
    while day < today and n < max_days:
        got = S.nse_filings(day)
        if got is None:
            fails += 1
            if fails >= 5:
                print("NSE keeps failing; stopping at", day, file=sys.stderr)
                break
            time.sleep(10)
            continue
        fails = 0
        for f in got:
            if f["sym"] not in universe:
                continue
            k = nse_kind(f)
            if k:
                txt = (f["sum"] or f["text"]).replace(" has informed the Exchange", "")
                st["events"].append([f["ts"], f["sym"], k, txt[:160], f["link"]])
        st["last"] = day.isoformat()
        day += timedelta(days=1)
        n += 1
        if n % 50 == 0:
            print("NSE days fetched %d, at %s, events %d" % (n, day, len(st["events"])), file=sys.stderr)
            save(p, st)
        time.sleep(0.4)
    save(p, st)
    return st["events"]


def save(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


# ---------------------------------------------------------------- 2. theme news from Google
def halves(start):
    d = date(start.year, 1 if start.month <= 6 else 7, 1)
    today = datetime.now(S.IST).date()
    while d <= today:
        e = date(d.year, 7, 1) if d.month == 1 else date(d.year + 1, 1, 1)
        yield d, e
        d = e


def fetch_themes(state_dir, start):
    p = os.path.join(state_dir, "raw", "themes.json")
    st = read_json(p, {"done": [], "arts": []})
    done = set(st["done"])
    seen = {a[3] for a in st["arts"]}
    today = datetime.now(S.IST).date()
    for th, qs in N.THEME_Q.items():
        rx = re.compile(next(t["rx"] for t in R.THEMES if t["id"] == th), re.I)
        for a, b in halves(start):
            key = "%s|%s" % (th, a)
            if key in done:
                continue
            for q in qs:
                for art in S.google('%s after:%s before:%s' % (q, a - timedelta(days=1), b)):
                    if art["title"] in seen or not rx.search(art["title"]):
                        continue
                    seen.add(art["title"])
                    st["arts"].append([th, art["ts"], art["src"], art["title"], art["link"]])
            if b <= today:
                done.add(key)
        st["done"] = sorted(done)
        save(p, st)
        print("theme %s: %d articles so far" % (th, len(st["arts"])), file=sys.stderr)
    return st["arts"]


# ---------------------------------------------------------------- 3. prices
def download(tickers, start, cache):
    path = os.path.join(cache, "hist_prices.json")
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < 20 * 3600:
        return json.load(open(path))
    import yfinance as yf
    out = {}
    for b in range(0, len(tickers), 150):
        part = tickers[b:b + 150]
        for attempt in range(3):
            try:
                df = yf.download(part, start=start, auto_adjust=True, group_by="ticker", threads=True, progress=False)
                break
            except Exception as ex:
                print("retry", b, ex, file=sys.stderr)
                time.sleep(15 * (attempt + 1))
        else:
            continue
        for t in part:
            try:
                d = df[t] if len(part) > 1 else df
            except KeyError:
                continue
            rows = []
            for ts, r in d.iterrows():
                o, c = r["Open"], r["Close"]
                if o != o or c != c or c <= 0 or o <= 0:
                    continue
                rows.append([ts.strftime("%Y-%m-%d"), round(float(o), 4), round(float(c), 4)])
            if rows:
                out[t] = rows
        print("prices %d/%d" % (min(b + 150, len(tickers)), len(tickers)), file=sys.stderr)
        time.sleep(1)
    os.makedirs(cache, exist_ok=True)
    json.dump(out, open(path, "w"))
    return out


# ---------------------------------------------------------------- 4. moves
class Prices:
    def __init__(self, rows):
        self.days = [r[0] for r in rows]
        self.o = [r[1] for r in rows]
        self.c = [r[2] for r in rows]
        self.ix = {d: i for i, d in enumerate(self.days)}

    def first_on_or_after(self, d):
        import bisect
        i = bisect.bisect_left(self.days, d)
        return i if i < len(self.days) else None


def event_day(ts, date_only, cal):
    """(index into calendar, mode) of the session the news first hits."""
    t = datetime.fromtimestamp(ts, S.IST)
    d = t.strftime("%Y-%m-%d")
    i = cal.first_on_or_after(d)
    if i is None:
        return None, None
    if date_only:
        return i, "date"
    if cal.days[i] != d:          # holiday or weekend: next session, before the open
        return i, "pre"
    hm = t.hour * 60 + t.minute
    if hm < 9 * 60 + 15:
        return i, "pre"
    if hm < 15 * 60 + 30:
        return i, "intraday"
    return (i + 1 if i + 1 < len(cal.days) else None), "post"


def pct(a, b):
    return round((a / b - 1) * 1000) if a and b else None   # tenths of a percent


def moves(p, day, nifty):
    """[gap, d1, d3, d5, n1, n3, n5, pre5] in tenths of a percent, or None."""
    i = p.ix.get(day)
    if i is None or i < 6:
        return None
    k = nifty.ix.get(day)
    base, nb = p.c[i - 1], (nifty.c[k - 1] if k else None)
    def c(j):
        return p.c[i + j] if i + j < len(p.c) else None
    def nc(j):
        return nifty.c[k + j] if k is not None and k + j < len(nifty.c) else None
    return [pct(p.o[i], base), pct(c(0), base), pct(c(2), base), pct(c(4), base),
            pct(nc(0), nb), pct(nc(2), nb), pct(nc(4), nb), pct(base, p.c[i - 6])]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--news", help="checkout of the news-data branch (adds the live feed's stories)")
    ap.add_argument("--start", default="2021-01-01")
    ap.add_argument("--max-days", type=int, default=4000, help="most NSE days to fetch this run")
    ap.add_argument("--skip-fetch", action="store_true")
    ap.add_argument("--cache", default="/tmp/news-hist-cache")
    args = ap.parse_args()
    start = date.fromisoformat(args.start)
    universe = N.load_universe()

    if args.skip_fetch:
        nse = read_json(os.path.join(args.state, "raw", "nse.json"), {"events": []})["events"]
        themes = read_json(os.path.join(args.state, "raw", "themes.json"), {"arts": []})["arts"]
    else:
        themes = fetch_themes(args.state, start)
        nse = fetch_nse(args.state, universe, start, args.max_days)

    # live-feed stories (kept forever once seen here)
    livep = os.path.join(args.state, "raw", "live.json")
    live = read_json(livep, {})
    if args.news and os.path.isdir(os.path.join(args.news, "days")):
        for f in os.listdir(os.path.join(args.news, "days")):
            if not f.endswith(".json") or f == "index.json":
                continue
            for s in read_json(os.path.join(args.news, "days", f), {"stories": []})["stories"]:
                if s["kind"] in KEEP_NEWS and s["syms"] and not s.get("nse"):
                    live[s["id"]] = [s["t"], s["syms"][0], s["kind"], s["h"][:160], (s["links"] or [{}])[0].get("u", ""), s["themes"]]
        save(livep, live)

    tickers = [s + ".NS" for s in universe] + ["^NSEI"]
    px = download(tickers, (start - timedelta(days=20)).isoformat(), args.cache)
    if "^NSEI" not in px:
        sys.exit("No Nifty prices from Yahoo")
    nifty = Prices(px["^NSEI"])
    prices = {s: Prices(px[s + ".NS"]) for s in universe if s + ".NS" in px}

    # company events: NSE filings + live stories
    by_kind = {}
    for ts, sym, kind, txt, link in nse:
        add_event(by_kind, prices, nifty, ts, sym, kind, txt, link, "nse", False)
    for sid, (ts, sym, kind, txt, link, _th) in live.items():
        add_event(by_kind, prices, nifty, ts, sym, kind, txt, link, "news", False)

    # theme events: cluster articles of one theme within 4 days into one event
    tev = []
    for th in sorted({a[0] for a in themes}):
        arts = sorted([a for a in themes if a[0] == th], key=lambda a: a[1])
        cur = None
        for a in arts:
            if cur and a[1] - cur["ts"] <= 4 * 86400:
                cur["n"] += 1
                if len(cur["more"]) < 2:
                    cur["more"].append([a[2], a[3], a[4]])
                cur["text"] += " " + a[3]
                continue
            cur = {"theme": th, "ts": a[1], "src": a[2], "h": a[3], "link": a[4], "n": 1, "more": [], "text": a[3]}
            tev.append(cur)
    for sid, (ts, sym, kind, txt, link, ths) in live.items():
        for th in ths or []:
            if not any(e["theme"] == th and abs(e["ts"] - ts) <= 4 * 86400 for e in tev):
                tev.append({"theme": th, "ts": ts, "src": "", "h": txt, "link": link, "n": 1, "more": [], "text": txt, "live": 1})
    themes_out = []
    for e in sorted(tev, key=lambda e: e["ts"]):
        date_only = datetime.fromtimestamp(e["ts"], timezone.utc).strftime("%M:%S") == "00:00" and not e.get("live")
        i, mode = event_day(e["ts"], date_only, nifty)
        if i is None:
            continue
        day = nifty.days[i]
        mv = {}
        for sym, d, why in R.theme_stocks(e["theme"], e["text"], universe):
            if sym in prices:
                m = moves(prices[sym], day, nifty)
                if m:
                    mv[sym] = m[:4] + [m[7]]
        if not mv:
            continue
        k = nifty.ix[day]
        nm = [pct(nifty.c[k + j], nifty.c[k - 1]) if k + j < len(nifty.c) else None for j in (0, 2, 4)]
        themes_out.append({"th": e["theme"], "day": day, "mode": mode, "h": e["h"], "src": e["src"], "u": e["link"],
                           "n": e["n"], "more": e["more"], "mv": mv, "nifty": nm})

    out = os.path.join(args.state, "hist")
    cols = ["day", "sym", "mode", "gap", "d1", "d3", "d5", "n1", "n3", "n5", "pre", "text", "link", "src"]
    counts = {}
    for kind, rows in by_kind.items():
        rows.sort(key=lambda r: r[0])
        counts[kind] = len(rows)
        save(os.path.join(out, "kinds", kind + ".json"), {"kind": kind, "cols": cols, "rows": rows})
    save(os.path.join(out, "themes.json"), {"events": themes_out})
    save(os.path.join(out, "index.json"), {
        "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "from": args.start, "to": nifty.days[-1],
        "kinds": counts, "themes": {th: sum(1 for e in themes_out if e["th"] == th) for th in N.THEME_Q}})
    print("kinds:", counts, file=sys.stderr)
    print("theme events:", len(themes_out), file=sys.stderr)


def add_event(by_kind, prices, nifty, ts, sym, kind, txt, link, src, date_only):
    p = prices.get(sym)
    if not p:
        return
    i, mode = event_day(ts, date_only, nifty)
    if i is None:
        return
    day = nifty.days[i]
    m = moves(p, day, nifty)
    if not m or m[1] is None:
        return
    rows = by_kind.setdefault(kind, [])
    for pre, short in (("https://nsearchives.nseindia.com/corporate/", "c:"), ("https://nsearchives.nseindia.in/corporate/", "i:")):
        if link.startswith(pre):
            link = short + link[len(pre):]
    rows.append([day, sym, mode] + m + [txt[:120], link, src])


if __name__ == "__main__":
    main()

"""News feed for the News page (news.html): stories tagged with the NSE stocks they affect.

  python scripts/news/build_news.py --state DIR [--full]

DIR is a checkout of the 'news-data' branch (may be empty). The script adds new articles to DIR/articles.json
(last 4 days), regroups them into stories and writes:
  DIR/latest.json            stories of the last 4 days, newest first
  DIR/days/YYYY-MM-DD.json   stories by IST day (kept 30 days), DIR/days/index.json lists them
  DIR/universe.json          liquid stocks: name, tier (0 Nifty 50, 1 Nifty 500, 2 other liquid), industry, groups
Sources: publisher RSS feeds, Google News searches (themes and big movers; --full adds one search per stock)
and NSE filings. Tagging is rule-based (scripts/news/rules.py). No AI.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(__file__))
import rules as R    # noqa: E402
import sources as S  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
KEEP_HOURS = 96
KEEP_DAYS = 30

# Google News searches run every time: policy themes and stocks making big moves.
THEME_Q = {
    "farm_relief": ['"loan waiver" farmers', '"relief package" farmers banks', 'farm loan waiver bank shares'],
    "rbi_cut": ['RBI repo rate cut'], "rbi_hike": ['RBI repo rate hike'], "rbi_curbs": ['RBI curbs lenders'],
    "mfi_stress": ['microfinance stress shares'], "crude_up": ['crude oil prices surge India'],
    "crude_down": ['crude oil prices fall India'], "windfall": ['windfall tax crude'],
    "rupee_weak": ['rupee record low'], "us_tariff": ['US tariff India exports shares'], "h1b": ['H-1B visa IT stocks'],
    "us_pharma": ['pharma tariff US India stocks'], "gold_up": ['gold price record India'],
    "cig_tax": ['cigarette tax ITC'], "sugar_policy": ['sugar export ethanol price policy'],
    "rice_policy": ['rice export policy India'], "fert_subsidy": ['fertiliser subsidy'],
    "monsoon_weak": ['monsoon deficient IMD'], "defence_orders": ['defence ministry orders DAC approval'],
    "border_tension": ['India Pakistan tension markets'], "rail_capex": ['railway orders stocks'],
    "steel_duty": ['steel safeguard duty'], "china_stimulus": ['metal prices China stimulus stocks'],
    "telecom_tariff": ['telecom tariff hike Jio Airtel'], "fno_curbs": ['SEBI F&O rules'],
    "gst_cut": ['GST rate cut stocks'], "pli": ['PLI scheme electronics'], "solar_policy": ['solar policy stocks'],
    "gaming_ban": ['online gaming tax ban'], "psu_disinvest": ['government OFS stake sale PSU'],
}
MOVER_Q = ['shares plunge OR tumble OR crash OR slump', 'shares surge OR soar OR zoom OR skyrocket',
           '"lower circuit" shares', '"upper circuit" shares', 'shares fall after', 'shares jump after',
           'stock in focus NSE', 'block deal shares', 'USFDA warning letter OR observations', 'bags order worth shares']

# How much a kind of news usually matters (feed ranking and the "market-moving" filter).
WEIGHT = {"fda_bad": 5, "fda_good": 4, "raid": 5, "penalty": 4, "order_win": 3, "results_good": 4, "results_bad": 4,
          "results": 2, "guidance_cut": 5, "guidance_up": 4, "downgrade": 3, "upgrade": 3, "block_deal": 4,
          "pledge": 3, "stake_buy": 3, "acquisition": 3, "exit": 4, "fundraise": 2, "buyback": 3, "bonus_split": 2,
          "incident": 4, "deal": 1, "capacity": 1, "default": 5, "listing": 1, "big_down": 3, "big_up": 3,
          "rating": 2, "board": 1, "material": 2, "spurt": 2, "tips": 0, "other": 0}


def load_universe():
    t = open(os.path.join(ROOT, "data", "screener", "scan.js")).read()
    rows = json.loads(t[t.index("{"):t.rindex("}") + 1])["rows"]
    ind = {}
    p = os.path.join(ROOT, "data", "news", "industry.json")
    if os.path.exists(p):
        ind = json.load(open(p))
    groups = {}
    for g, syms in R.GROUPS.items():
        for s in syms:
            groups.setdefault(s, []).append(g)
    return {r["sym"]: {"name": r["name"], "tier": r["tier"], "ind": (ind.get(r["sym"]) or [None, None])[1],
                       "groups": groups.get(r["sym"], [])} for r in rows}


def read_json(p, default):
    try:
        return json.load(open(p))
    except Exception:
        return default


def write_json(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def art_id(a):
    return hashlib.sha1((a.get("link") or a["title"]).encode()).hexdigest()[:12]


def best_alias(sym, name):
    a = R.ALIASES.get(sym)
    return a[0] if a and len(a[0]) > 3 else R._clean(name)


def collect(universe, full, since_ts):
    arts = []
    for src, url in S.FEEDS:
        got = S.feed(src, url)
        print("feed %-18s %3d" % (src, len(got)), file=sys.stderr)
        arts += [dict(a, via="feed") for a in got]
    for th, qs in THEME_Q.items():
        for q in qs:
            arts += [dict(a, via="theme:" + th) for a in S.google(q + " when:2d")]
    for q in MOVER_Q:
        arts += [dict(a, via="movers") for a in S.google(q + " when:1d")]
    print("google themes+movers done, %d articles" % len(arts), file=sys.stderr)
    if full:
        t0 = time.time()
        for i, (sym, u) in enumerate(sorted(universe.items(), key=lambda kv: kv[1]["tier"])):
            got = S.google('"%s" when:1d' % best_alias(sym, u["name"]), pace=0.9)
            arts += [dict(a, via="stock:" + sym) for a in got]
            if i % 100 == 0:
                print("stock searches %d/%d %.0fs" % (i, len(universe), time.time() - t0), file=sys.stderr)
    return [a for a in arts if a["ts"] >= since_ts]


def filings(universe, now):
    """NSE filings of today and yesterday that are about a liquid stock and not routine."""
    today = now.astimezone(S.IST).date()
    got = S.nse_filings(today - timedelta(days=1), today) or []
    out = []
    for f in got:
        if f["sym"] not in universe:
            continue
        kind = R.NSE_DESC.get(f["desc"])
        text = f["text"] + " " + f["sum"]
        if kind is None:  # generic categories: keep only when the text names something that moves prices
            k = R.kind_of(text)
            if k in ("fda_bad", "fda_good", "raid", "penalty", "incident", "default", "order_win", "guidance_cut",
                     "guidance_up", "block_deal", "acquisition"):
                kind = k
            else:
                continue
        if kind in ("exit",) and not re.search(r"\b(ceo|cfo|chief|managing director|md|chairman|whole[- ]time)\b", text, re.I):
            continue
        if kind == "bonus_split" and not re.search(r"\b(bonus|split|sub-division|special dividend)\b", text, re.I):
            continue
        if kind == "results" and f["desc"] == "Financial Result Updates":
            k = R.kind_of(f["sum"])
            kind = k if k in ("results_good", "results_bad") else "results"
        body = re.sub(r"^.{0,80}? has (informed|intimated) the Exchange (about|regarding|that) ", "", f["sum"] or f["text"]).strip()
        first = re.split(r"(?<=[a-z0-9\)])\. ", body)[0][:150]
        title = "%s: %s" % (universe[f["sym"]]["name"], first if len(first) > 25 else f["desc"])
        out.append({"title": title, "link": f["link"], "src": "NSE filing", "ts": f["ts"],
                    "desc": (f["sum"] or f["text"])[:700], "via": "nse", "sym": f["sym"], "kind": kind})
    return out


INDIA = re.compile(r"india|indian|\brbi\b|sebi|nifty|sensex|dalal|\bcentre\b|union (govt|government|cabinet)|govt|government|"
                   r"ministry|modi|sitharaman|goyal|₹|\brs\.? ?\d|crore|lakh|kharif|rabi|monsoon|imd|gst|"
                   r"maharashtra|punjab|telangana|andhra|karnataka|tamil|kerala|bengal|gujarat|rajasthan|pradesh|bihar|"
                   r"odisha|haryana|jharkhand|assam|delhi|mumbai|psu|nse|bse|jio|airtel|vodafone idea", re.I)

STOP = set("a an the of to in on for and or with as at by from is are be after before amid over its it this that "
           "shares share stock stocks rs crore cr lakh pc per cent percent says say said report".split())


def words(t):
    return {w for w in re.findall(r"[a-z0-9]+", t.lower()) if w not in STOP and len(w) > 2}


def tag(a, matcher, universe):
    title = a["title"]
    if a["via"] == "nse":
        syms, kind, themes = [a["sym"]], a["kind"], R.themes_in(a["desc"])[:2] if a["kind"] == "material" else []
    else:
        syms = matcher.find(title)
        if a["via"].startswith("stock:") and not syms:
            return None  # the per-stock search matched the body only: too loose
        kind = R.kind_of(title)
        themes = R.themes_in(title) if INDIA.search(title) or syms else []
    if not syms and not themes:
        return None
    if not syms and not INDIA.search(title):
        return None  # theme news with no company: keep only if it is about India (Google mixes in world news)
    return dict(a, syms=syms, kind=kind, themes=themes)


def cluster(arts):
    """Groups articles about the same event: same main stock (or theme), similar headline, within 36 hours.
    Each new headline is compared with the first few headlines of a story (not their union, so stories don't drift)."""
    arts.sort(key=lambda a: a["ts"])
    stories = []
    for a in arts:
        key = a["syms"][0] if a["syms"] else "theme:" + a["themes"][0]
        w = words(a["title"])
        best = None
        for s in reversed(stories[-600:]):
            if s["key"] != key or a["ts"] - s["ts"] > 36 * 3600:
                continue
            if a["via"] == "nse" and any(x["via"] == "nse" for x in s["arts"]):
                continue  # two filings are two events
            sim = max(len(w & r) / max(1, min(len(w), len(r))) for r in s["reps"])
            same_kind = a["kind"] == s["kind"] and a["kind"] not in ("other", "tips", "big_up", "big_down")
            if sim >= 0.6 or (same_kind and sim >= 0.34) or (a["via"] == "nse" and same_kind and a["ts"] - s["ts"] < 24 * 3600):
                best = s
                break
        if best:
            best["arts"].append(a)
            if len(best["reps"]) < 4:
                best["reps"].append(w)
        else:
            stories.append({"key": key, "ts": a["ts"], "kind": a["kind"], "reps": [w], "arts": [a]})
    return stories


def story_json(s, universe):
    arts = s["arts"]
    first = arts[0]
    nse = [a for a in arts if a["via"] == "nse"]
    news = [a for a in arts if a["via"] != "nse"]
    lead = news[0] if news else first
    syms, themes, kinds = [], [], []
    for a in arts:
        syms += [x for x in a["syms"] if x not in syms]
        themes += [x for x in a["themes"] if x not in themes]
        kinds.append(a["kind"])
    kind = next((k for k in kinds if k not in ("other", "tips", "big_up", "big_down")), kinds[0])
    if "tips" in kinds and kind in ("other", "big_up", "big_down"):
        kind = "tips"
    text = " ".join(a["title"] for a in arts)
    affected = []
    for th in themes:
        for sym, d, why in R.theme_stocks(th, text, universe):
            if sym not in syms and all(sym != x[0] for x in affected):
                affected.append([sym, d, why])
    desc = max((a["desc"] for a in arts), key=len, default="")
    srcs, links = [], []
    for a in ([nse[0]] if nse else []) + sorted(news, key=lambda a: (a["src"] in [x["s"] for x in links], a["ts"])):
        if len(links) >= 3:
            break
        if a["src"] in srcs and len(news) > 3:
            continue
        srcs.append(a["src"])
        links.append({"u": a["link"], "s": a["src"], "t": a["ts"], "h": a["title"] if a["title"] != lead["title"] else ""})
    nsrc = len({a["src"] for a in arts})
    w = WEIGHT.get(kind, 0) + (3 if themes else 0) + min(3, nsrc - 1) + (1 if any(universe.get(x, {}).get("tier", 2) <= 1 for x in syms) else 0)
    return {
        "id": hashlib.sha1((first.get("link") or first["title"]).encode()).hexdigest()[:10],
        "t": first["ts"], "u": max(a["ts"] for a in arts), "h": lead["title"], "sum": desc[:420],
        "syms": syms[:6], "aff": affected[:30], "kind": kind, "themes": themes, "dir": R.kind_dir(kind),
        "links": links, "n": len(arts), "nsrc": nsrc, "w": w, "nse": bool(nse),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--full", action="store_true", help="also search Google News for every stock (about 20 minutes)")
    args = ap.parse_args()
    now = datetime.now(timezone.utc)
    universe = load_universe()
    matcher = R.Matcher({s: u["name"] for s, u in universe.items()})
    since = int(now.timestamp()) - KEEP_HOURS * 3600

    old = {a["id"]: a for a in read_json(os.path.join(args.state, "articles.json"), []) if a["ts"] >= since}
    new = collect(universe, args.full, since) + filings(universe, now)
    added = 0
    for a in new:
        a["id"] = art_id(a)
        if a["id"] not in old:
            old[a["id"]] = a
            added += 1
    arts = [t for t in (tag(a, matcher, universe) for a in old.values()) if t]  # re-tag all: rule fixes apply at once
    print("articles kept %d (new %d)" % (len(arts), added), file=sys.stderr)
    write_json(os.path.join(args.state, "articles.json"), list(old.values()))

    stories = [story_json(s, universe) for s in cluster([dict(a) for a in arts])]
    stories.sort(key=lambda s: -s["u"])
    built = now.strftime("%Y-%m-%dT%H:%MZ")
    write_json(os.path.join(args.state, "latest.json"), {"built": built, "full": args.full, "stories": stories})

    # day archive (IST days), merged so stories older than 4 days stay
    days_dir = os.path.join(args.state, "days")
    by_day = {}
    for s in stories:
        by_day.setdefault(datetime.fromtimestamp(s["t"], S.IST).strftime("%Y-%m-%d"), []).append(s)
    for d, ss in by_day.items():
        p = os.path.join(days_dir, d + ".json")
        prev = {x["id"]: x for x in read_json(p, {"stories": []})["stories"]}
        prev.update({x["id"]: x for x in ss})
        write_json(p, {"day": d, "stories": sorted(prev.values(), key=lambda x: -x["u"])})
    days = sorted((f[:-5] for f in os.listdir(days_dir) if re.match(r"\d{4}-\d\d-\d\d\.json$", f)), reverse=True)
    for d in days[KEEP_DAYS:]:
        os.remove(os.path.join(days_dir, d + ".json"))
    write_json(os.path.join(days_dir, "index.json"), {"days": days[:KEEP_DAYS], "built": built})

    inds = sorted({u["ind"] for u in universe.values() if u["ind"]})
    write_json(os.path.join(args.state, "universe.json"), {
        "built": built, "industries": inds, "groups": R.GROUP_NAMES,
        "themes": [{"id": t["id"], "name": t["name"], "note": t["note"], "hits": t["hits"]} for t in R.THEMES],
        "kinds": [{"id": k["id"], "name": k["name"], "dir": k["dir"]} for k in R.all_kinds()],
        "stocks": {s: [u["name"], u["tier"], inds.index(u["ind"]) if u["ind"] else -1, u["groups"]] for s, u in universe.items()},
    })
    print("stories %d, built %s" % (len(stories), built), file=sys.stderr)


if __name__ == "__main__":
    main()

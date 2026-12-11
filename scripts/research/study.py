"""Turn the research dataset into data/research/study.js for the Lab's Research tab."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)

import sys, json, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
df = load()
real = pd.read_pickle(WORK + '/real.pkl')
exits = pickle.load(open(WORK + '/exits.pkl', 'rb'))
r3 = lambda v: None if v is None or (isinstance(v, float) and np.isnan(v)) else round(float(v), 3)
PER = [("train", df.per == "train"), ("test", df.per == "test")] + [(str(y), df.yr == y) for y in sorted(df.yr.unique())]
alltest_days = df[df.per == "test"].d.nunique()

def stats(g, side, own=None, base=None):
    s = 1 if side == "L" else -1
    mv = s * g.f15 - COST
    o = {"n": int(len(g)), "up": r3((mv > 0).mean()), "mv": r3(100 * mv.mean()), "R": r3(g["R%s21" % side].mean()),
         "x": r3(g["R%s21x" % side].mean()), "tp": r3((g["T%s21" % side] == 1).mean()), "sl": r3((g["T%s21" % side] == -1).mean())}
    if own:
        R = g[own + "_R"].clip(-3, 10)
        o.update(oR=r3(R.mean()), otp=r3((g[own + "_T"] == 1).mean()), osl=r3((g[own + "_T"] == -1).mean()))
    return o

def baseline(days, side):
    g = df[df.d.isin(days)]
    return stats(g, side)

# ---------- 1. current lists
sig = {}
for key in LISTS:
    side = "L" if SIDE[key] > 0 else "S"
    p = dedupe(picks(df, key))
    sig[key] = {per: dict(stats(p[m.reindex(p.index)], side, key), base=baseline(p[m.reindex(p.index)].d.unique(), side)) for per, m in PER}
    sig[key]["perDay"] = r3(len(p) / df.d.nunique())

# real picks (last 3 months, daily lists)
rp = {}
for key, g in real.groupby("list"):
    rp[key] = {"n": int(len(g)), "n10": int(g.m10.notna().sum()), "up10": r3((g.m10.dropna() > 0).mean()), "m10": r3(100 * g.m10.mean()),
               "n15": int(g.m15.notna().sum()), "up15": r3((g.m15.dropna() > 0).mean()), "m15": r3(100 * g.m15.mean()),
               "tp": r3((g.st15.dropna() == 1).mean()), "sl": r3((g.st15.dropna() == -1).mean())}
realMeta = {"from": real.asOf.min(), "to": real.asOf.max()}

# ---------- 2. checklist points
pts = {}
for key in LISTS:
    side = "L" if SIDE[key] > 0 else "S"; Y = "R%s21x" % side
    e = df[df[key].notna()]
    o = {"n": int(len(e)), "pts": [], "score": {}}
    for k, p in enumerate(POINTS):
        if p == "zone": continue
        has = e[key + "_pts"].str[k] == "1"
        o["pts"].append([p, r3(has.mean())] + [r3(e[has & (e.per == per)][Y].mean()) for per in ("train", "test")] +
                        [r3(e[~has & (e.per == per)][Y].mean()) for per in ("train", "test")])
    for per in ("train", "test"):
        gg = e[e.per == per].groupby(key)
        o["score"][per] = {str(int(s)): [int(len(v)), r3(v[Y].mean())] for s, v in gg}
    pts[key] = o

# ---------- 3. factors (quintiles fixed on the train years)
FACT = [("r5", "1-week change", "pct"), ("r20", "1-month change", "pct"), ("r60", "3-month change", "pct"), ("r120", "6-month change", "pct"),
        ("r250", "1-year change", "pct"), ("p52h", "Distance below the 52-week high", "pct"), ("dd52", "Sessions since the 52-week high", "n"),
        ("rsi", "RSI(14)", "n"), ("ext20", "Distance from the 20-day average (in ATRs)", "n"), ("d1", "Last day's change", "pct"),
        ("volx", "Last day's volume vs 20-day average", "x"), ("clv", "Where the last close sits in the day's range (0 = low, 1 = high)", "n"),
        ("atrp", "Volatility: ATR(14) as % of price", "pct"), ("bbw", "Bollinger band width", "pct"), ("macd0", "MACD line (in ATRs)", "n")]
tr = df[df.per == "train"]; te = df[df.per == "test"]
fac = []
for f, nm, unit in FACT:
    q = tr[f].quantile([.2, .4, .6, .8]).values
    row = {"f": f, "name": nm, "unit": unit, "q": [r3(v) for v in q]}
    for per, g in (("train", tr), ("test", te)):
        k = np.digitize(g[f], q)
        a = g.groupby(k).agg(L=("RL21x", "mean"), S=("RS21x", "mean"), T=("TL21", lambda x: (x == 1).mean()))
        row[per] = {"L": [r3(v) for v in a.L], "S": [r3(v) for v in a.S], "T": [r3(v) for v in a.T]}
    fac.append(row)
BOOL = [("a200", "Close above the 200-day average"), ("s50gt200", "50-day average above the 200-day"), ("a50", "Close above the 50-day average"),
        ("hi52new", "Made a new 52-week high today"), ("nA200", "Nifty above its 200-day average")]
fb = []
for f, nm in BOOL:
    fb.append({"f": f, "name": nm, **{per: {"yes": [r3(g[g[f] == True].RL21.mean()), r3(g[g[f] == True].RL21x.mean())],
                                            "no": [r3(g[g[f] == False].RL21.mean()), r3(g[g[f] == False].RL21x.mean())]} for per, g in (("train", tr), ("test", te))}})

# ---------- 4. proposed checklists
L = [("trend", "Uptrend: close above the 50- and 200-day averages, and the 50 above the 200", df.a50 & df.a200 & df.s50gt200),
     ("mom", "Leader: up 25% or more over the last 3 months (60 sessions)", df.r60 > 0.25),
     ("near", "Near the top: within 15% of the 52-week high, and that high was made in the last 30 sessions", (df.p52h > -0.15) & (df.dd52 < 30)),
     ("pull", "Resting, not chasing: up less than 1.5% over the last 5 sessions, and today's volume below its 20-day average", (df.r5 < 0.015) & (df.volx < 1.0)),
     ("vol", "Normal volatility: ATR(14) between 3% and 5% of the price", df.atrp.between(0.03, 0.05))]
S = [("down", "Downtrend: 50-day average below the 200-day", ~df.s50gt200),
     ("far", "Broken stock: 25% or more below its 52-week high", df.p52h < -0.25),
     ("rally", "Sharp relief rally: up 10% or more over the last 20 sessions", df.r20 > 0.10),
     ("rsi", "Stretched: RSI(14) above 60", df.rsi > 60),
     ("volm", "Busy: today's volume at least 1.2x its 20-day average", df.volx > 1.2)]
def ck(rules, side):
    out = {"rules": [[k, t] for k, t, _ in rules], "steps": [], "loo": []}
    m = pd.Series(True, index=df.index)
    for k, t, v in rules:
        m &= v
        g = dedupe(df[m])
        out["steps"].append({"k": k, **{per: dict(stats(g[g.per == per], side), perDay=r3((m & (df.per == per)).sum() / df[df.per == per].d.nunique())) for per in ("train", "test")}})
    out["years"] = {str(y): stats(g[g.yr == y], side) for y in sorted(df.yr.unique())}
    out["base"] = {str(y): stats(df[df.yr == y], side) for y in sorted(df.yr.unique())}
    out["base"].update({per: stats(df[df.per == per], side) for per in ("train", "test")})
    for k, t, _ in rules:
        m2 = pd.Series(True, index=df.index)
        for j, _, v in rules:
            if j != k: m2 &= v
        g2 = dedupe(df[m2])
        out["loo"].append({"k": k, **{per: stats(g2[g2.per == per], side) for per in ("train", "test")}})
    # monthly excess for the chart (test + train)
    g = dedupe(df[m])
    mo = g.groupby(g.d.dt.to_period("M"))
    out["months"] = [[str(p), int(len(v)), r3(v["R%s21" % side].mean()), r3(v["R%s21x" % side].mean())] for p, v in mo]
    return out, m
newL, mL = ck(L, "L")
newS, mS = ck(S, "S")

# comparison table on the test years (and train)
cmp_ = []
def addcmp(name, g, side, kind):
    cmp_.append({"name": name, "kind": kind, "side": side, **{per: stats(g[g.per == per], side) for per in ("train", "test")}})
addcmp("New buy checklist", dedupe(df[mL]), "L", "new")
addcmp("New sell checklist", dedupe(df[mS]), "S", "new")
for key in LISTS:
    addcmp("Current: " + NAMES[key], dedupe(picks(df, key)), "L" if SIDE[key] > 0 else "S", "cur")
addcmp("Any liquid stock (buy)", df, "L", "base")
addcmp("Any liquid stock (sell)", df, "S", "base")

# exits grid
grid = [(s, t) for s in (1, 1.5, 2, 3) for t in (1, 2, 3, 4)] + [(3, 99)]
ex = {}
for nm, x in exits.items():
    ex[nm] = {per: [[s, t, r3(x[x.per == per][(s, t)].mean()), r3(x[x.per == per][("tp", s, t)].mean())] for s, t in grid] for per in ("train", "test")}

study = {
    "built": pd.Timestamp.now().strftime("%Y-%m-%d"),
    "meta": {"from": str(df.d.min().date()), "to": str(df.d.max().date()), "rows": int(len(df)), "stocks": int(df.sym.nunique()),
             "trainEnd": "2023-12-31", "testFrom": "2024-01-01", "horizon": 15, "cost": COST * 100,
             "perDay": r3(len(df) / df.d.nunique()), "trainDays": int(tr.d.nunique()), "testDays": int(te.d.nunique())},
    "signals": sig, "real": rp, "realMeta": realMeta, "points": pts, "factors": fac, "factorsBool": fb,
    "newL": newL, "newS": newS, "compare": cmp_, "exits": ex,
    "ml": {"L": {"x": 0.096, "R": -0.064, "tp": 0.315}, "S": {"x": 0.189, "R": 0.176, "tp": 0.360}},
    "wf": {"train": "2019-2021", "test": "2022-2023", "picked": ["50-day trend NOT up (20 below 50)", "narrow Bollinger bands", "ATR above 2.9%", "18%+ below the 52-week high", "MACD not far above signal"],
           "trainX": 0.132, "testX": -0.011},
}
import os
os.makedirs(ROOT + '/data/research', exist_ok=True)
with open(ROOT + '/data/research/study.js', 'w') as fh:
    fh.write("/* Screener research study (technical only). Generated by scripts/research/study.py. */\n")
    fh.write("window.MP = window.MP || {}; MP.research = %s;\n" % json.dumps(study, separators=(",", ":")))
print(os.path.getsize(ROOT + '/data/research/study.js'))
print(json.dumps(cmp_, indent=0)[:3000])

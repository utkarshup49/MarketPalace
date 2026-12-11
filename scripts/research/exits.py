# exits grid for: new long checklist, current buy lists, all stocks. Grid chosen on train, shown on test.
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)
import sys, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from build_dataset import bracket, atr_arr
df = load()
Lm = df.a50 & df.a200 & df.s50gt200 & (df.r60 > 0.25) & (df.p52h > -0.15) & (df.dd52 < 30) & (df.r5 < 0.015) & (df.volx < 1.0) & df.atrp.between(0.03, 0.05)
sets = {"new": df[Lm], "buyBreak": dedupe(picks(df, "buyBreak")), "buyBounce": dedupe(picks(df, "buyBounce")),
        "all": df.sample(40000, random_state=1)}
data = pickle.load(open(WORK + '/daily.pkl', 'rb'))
cache = {}
def arr(sym):
    if sym not in cache:
        d, A = data[sym + ".NS"]; o, h, l, c, v = A.T
        cache[sym] = ({x: k for k, x in enumerate(d)}, o, h, l, c, atr_arr(h, l, c))
    return cache[sym]
grid = [(s, t) for s in (1, 1.5, 2, 3) for t in (1, 2, 3, 4)] + [(3, 99)]
res = {}
for nm, g in sets.items():
    rows = []
    for _, r in g.iterrows():
        ix, o, h, l, c, at = arr(r.sym)
        i = ix[r.d.strftime("%Y-%m-%d")]; e = o[i+1]; A = at[i]
        out = {"per": r.per}
        for s, t in grid:
            R, st, _ = bracket(o, h, l, c, i, 1, e, e - s*A, e + t*A, 15)
            out[(s, t)] = (R * s * A - COST * e) / e * 100   # % return per trade
            out[("tp", s, t)] = st == 1
        rows.append(out)
    x = pd.DataFrame(rows)
    res[nm] = x
    print(nm, len(x))
    for per in ("train", "test"):
        y = x[x.per == per]
        print("  ", per, " ".join("%s/%s:%.2f%%(%d%%)" % (s, t, y[(s, t)].mean(), 100 * y[("tp", s, t)].mean()) for s, t in grid))
pickle.dump(res, open(WORK + '/exits.pkl', 'wb'))

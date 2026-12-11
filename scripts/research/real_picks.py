import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)
from datetime import datetime, timedelta, timezone
TODAY = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).strftime('%Y-%m-%d')   # today's candle may still be forming: left out
import sys, json, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from build_dataset import bracket
H = json.load(open(ROOT + '/data/screener/history.json'))
h = pd.DataFrame(H); print(h.shape, h.asOf.min(), h.asOf.max(), h.tf.value_counts().to_dict(), h.list.value_counts().to_dict())
data = pickle.load(open(WORK + '/daily.pkl', 'rb'))
rows = []
for r in H:
    if r["tf"] != "d": continue
    t = r["sym"] + ".NS"
    if t not in data: continue
    d, A = data[t]; d = list(d)
    if d[-1] >= TODAY: d = d[:-1]; A = A[:-1]
    if r["asOf"] not in d: continue
    i = d.index(r["asOf"]); o, hh, l, c, v = A.T
    s = r["side"]
    # adjusted prices: scale the pick's levels by adj/raw ratio on the pick day
    f = c[i] / r["entry"]
    n_after = len(c) - 1 - i
    out = dict(r, n=n_after)
    for N in (5, 10, 15):
        out["m%d" % N] = s * (c[i + N] / c[i] - 1) if n_after >= N else np.nan
    out["now"] = s * (c[-1] / c[i] - 1)
    R, st, dd = bracket(o, hh, l, c, i - 1, s, c[i], r["stop"] * f, r["target"] * f, 15) if n_after >= 1 else (np.nan, 0, 0)
    out["st15"] = st if n_after >= 15 else (st if st != 0 else np.nan)
    rows.append(out)
x = pd.DataFrame(rows)
x = x.sort_values(["sym", "list", "asOf"])
print(x.groupby("list").agg(n=("sym", "size"), m10=("m10", "mean"), up10=("m10", lambda s: (s.dropna() > 0).mean()), m15=("m15", "mean"),
      up15=("m15", lambda s: (s.dropna() > 0).mean()), tp=("st15", lambda s: (s.dropna() == 1).mean()), sl=("st15", lambda s: (s.dropna() == -1).mean())).round(3))
x.to_pickle(WORK + '/real.pkl')

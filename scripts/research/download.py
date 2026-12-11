import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)
import json, pickle, sys, time
import yfinance as yf
sys.path.insert(0, ROOT + '/scripts')
txt = open(ROOT + '/data/symbols/nse.js').read()
rows = json.loads(txt[txt.index("= [") + 2:txt.rindex("]") + 1])
tickers = [r[0] + ".NS" for r in rows] + ["^NSEI"]
out = {}
B = 100
for b in range(0, len(tickers), B):
    part = tickers[b:b+B]
    for a in range(3):
        try:
            df = yf.download(part, start="2018-01-01", end=None, interval="1d", auto_adjust=True,
                             group_by="ticker", threads=True, progress=False)
            break
        except Exception as e:
            print("retry", e, file=sys.stderr); time.sleep(10*(a+1))
    else:
        continue
    for t in part:
        try: d = df[t]
        except KeyError: continue
        d = d.dropna(subset=["Open","High","Low","Close"])
        d = d[d["Close"] > 0]
        if len(d):
            out[t] = (d.index.strftime("%Y-%m-%d").tolist(), d[["Open","High","Low","Close","Volume"]].to_numpy(dtype=float))
    print(b, len(out), file=sys.stderr, flush=True)
    time.sleep(1)
pickle.dump(out, open(WORK + '/daily.pkl', 'wb'))
print("done", len(out))

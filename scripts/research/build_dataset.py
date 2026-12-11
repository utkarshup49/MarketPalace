"""Build the research dataset: one row per liquid stock-day with features, forward outcomes and
the current screener's daily checklist result (all 4 setups). Nothing in a row's features uses
candles after that day. Outcomes use the next 15 sessions, entry at the NEXT day's open."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)
from datetime import datetime, timedelta, timezone
TODAY = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).strftime('%Y-%m-%d')   # today's candle may still be forming: left out

import pickle, sys, numpy as np
from multiprocessing import Pool
sys.path.insert(0, ROOT + '/scripts')
import build_screener as S

H = 15                      # horizon (sessions)
COST = 0.0025               # round-trip charges + slippage, fraction of price
WIN = 300                   # candles passed to the checklist (it looks back 250)
K = 5                       # daily pivot strength (as in the screener)

def sma(x, n):
    out = np.full(len(x), np.nan); c = np.cumsum(np.insert(x, 0, 0.0))
    out[n-1:] = (c[n:] - c[:-n]) / n; return out

def rolling_max(x, n):
    from numpy.lib.stride_tricks import sliding_window_view as sw
    out = np.full(len(x), np.nan)
    if len(x) >= n: out[n-1:] = sw(x, n).max(axis=1)
    return out

def rolling_min(x, n):
    return -rolling_max(-x, n)

def atr_arr(h, l, c, n=14):
    pc = np.insert(c[:-1], 0, c[0])
    tr = np.maximum(h - l, np.maximum(abs(h - pc), abs(l - pc)))
    return sma(tr, n)   # simple mean, as S.atr

def bracket(o, h, l, c, i, side, entry, stop, tgt, H):
    """Follow a trade from day i+1 (entry at its open) for H sessions. Returns (R, state, days)."""
    risk = abs(entry - stop)
    if risk <= 0: return np.nan, 0, 0
    n = len(c)
    for j in range(i + 1, min(n, i + 1 + H)):
        if side > 0:
            if (l[j] <= stop) if j > i + 1 else (min(o[j], l[j]) <= stop):
                px = min(o[j], stop) if j > i + 1 else min(o[j], stop)
                return (px - entry) / risk, -1, j - i
            if h[j] >= tgt:
                return (tgt - entry) / risk, 1, j - i
        else:
            if h[j] >= stop:
                px = max(o[j], stop)
                return (entry - px) / risk, -1, j - i
            if l[j] <= tgt:
                return (entry - tgt) / risk, 1, j - i
    j = min(n - 1, i + H)
    return ((c[j] - entry) if side > 0 else (entry - c[j])) / risk, 0, j - i

def work(args):
    sym, dates, A, nifty = args
    o, h, l, c, v = A.T
    n = len(c)
    if n < 300: return None
    # bad prints: a >45% one-day move in an adjusted series is usually a data error; skip the stock's rows near it
    rets = np.abs(np.diff(np.log(c)))
    bad = np.zeros(n, bool)
    for j in np.where(rets > 0.6)[0]: bad[max(0, j - 260):j + H + 2] = True
    turn = sma(c * v, 20)
    at = atr_arr(h, l, c)
    s20, s50, s200 = sma(c, 20), sma(c, 50), sma(c, 200)
    e9, e21 = S.ema(list(c), 9), S.ema(list(c), 21)
    rs = np.array([np.nan if x is None else x for x in S.rsi(list(c))])
    m, sg = S.macd(list(c))
    hi250 = rolling_max(h, 250); lo250 = rolling_min(l, 250)
    hi20 = rolling_max(h, 20); lo20 = rolling_min(l, 20)
    v20 = sma(v, 20)
    # Nifty aligned
    nf = np.array([nifty.get(d, np.nan) for d in dates])
    nf = np.where(np.isnan(nf), np.nan, nf)
    # pivots (k=5 both sides) on the full series: a pivot at g only uses g-5..g+5
    isH = np.zeros(n, bool); isL = np.zeros(n, bool)
    if n > 2 * K:
        hm = rolling_max(h, 2 * K + 1); lm = rolling_min(l, 2 * K + 1)
        for g in range(K, n - K):
            isH[g] = h[g] >= hm[g + K]; isL[g] = l[g] <= lm[g + K]
    cs_all = [{"t": dates[j], "o": o[j], "h": h[j], "l": l[j], "c": c[j], "v": v[j]} for j in range(n)]
    ind_all = {"cl": list(c), "rsi": [None if np.isnan(x) else float(x) for x in rs], "macd": m, "sig": sg, "e9": e9, "e21": e21,
               "s20": [None if np.isnan(x) else float(x) for x in s20], "s50": [None if np.isnan(x) else float(x) for x in s50],
               "s200": [None if np.isnan(x) else float(x) for x in s200]}
    rows = []
    for i in range(260, n - 1):
        if bad[i] or c[i] < 20 or not (turn[i] >= 5e7) or np.isnan(at[i]) or at[i] <= 0: continue
        if np.isnan(s200[i]) or sg[i] is None: continue
        r = {"sym": sym, "d": dates[i]}
        # ---- features (all up to day i)
        cl = c[i]
        r["rsi"] = rs[i]
        r["r5"] = cl / c[i-5] - 1; r["r20"] = cl / c[i-20] - 1; r["r60"] = cl / c[i-60] - 1; r["r120"] = cl / c[i-120] - 1; r["r250"] = cl / c[i-250] - 1
        r["nr60"] = (nf[i] / nf[i-60] - 1) if not np.isnan(nf[i]) and not np.isnan(nf[i-60]) else np.nan
        r["p52h"] = cl / hi250[i] - 1; r["p52l"] = cl / lo250[i] - 1
        r["a50"] = cl > s50[i]; r["a200"] = cl > s200[i]; r["s50u"] = s50[i] > s50[i-10]; r["s20gt50"] = s20[i] > s50[i]; r["s50gt200"] = s50[i] > s200[i]
        r["atrp"] = at[i] / cl
        r["ext20"] = (cl - s20[i]) / at[i]; r["ext50"] = (cl - s50[i]) / at[i]
        r["volx"] = v[i] / v20[i-1] if v20[i-1] > 0 else np.nan
        r["vol5"] = (v[i-4:i+1].mean() / v20[i-5]) if v20[i-5] > 0 else np.nan
        r["clv"] = (cl - l[i]) / (h[i] - l[i]) if h[i] > l[i] else 0.5
        r["brk20"] = 1 if cl > hi20[i-1] else (-1 if cl < lo20[i-1] else 0)
        r["gap"] = o[i] / c[i-1] - 1
        r["d1"] = cl / c[i-1] - 1
        r["macdx"] = (m[i] - sg[i]) / at[i]; r["macd0"] = m[i] / at[i]
        w20 = c[i-19:i+1]; r["bbw"] = 4 * w20.std() / w20.mean()
        r["hi52new"] = h[i] > hi250[i-1]
        r["dd52"] = int(i - (i - 249 + np.argmax(h[i-249:i+1])))   # sessions since the 52w high
        r["upd10"] = int((np.diff(c[i-10:i+1]) > 0).sum())
        r["turn"] = turn[i] / 1e7
        # ---- outcomes: entry at next open
        e = o[i+1]
        jH = min(n - 1, i + H)
        r["full"] = (i + H) <= n - 1
        r["f10"] = c[min(n-1, i+10)] / e - 1; r["f15"] = c[jH] / e - 1
        r["mfe"] = (h[i+1:jH+1].max() / e - 1); r["mae"] = (l[i+1:jH+1].min() / e - 1)
        A1 = at[i]
        for side, nm in ((1, "L"), (-1, "S")):
            for tm, sm, tag in ((2, 1, "21"), (1.5, 1.5, "11"), (3, 1.5, "32")):
                R, st, dd = bracket(o, h, l, c, i, side, e, e - side * sm * A1, e + side * tm * A1, H)
                r["R%s%s" % (nm, tag)] = R - COST * e / (sm * A1); r["T%s%s" % (nm, tag)] = st
        # ---- current checklist (daily), all four setups
        a0 = i - WIN + 1
        cs = cs_all[a0:i+1]
        ind = {k: vv[a0:i+1] for k, vv in ind_all.items()}
        S.pivots = lambda cs_, a, upto, k, _a0=a0: [x for g in range(max(a, k), upto - k + 1) for x in
                     ((("H", g, cs_[g]["h"]),) if isH[g + _a0] else ()) + ((("L", g, cs_[g]["l"]),) if isL[g + _a0] else ())]
        for (side, kind), key in zip(S.SETUPS, S.LISTS):
            try:
                sc = S.score(cs, side, kind, "d", ind)
            except (ZeroDivisionError, TypeError, IndexError):
                sc = None
            if not sc: continue
            pts = sc["pts"]
            r[key] = sc["score"]
            r[key + "_pts"] = "".join("1" if pts[p] else "0" for p in S.POINT_ORDER)
            r[key + "_rr"] = sc["rr"]
            # the screener's own stop and target, entry at next open, 15 sessions
            st_, tg_ = sc["stop"], sc["target"]
            ok = (st_ < e < tg_) if side > 0 else (tg_ < e < st_)
            if ok:
                R, stt, dd = bracket(o, h, l, c, i, side, e, st_, tg_, H)
                r[key + "_R"] = R - COST * e / abs(e - st_); r[key + "_T"] = stt
            else:
                r[key + "_R"] = np.nan; r[key + "_T"] = np.nan
        rows.append(r)
    return rows

if __name__ == "__main__":
    data = pickle.load(open(WORK + '/daily.pkl', 'rb'))
    nd, nA = data["^NSEI"]
    nifty = dict(zip(nd, nA[:, 3]))
    cut = lambda d, A: (d[:-1], A[:-1]) if d and d[-1] >= TODAY else (d, A)
    jobs = [(t[:-3],) + cut(d, A) + (nifty,) for t, (d, A) in data.items() if t != "^NSEI"]
    lim = int(sys.argv[1]) if len(sys.argv) > 1 else None
    if lim: jobs = jobs[:lim]
    import pandas as pd
    out = []
    with Pool(4) as p:
        for k, rows in enumerate(p.imap_unordered(work, jobs, chunksize=4)):
            if rows: out.extend(rows)
            if k % 100 == 0: print(k, len(out), file=sys.stderr, flush=True)
    df = pd.DataFrame(out)
    df.to_pickle(WORK + '/rows%s.pkl' % ("_test" if lim else ""))
    print(df.shape)

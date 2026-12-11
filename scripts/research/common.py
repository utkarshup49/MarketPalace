import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('RESEARCH_DIR', '/tmp/mp-research')   # big intermediate files (not committed)
os.makedirs(WORK, exist_ok=True)
import pickle, numpy as np, pandas as pd
LISTS = ["buyBounce", "buyBreak", "sellBounce", "sellBreak"]
SIDE = {"buyBounce": 1, "buyBreak": 1, "sellBounce": -1, "sellBreak": -1}
NAMES = {"buyBounce": "Buy: bounce at support", "buyBreak": "Buy: breakout", "sellBounce": "Sell: rejected at resistance", "sellBreak": "Sell: breakdown"}
POINTS = ["zone", "pattern", "trend", "volume", "rsi", "macd", "ema", "rr", "big"]
TRAIN_END = "2024-01-01"
COST = 0.0025

def load():
    """rows.pkl plus market context; cached as df.pkl."""
    if os.path.exists(WORK + '/df.pkl'):
        return pd.read_pickle(WORK + '/df.pkl')
    df = pd.read_pickle(WORK + '/rows.pkl')
    df = df[df.full].copy()
    df["d"] = pd.to_datetime(df.d)
    # market context per day
    d = pickle.load(open(WORK + '/daily.pkl', 'rb'))
    nd, nA = d["^NSEI"]
    n = pd.Series(nA[:, 3], index=pd.to_datetime(nd))
    mk = pd.DataFrame({"n": n, "n50": n.rolling(50).mean(), "n200": n.rolling(200).mean()})
    mk["nA50"] = mk.n > mk.n50; mk["nA200"] = mk.n > mk.n200
    mk["nr20"] = mk.n / mk.n.shift(20) - 1
    df = df.join(mk[["nA50", "nA200", "nr20"]], on="d")
    br = df.groupby("d").a50.mean().rename("breadth")
    df = df.join(br, on="d")
    df["yr"] = df.d.dt.year
    df["per"] = np.where(df.d < TRAIN_END, "train", "test")
    # same-day excess (cross-sectional): what a stock did beyond the average liquid stock that day
    for c in ["RL21", "RS21", "f15", "f10"]:
        df[c + "x"] = df[c] - df.groupby("d")[c].transform("mean")
    df.to_pickle(WORK + '/df.pkl')
    return df

def picks(df, key, top=10, min_score=5):
    """Replicate the screener's list: in zone, score >= 5, RSI point passes, top 10 per day by score, RR (capped 4), turnover."""
    p = df[df[key].notna()].copy()
    rsi_ok = p[key + "_pts"].str[4] == "1"
    p = p[(p[key] >= min_score) & rsi_ok]
    p["rrc"] = p[key + "_rr"].clip(upper=4)
    p = p.sort_values(["d", key, "rrc", "turn"], ascending=[True, False, False, False])
    p = p.groupby("d").head(top)
    return p

def dedupe(p, days=10):
    """Count a stock once if it stays in the same list for several days (first appearance only)."""
    p = p.sort_values(["sym", "d"])
    gap = p.groupby("sym").d.diff().dt.days
    return p[(gap.isna()) | (gap > days * 7 / 5)]

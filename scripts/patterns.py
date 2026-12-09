"""Rule-based candlestick pattern detectors.

The rules match what the site teaches (Varsity module 2 first, Nison where
Varsity is silent). Every tolerance lives in RULES so you can see and change it.

A candle is a dict with keys o, h, l, c (and optional v, t).
Each detector looks at the pattern ENDING at index i and returns a dict
with details if the pattern is present, else None.
"""

RULES = {
    # Prior trend: close-to-close move over the TREND_LEN candles before the pattern.
    # Varsity Q&A mentions 6-8 candles and roughly 5-12%; we use 8 candles and 5%.
    "TREND_LEN": 8,
    "TREND_PCT": 5.0,
    # Paper umbrella / shooting star: long shadow at least 2x body (Varsity ch.7).
    "SHADOW_X_BODY": 2.0,
    # "Very small" opposite shadow: at most this share of the candle's range.
    "SMALL_SHADOW_OF_RANGE": 0.12,
    # Doji: body at most this share of the range (Nison: open and close "virtually equal").
    "DOJI_BODY_OF_RANGE": 0.1,
    # Spinning top: small body vs the range, and small vs recent bodies.
    "SPIN_BODY_OF_RANGE": 0.33,
    # Marubozu: each shadow at most this % of price; range between 1% and 10% (Varsity ch.5).
    "MARU_SHADOW_PCT": 0.3,
    "MARU_MIN_RANGE_PCT": 1.0,
    "MARU_MAX_RANGE_PCT": 10.0,
    # "Long" candle (harami P1, star P1, mother candle): body/range vs average of last 10.
    "LONG_X_AVG": 1.3,
    # Star (morning/evening P2): body at most this share of P1's body.
    "STAR_BODY_OF_P1": 0.35,
    "AVG_LEN": 10,
}


def body(k):
    return abs(k["c"] - k["o"])


def rng(k):
    return k["h"] - k["l"]


def upper(k):
    return k["h"] - max(k["o"], k["c"])


def lower(k):
    return min(k["o"], k["c"]) - k["l"]


def green(k):
    return k["c"] > k["o"]


def red(k):
    return k["c"] < k["o"]


def avg(xs):
    return sum(xs) / len(xs) if xs else 0.0


def avg_body(cs, end, n=None):
    n = n or RULES["AVG_LEN"]
    seg = cs[max(0, end - n):end]
    return avg([body(k) for k in seg])


def avg_range(cs, end, n=None):
    n = n or RULES["AVG_LEN"]
    seg = cs[max(0, end - n):end]
    return avg([rng(k) for k in seg])


def prior_trend(cs, start):
    """Trend of the TREND_LEN candles before index `start`: 'up', 'down' or None."""
    n = RULES["TREND_LEN"]
    a, b = start - n, start - 1
    if a < 0:
        return None
    pct = (cs[b]["c"] - cs[a]["c"]) / cs[a]["c"] * 100
    if pct <= -RULES["TREND_PCT"]:
        return "down"
    if pct >= RULES["TREND_PCT"]:
        return "up"
    return None


# ---------------- single candle ----------------

def umbrella(k):
    """Paper umbrella shape: long lower shadow, tiny upper shadow."""
    r = rng(k)
    return r > 0 and lower(k) >= RULES["SHADOW_X_BODY"] * body(k) and upper(k) <= RULES["SMALL_SHADOW_OF_RANGE"] * r and lower(k) > 0.5 * r


def star_shape(k):
    """Shooting star / inverted hammer shape: long upper shadow, tiny lower shadow."""
    r = rng(k)
    return r > 0 and upper(k) >= RULES["SHADOW_X_BODY"] * body(k) and lower(k) <= RULES["SMALL_SHADOW_OF_RANGE"] * r and upper(k) > 0.5 * r


def hammer(cs, i):
    if umbrella(cs[i]) and prior_trend(cs, i) == "down":
        return {"start": i, "end": i, "dir": "bullish", "stop": cs[i]["l"]}


def hanging_man(cs, i):
    if umbrella(cs[i]) and prior_trend(cs, i) == "up":
        return {"start": i, "end": i, "dir": "bearish", "stop": cs[i]["h"]}


def shooting_star(cs, i):
    if star_shape(cs[i]) and prior_trend(cs, i) == "up":
        return {"start": i, "end": i, "dir": "bearish", "stop": cs[i]["h"]}


def inverted_hammer(cs, i):
    if star_shape(cs[i]) and prior_trend(cs, i) == "down":
        return {"start": i, "end": i, "dir": "bullish", "stop": cs[i]["l"]}


def marubozu(cs, i):
    k = cs[i]
    px = k["c"]
    tol = RULES["MARU_SHADOW_PCT"] / 100 * px
    rp = rng(k) / k["l"] * 100 if k["l"] > 0 else 0
    if not (RULES["MARU_MIN_RANGE_PCT"] <= rp <= RULES["MARU_MAX_RANGE_PCT"]):
        return None
    if upper(k) <= tol and lower(k) <= tol and body(k) > 0:
        d = "bullish" if green(k) else "bearish"
        return {"start": i, "end": i, "dir": d, "stop": k["l"] if d == "bullish" else k["h"]}


def doji(cs, i):
    k = cs[i]
    r = rng(k)
    if r > 0 and body(k) <= RULES["DOJI_BODY_OF_RANGE"] * r and r >= 0.5 * avg_range(cs, i):
        t = prior_trend(cs, i)
        if t:
            return {"start": i, "end": i, "dir": "neutral", "trend": t}


def spinning_top(cs, i):
    k = cs[i]
    r = rng(k)
    if r == 0 or doji(cs, i):
        return None
    if body(k) <= RULES["SPIN_BODY_OF_RANGE"] * r and upper(k) >= body(k) and lower(k) >= body(k) and body(k) <= 0.6 * avg_body(cs, i):
        t = prior_trend(cs, i)
        if t:
            return {"start": i, "end": i, "dir": "neutral", "trend": t}


# ---------------- two candles ----------------

def engulfing(cs, i):
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    t = prior_trend(cs, i - 1)
    if t == "down" and red(p1) and green(p2) and p2["o"] <= p1["c"] and p2["c"] > p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"])}
    if t == "up" and green(p1) and red(p2) and p2["o"] >= p1["c"] and p2["c"] < p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"])}


def piercing(cs, i):
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    mid = (p1["o"] + p1["c"]) / 2
    if prior_trend(cs, i - 1) == "down" and red(p1) and green(p2) and p2["o"] < p1["c"] and mid < p2["c"] < p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"]),
                "coverage": round((p2["c"] - p1["c"]) / (p1["o"] - p1["c"]) * 100, 1)}


def dark_cloud(cs, i):
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    mid = (p1["o"] + p1["c"]) / 2
    if prior_trend(cs, i - 1) == "up" and green(p1) and red(p2) and p2["o"] > p1["c"] and p1["o"] < p2["c"] < mid:
        return {"start": i - 1, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"]),
                "coverage": round((p1["c"] - p2["c"]) / (p1["c"] - p1["o"]) * 100, 1)}


def harami(cs, i):
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    if body(p1) < RULES["LONG_X_AVG"] * avg_body(cs, i - 1):
        return None
    t = prior_trend(cs, i - 1)
    # Varsity: P2 in the opposite colour; a doji P2 (harami cross, Nison) is also accepted.
    p2_doji = rng(p2) > 0 and body(p2) <= RULES["DOJI_BODY_OF_RANGE"] * rng(p2)
    if t == "down" and red(p1) and (green(p2) or p2_doji) and min(p2["o"], p2["c"]) > p1["c"] and max(p2["o"], p2["c"]) < p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"]), "cross": p2_doji}
    if t == "up" and green(p1) and (red(p2) or p2_doji) and max(p2["o"], p2["c"]) < p1["c"] and min(p2["o"], p2["c"]) > p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"]), "cross": p2_doji}


# ---------------- three candles ----------------

def morning_star(cs, i, strict=True, need_gaps=True):
    """strict=True: Varsity (P3 closes above P1 open). strict=False: Nison (above P1 midpoint)."""
    if i < 2:
        return None
    p1, p2, p3 = cs[i - 2], cs[i - 1], cs[i]
    if prior_trend(cs, i - 2) != "down" or not red(p1) or not green(p3):
        return None
    if body(p1) < RULES["LONG_X_AVG"] * avg_body(cs, i - 2) or body(p2) > RULES["STAR_BODY_OF_P1"] * body(p1):
        return None
    if need_gaps and not (max(p2["o"], p2["c"]) < p1["c"] and p3["o"] > max(p2["o"], p2["c"])):
        return None
    level = p1["o"] if strict else (p1["o"] + p1["c"]) / 2
    if p3["c"] > level:
        return {"start": i - 2, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"], p3["l"]),
                "version": "varsity" if p3["c"] > p1["o"] else "nison"}


def evening_star(cs, i, strict=True, need_gaps=True):
    if i < 2:
        return None
    p1, p2, p3 = cs[i - 2], cs[i - 1], cs[i]
    if prior_trend(cs, i - 2) != "up" or not green(p1) or not red(p3):
        return None
    if body(p1) < RULES["LONG_X_AVG"] * avg_body(cs, i - 2) or body(p2) > RULES["STAR_BODY_OF_P1"] * body(p1):
        return None
    if need_gaps and not (min(p2["o"], p2["c"]) > p1["c"] and p3["o"] < min(p2["o"], p2["c"])):
        return None
    level = p1["o"] if strict else (p1["o"] + p1["c"]) / 2
    if p3["c"] < level:
        return {"start": i - 2, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"], p3["h"]),
                "version": "varsity" if p3["c"] < p1["o"] else "nison"}


def inside_bar(cs, i, max_inside=4):
    """Breakout candle at i. Looks back for a mother candle followed by 1..max_inside inside candles."""
    for n in range(1, max_inside + 1):
        m = i - n - 1
        if m < 1:
            break
        mother = cs[m]
        inside = cs[m + 1:i]
        if rng(mother) < RULES["LONG_X_AVG"] * avg_range(cs, m):
            continue
        if not all(k["h"] <= mother["h"] and k["l"] >= mother["l"] for k in inside):
            continue
        b = cs[i]
        if b["c"] > mother["h"]:
            return {"start": m, "end": i - 1, "dir": "bullish", "stop": mother["l"], "breakout": i}
        if b["c"] < mother["l"]:
            return {"start": m, "end": i - 1, "dir": "bearish", "stop": mother["h"], "breakout": i}
    return None


DETECTORS = {
    "marubozu": marubozu,
    "spinning-top": spinning_top,
    "doji": doji,
    "hammer": hammer,
    "hanging-man": hanging_man,
    "inverted-hammer": inverted_hammer,
    "shooting-star": shooting_star,
    "engulfing": engulfing,
    "piercing": piercing,
    "dark-cloud": dark_cloud,
    "harami": harami,
    "morning-star": morning_star,
    "evening-star": evening_star,
    "inside-bar": inside_bar,
}


def confirmation(cs, hit):
    """Varsity risk-averse check: the candle after the pattern is green (bullish) or red (bearish)."""
    j = hit.get("breakout", hit["end"]) + 1
    if j >= len(cs) or hit["dir"] == "neutral":
        return None
    return green(cs[j]) if hit["dir"] == "bullish" else red(cs[j])

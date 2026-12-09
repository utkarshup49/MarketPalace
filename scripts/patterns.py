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
    # ---- added patterns (Nison / Bulkowski / Morris; Varsity does not cover them) ----
    # Tweezers: the two highs (top) or lows (bottom) match within this % of price.
    "TWEEZER_TOL_PCT": 0.1,
    # Tweezers must be at the swing extreme: the matched high/low beats the last N candles.
    "TWEEZER_LOOKBACK": 10,
    # Three soldiers / crows: each closes "near the high/low": opposite shadow at most this share of the range.
    "SOLDIER_SHADOW_OF_RANGE": 0.25,
    # ... and each body is "tall": at least this many times the 10-candle average body.
    "SOLDIER_BODY_X_AVG": 0.8,
    # Soldiers after a flat base (no 5% fall): P1's low within this % of the 20-candle low.
    "BASE_LOW_PCT": 2.0,
    # Kicker: both candles marubozu-like (body at least this share of the range) and tall.
    "KICK_BODY_OF_RANGE": 0.7,
    # Three methods: middle candles' bodies at most this share of P1's body; 2 to 4 of them (3 = classic).
    "METHODS_SMALL_OF_P1": 0.5,
    "METHODS_COUNT": (2, 4),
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


# ---------------- added: two and three candles ----------------

def _at_top(cs, a, level, n=None):
    n = n or RULES["TWEEZER_LOOKBACK"]
    seg = cs[max(0, a - n):a]
    return bool(seg) and level >= max(k["h"] for k in seg)


def _at_bottom(cs, a, level, n=None):
    n = n or RULES["TWEEZER_LOOKBACK"]
    seg = cs[max(0, a - n):a]
    return bool(seg) and level <= min(k["l"] for k in seg)


def tweezer(cs, i):
    """Tweezer top / bottom (Nison): two neighbouring candles with matching highs (top, after a rise)
    or matching lows (bottom, after a fall), at the swing extreme. Colours are not required;
    the classic look (long candle, then an opposite-colour candle) is reported as 'classic'."""
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    tol = RULES["TWEEZER_TOL_PCT"] / 100 * p2["c"]
    t = prior_trend(cs, i - 1)
    if t == "up" and abs(p1["h"] - p2["h"]) <= tol and _at_top(cs, i - 1, max(p1["h"], p2["h"])) and rng(p1) > 0 and rng(p2) > 0:
        return {"start": i - 1, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"]), "classic": green(p1) and red(p2)}
    if t == "down" and abs(p1["l"] - p2["l"]) <= tol and _at_bottom(cs, i - 1, min(p1["l"], p2["l"])) and rng(p1) > 0 and rng(p2) > 0:
        return {"start": i - 1, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"]), "classic": red(p1) and green(p2)}


def three_soldiers(cs, i):
    """Three white soldiers / three black crows (Nison, Bulkowski): three tall candles of one colour,
    each opening inside the previous body and closing near its extreme, each closing further on.
    Soldiers: after a fall (or a flat base at the lows). Crows: after a rise."""
    if i < 2:
        return None
    ks = cs[i - 2:i + 1]
    ab = avg_body(cs, i - 2)
    if any(body(k) < RULES["SOLDIER_BODY_X_AVG"] * ab or rng(k) == 0 for k in ks):
        return None
    sh = RULES["SOLDIER_SHADOW_OF_RANGE"]
    t = prior_trend(cs, i - 2)
    if all(green(k) for k in ks) and all(upper(k) <= sh * rng(k) for k in ks):
        if all(ks[j]["c"] > ks[j - 1]["c"] and ks[j - 1]["o"] <= ks[j]["o"] <= ks[j - 1]["c"] for j in (1, 2)):
            seg = cs[max(0, i - 22):i - 2]
            base = bool(seg) and ks[0]["l"] <= min(k["l"] for k in seg) * (1 + RULES["BASE_LOW_PCT"] / 100)
            if t == "down" or (t != "up" and base):
                return {"start": i - 2, "end": i, "dir": "bullish", "stop": ks[0]["l"], "base": t != "down"}
    if all(red(k) for k in ks) and all(lower(k) <= sh * rng(k) for k in ks):
        if all(ks[j]["c"] < ks[j - 1]["c"] and ks[j - 1]["c"] <= ks[j]["o"] <= ks[j - 1]["o"] for j in (1, 2)):
            if t == "up":
                return {"start": i - 2, "end": i, "dir": "bearish", "stop": ks[0]["h"]}


def three_inside(cs, i):
    """Three inside up / down (Morris, Bulkowski): a harami, then a third candle that closes beyond P2's close
    in the new direction. 'strong' when P3 also closes beyond P1's open."""
    if i < 2:
        return None
    h = harami(cs, i - 1)
    if not h or h.get("cross"):
        return None
    p1, p2, p3 = cs[i - 2], cs[i - 1], cs[i]
    if h["dir"] == "bullish" and green(p3) and p3["c"] > p2["c"]:
        return {"start": i - 2, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"], p3["l"]), "strong": p3["c"] > p1["o"]}
    if h["dir"] == "bearish" and red(p3) and p3["c"] < p2["c"]:
        return {"start": i - 2, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"], p3["h"]), "strong": p3["c"] < p1["o"]}


def three_outside(cs, i):
    """Three outside up / down (Morris, Bulkowski): an engulfing pattern, then a third candle
    that closes beyond P2's close."""
    if i < 2:
        return None
    e = engulfing(cs, i - 1)
    if not e:
        return None
    p1, p2, p3 = cs[i - 2], cs[i - 1], cs[i]
    if e["dir"] == "bullish" and p3["c"] > p2["c"]:
        return {"start": i - 2, "end": i, "dir": "bullish", "stop": min(p1["l"], p2["l"], p3["l"])}
    if e["dir"] == "bearish" and p3["c"] < p2["c"]:
        return {"start": i - 2, "end": i, "dir": "bearish", "stop": max(p1["h"], p2["h"], p3["h"])}


def kicker(cs, i):
    """Bullish / bearish kicker ('kicking': Morris, Bulkowski, TradingView): a tall marubozu-like candle,
    then a tall marubozu-like candle of the opposite colour that opens beyond P1's OPEN and never fills
    that gap (bullish: P2's low stays above P1's open). No prior trend needed."""
    if i < 1:
        return None
    p1, p2 = cs[i - 1], cs[i]
    ab = avg_body(cs, i - 1)
    if rng(p1) == 0 or rng(p2) == 0:
        return None
    full = RULES["KICK_BODY_OF_RANGE"]
    if body(p1) < full * rng(p1) or body(p2) < full * rng(p2) or body(p1) < ab or body(p2) < ab:
        return None
    if red(p1) and green(p2) and p2["o"] > p1["o"] and p2["l"] > p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bullish", "stop": p2["l"], "fullgap": p2["l"] > p1["h"]}
    if green(p1) and red(p2) and p2["o"] < p1["o"] and p2["h"] < p1["o"]:
        return {"start": i - 1, "end": i, "dir": "bearish", "stop": p2["h"], "fullgap": p2["h"] < p1["l"]}


def three_methods(cs, i):
    """Rising / falling three methods (Nison, Bulkowski): a tall candle in the trend, 2 to 4 small candles
    drifting against it that close inside its high-low range, then a tall candle in the trend direction
    that closes beyond the first candle's close. 'n' is the count of small candles (3 is the classic)."""
    lo, hi = RULES["METHODS_COUNT"]
    for n in range(lo, hi + 1):
        s = i - n - 1
        if s < 1:
            break
        p1, mids, last = cs[s], cs[s + 1:i], cs[i]
        if body(p1) < RULES["LONG_X_AVG"] * avg_body(cs, s) or body(last) < RULES["LONG_X_AVG"] * avg_body(cs, s):
            continue
        if any(body(k) > RULES["METHODS_SMALL_OF_P1"] * body(p1) for k in mids):
            continue
        if not all(p1["l"] <= k["c"] <= p1["h"] for k in mids):
            continue
        t = prior_trend(cs, s)
        if t == "up" and green(p1) and green(last) and mids[-1]["c"] < mids[0]["o"] and last["c"] > p1["c"] \
                and all(k["l"] >= p1["l"] for k in mids):
            return {"start": s, "end": i, "dir": "bullish", "stop": min(k["l"] for k in cs[s:i + 1]), "n": n}
        if t == "down" and red(p1) and red(last) and mids[-1]["c"] > mids[0]["o"] and last["c"] < p1["c"] \
                and all(k["h"] <= p1["h"] for k in mids):
            return {"start": s, "end": i, "dir": "bearish", "stop": max(k["h"] for k in cs[s:i + 1]), "n": n}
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
    "tweezer": tweezer,
    "three-soldiers": three_soldiers,
    "three-inside": three_inside,
    "three-outside": three_outside,
    "kicker": kicker,
    "three-methods": three_methods,
}


def confirmation(cs, hit):
    """Varsity risk-averse check: the candle after the pattern is green (bullish) or red (bearish)."""
    j = hit.get("breakout", hit["end"]) + 1
    if j >= len(cs) or hit["dir"] == "neutral":
        return None
    return green(cs[j]) if hit["dir"] == "bullish" else red(cs[j])

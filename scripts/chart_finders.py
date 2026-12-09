"""Find REAL examples of chart patterns (support/resistance, flag and pole,
head and shoulders, double and triple tops and bottoms, triangles, wedges,
cup and handle, rectangles).

Chart patterns are fuzzier than candlesticks, so these finders are stricter
than a human would be: they only keep clean, measurable cases, and they say in
each note which rule was close to the limit. Every tolerance is in RULES.

Called by find_examples.py; scan(series) returns {topic: [example, ...]}.
Each example also carries drawing hints (lines, hlines, zones, labels) so the
site can mark the pattern on the real candles.
"""
from collections import defaultdict

RULES = {
    "PIVOT_K": 5,             # swing high/low: highest/lowest of k candles on each side
    "PIVOT_K_SMALL": 3,       # for triangles and wedges
    "DT_PEAK_TOL": 3.0,       # double top/bottom: peaks within this % of each other (Bulkowski: a few %)
    "DT_MIN_DEPTH": 5.0,      # valley at least this % below the lower peak
    "DT_GAP": (10, 80),       # sessions between the two peaks
    "HS_SHOULDER_TOL": 5.0,   # shoulders within this % of each other
    "HS_HEAD_ABOVE": 2.0,     # head at least this % above both shoulders
    "HS_NECK_TOL": 5.0,       # the two neckline lows within this %
    "PRIOR_MOVE": 8.0,        # prior trend into a reversal pattern, %, over the 60 sessions before
    "POLE_MIN": 8.0,          # Varsity: pole of roughly 8-10% or more
    "POLE_LEN": (3, 8),       # pole built in a few sessions
    "FLAG_LEN": (5, 15),      # Varsity: flag of about 5-15 sessions
    "FLAG_MAX_RETRACE": 0.5,  # flag gives back at most half the pole
    "TRI_FIT": 1.5,           # each pivot within this % of its line
    "TRI_FLAT": 0.04,         # a line is "flat" if its slope is under this % per session
    "TRI_SPAN": (15, 90),
    "SR_BAND": 1.5,           # touches within this % band
    "SR_MIN_TOUCHES": 3,      # Varsity: at least 3 touches
    "SR_MIN_SPAN": 60,
    "MAX_WINDOW": 170,
    # ---- added patterns ----
    "TT_PEAK_TOL": 3.0,       # triple top/bottom: all three peaks within this % (Bulkowski: "near the same price")
    "TT_GAP_MIN": 10,         # sessions between neighbouring peaks
    "TT_SPAN_MAX": 150,
    "CUP_LEN": (35, 130),     # cup, rim to rim: Bulkowski 7+ weeks; StockCharts 1-6 months
    "CUP_RIM_TOL": 5.0,       # rims within this % (Bulkowski: "near the same price, be flexible")
    "CUP_DEPTH": (12.0, 50.0),  # O'Neil 12-33%; StockCharts up to 1/2 in volatile markets
    "CUP_DEPTH_IDEAL": 33.0,
    "CUP_ROUND": 0.2,         # U not V: at least this share of the cup's closes in its bottom third
    "HANDLE_LEN": (5, 40),    # sessions from the right rim to the breakout (Bulkowski: 1 week minimum)
    "HANDLE_MAX_RETRACE": 0.5,  # handle stays in the upper half of the cup (Bulkowski)
    "HANDLE_IDEAL_RETRACE": 1 / 3,  # StockCharts / O'Neil: ideally a third of the cup or less
    "CUP_BO_VOL": 1.4,        # O'Neil: breakout volume 40-50% above average (50-day)
    "RECT_SPAN": (20, 120),
    "RECT_HEIGHT": (4.0, 25.0),  # % from bottom line to top line
    "RECT_FLAT": 0.2,         # every peak within 20% of the height from the top line (troughs from the bottom)
    "RECT_TOUCHES": 5,        # Bulkowski: 3 on one line, 2 on the other
}

TOPICS = ["support-resistance", "flag-pole", "head-shoulders", "inverse-head-shoulders",
          "double-top", "double-bottom", "triangles", "wedges",
          "triple-top", "triple-bottom", "cup-handle", "rectangle"]
TV_SYMBOL = {"M&M": "M_M", "BAJAJ-AUTO": "BAJAJ_AUTO"}


def pct(a, b):
    return (b - a) / a * 100


def fmt(x):
    return "{:,.2f}".format(x)


def avg(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else 0.0


def pivots(cs, k):
    """Alternating swing highs and lows: list of (index, 'H'|'L', price)."""
    raw = []
    for i in range(k, len(cs) - k):
        seg = cs[i - k:i + k + 1]
        if cs[i]["h"] == max(c["h"] for c in seg):
            raw.append((i, "H", cs[i]["h"]))
        if cs[i]["l"] == min(c["l"] for c in seg):
            raw.append((i, "L", cs[i]["l"]))
    out = []
    for p in raw:
        if out and out[-1][1] == p[1]:
            if (p[1] == "H" and p[2] > out[-1][2]) or (p[1] == "L" and p[2] < out[-1][2]):
                out[-1] = p
            continue
        out.append(p)
    return out


def clean(cs, a, b, is_index):
    for k in cs[a:b + 1]:
        if k["h"] < max(k["o"], k["c"]) - 1e-6 or k["l"] > min(k["o"], k["c"]) + 1e-6 or k["h"] == k["l"]:
            return False
        if not is_index and not k.get("v"):
            return False
    return True


def window(cs, start, end, lead=30, tail=15):
    a = max(0, start - lead)
    b = min(len(cs) - 1, end + tail)
    if b - a + 1 > RULES["MAX_WINDOW"]:
        a = max(0, b - RULES["MAX_WINDOW"] + 1)
    return a, b


def prior_move(cs, i, n=60):
    a = max(0, i - n)
    lo = min(c["l"] for c in cs[a:i + 1])
    hi = max(c["h"] for c in cs[a:i + 1])
    return pct(lo, cs[i]["h"]), pct(hi, cs[i]["l"])  # rise into i, fall into i


def make(ex, sym, cs, topic, a, b, start, end, kind, note, score, draw):
    """Build one example; draw items use absolute indices and are shifted here."""
    def sh(i):
        return i - a
    lines = [{"a": [sh(l["a"][0]), round(l["a"][1], 2)], "b": [sh(l["b"][0]), round(l["b"][1], 2)],
              "text": l.get("text", ""), "color": l.get("color", "#2563eb")} for l in draw.get("lines", [])]
    hlines = [{"price": round(h["price"], 2), "text": h.get("text", ""), "color": h.get("color", "#64748b"),
               "from": sh(h["from"]) if "from" in h else None, "to": sh(min(h["to"], b)) if "to" in h else None,
               "dash": h.get("dash", True)} for h in draw.get("hlines", [])]
    zones = [{"lo": round(z["lo"], 2), "hi": round(z["hi"], 2), "text": z.get("text", ""), "color": z.get("color", "#2563eb"),
              "from": sh(z["from"]), "to": sh(z["to"])} for z in draw.get("zones", [])]
    labels = [{"i": sh(l["i"]), "text": l["text"], "pos": l.get("pos", "above"), "color": l.get("color", "#334155")}
              for l in draw.get("labels", []) if a <= l["i"] <= b]
    return {
        "symbol": sym, "exchange": ex, "tv": ex + ":" + TV_SYMBOL.get(sym, sym), "timeframe": "1D",
        "date": cs[end]["t"], "startDate": cs[start]["t"], "kind": kind, "verified": False, "note": note,
        "patternStart": start - a, "patternEnd": end - a, "score": score,
        "lines": lines, "hlines": hlines, "zones": zones, "labels": labels, "volume": True,
        "candles": [[c["t"], round(c["o"], 2), round(c["h"], 2), round(c["l"], 2), round(c["c"], 2), int(c.get("v", 0))]
                    for c in cs[a:b + 1]],
    }


def after_outcome(cs, j, target, direction, stop, n=40):
    """Did price reach the target, or close back past the stop, within n sessions of the breakout j?"""
    for t in range(j + 1, min(len(cs), j + 1 + n)):
        c = cs[t]
        if direction == "up":
            if c["h"] >= target:
                return "target", t
            if c["c"] < stop:
                return "stop", t
        else:
            if c["l"] <= target:
                return "target", t
            if c["c"] > stop:
                return "stop", t
    return "none", None


def outcome_text(res, t, j, cs):
    if res == "target":
        return "The measured target was reached %d sessions after the breakout (%s)." % (t - j, cs[t]["t"])
    if res == "stop":
        return "Price closed back through the stop level %d sessions after the breakout (%s): the pattern failed." % (t - j, cs[t]["t"])
    return "The measured target was not reached within 40 sessions."


# ---------------- double top / bottom ----------------

def double_tops(ex, sym, cs, is_index, bottom=False):
    out = []
    pv = pivots(cs, RULES["PIVOT_K"])
    want = ("L", "H", "L") if bottom else ("H", "L", "H")
    for n in range(len(pv) - 2):
        p1, v, p2 = pv[n], pv[n + 1], pv[n + 2]
        if (p1[1], v[1], p2[1]) != want:
            continue
        gap = p2[0] - p1[0]
        if not (RULES["DT_GAP"][0] <= gap <= RULES["DT_GAP"][1]):
            continue
        diff = abs(p1[2] - p2[2]) / max(p1[2], p2[2]) * 100
        if diff > RULES["DT_PEAK_TOL"]:
            continue
        if bottom:
            depth = pct(max(p1[2], p2[2]), v[2])
            rise, fall = prior_move(cs, p1[0])
            if fall > -RULES["PRIOR_MOVE"]:
                continue
        else:
            depth = pct(v[2], min(p1[2], p2[2])) * -1
            depth = (min(p1[2], p2[2]) - v[2]) / min(p1[2], p2[2]) * 100
            rise, fall = prior_move(cs, p1[0])
            if rise < RULES["PRIOR_MOVE"]:
                continue
        if bottom:
            depth = (v[2] - max(p1[2], p2[2])) / v[2] * 100
        if depth < RULES["DT_MIN_DEPTH"]:
            continue
        extreme = max(p1[2], p2[2]) if not bottom else min(p1[2], p2[2])
        # confirmation: close through the valley (top) / middle peak (bottom)
        j, broke_wrong = None, False
        for t in range(p2[0] + 1, min(len(cs), p2[0] + 41)):
            c = cs[t]
            if (not bottom and c["c"] > extreme) or (bottom and c["c"] < extreme):
                broke_wrong = True
                break
            if (not bottom and c["c"] < v[2]) or (bottom and c["c"] > v[2]):
                j = t
                break
        if j is None and not broke_wrong:
            continue
        end = j if j is not None else t
        a, b = window(cs, p1[0], end, lead=30, tail=25)
        if not clean(cs, a, b, is_index):
            continue
        name = "Double bottom" if bottom else "Double top"
        h = abs(extreme - v[2])
        v1 = avg(c["v"] for c in cs[p1[0] - 2:p1[0] + 3])
        v2 = avg(c["v"] for c in cs[p2[0] - 2:p2[0] + 3])
        s = ["%s: %s at %s (%s) and %s (%s), %d sessions apart, %.1f%% apart in price." % (
            name, "lows" if bottom else "peaks", fmt(p1[2]), cs[p1[0]]["t"], fmt(p2[2]), cs[p2[0]]["t"], gap, diff),
            "%s between them at %s (%.1f%% %s)." % ("Middle peak" if bottom else "Valley", fmt(v[2]), depth, "above the lows" if bottom else "below the peaks")]
        imperfect = []
        if v1 and v2:
            lower2 = v2 < v1
            s.append("Volume around the second %s was %s than the first." % ("low" if bottom else "peak", "lower" if lower2 else "higher"))
            if not bottom and not lower2:
                imperfect.append("volume did not fall on the second peak")
        if diff > 1.5:
            imperfect.append("the two %s are %.1f%% apart, not equal" % ("lows" if bottom else "peaks", diff))
        draw = {"hlines": [{"price": v[2], "text": "Confirmation", "color": "#7c3aed", "from": p1[0], "to": end + 20}],
                "labels": [{"i": p1[0], "text": "1", "pos": "below" if bottom else "above"},
                           {"i": p2[0], "text": "2", "pos": "below" if bottom else "above"}]}
        score = (RULES["DT_PEAK_TOL"] - diff) + min(depth, 15) / 3
        if broke_wrong:
            s.append("It was NEVER confirmed: price closed %s the %s first (%s), so this was not a %s." % (
                "below the lows" if bottom else "above the peaks", "middle peak" if bottom else "valley", cs[t]["t"], name.lower()))
            kind = "failed"
        else:
            target = v[2] + h if bottom else v[2] - h
            res, tt = after_outcome(cs, j, target, "up" if bottom else "down", extreme)
            s.append("Confirmed on %s, close %s %s. Measured target %s." % (cs[j]["t"], "above" if bottom else "below", fmt(v[2]), fmt(target)))
            s.append(outcome_text(res, tt, j, cs))
            draw["hlines"].append({"price": target, "text": "Target", "color": "#16a34a" if bottom else "#e11d48", "from": j, "to": end + 25})
            kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            score += 2 if res == "target" else 0
        if imperfect and kind != "failed":
            s.append("Imperfect: " + "; ".join(imperfect) + ".")
        out.append(make(ex, sym, cs, "double-bottom" if bottom else "double-top", a, b, p1[0], end, kind, " ".join(s), score, draw))
    return out


# ---------------- head and shoulders ----------------

def head_shoulders(ex, sym, cs, is_index, inverse=False):
    out = []
    pv = pivots(cs, RULES["PIVOT_K"])
    want = ("L", "H", "L", "H", "L") if inverse else ("H", "L", "H", "L", "H")
    sg = -1 if inverse else 1
    for n in range(len(pv) - 4):
        ls, t1, hd, t2, rs = pv[n:n + 5]
        if tuple(p[1] for p in (ls, t1, hd, t2, rs)) != want:
            continue
        span = rs[0] - ls[0]
        if not (15 <= span <= 150):
            continue
        L, H, R = ls[2] * sg, hd[2] * sg, rs[2] * sg
        if not (H > L * (1 + sg * RULES["HS_HEAD_ABOVE"] / 100) and H > R * (1 + sg * RULES["HS_HEAD_ABOVE"] / 100)):
            continue
        sh_diff = abs(ls[2] - rs[2]) / hd[2] * 100
        neck_diff = abs(t1[2] - t2[2]) / max(t1[2], t2[2]) * 100
        if sh_diff > RULES["HS_SHOULDER_TOL"] or neck_diff > RULES["HS_NECK_TOL"]:
            continue
        rise, fall = prior_move(cs, ls[0])
        if (not inverse and rise < RULES["PRIOR_MOVE"]) or (inverse and fall > -RULES["PRIOR_MOVE"]):
            continue
        m = (t2[2] - t1[2]) / (t2[0] - t1[0])
        neck = lambda t: t1[2] + m * (t - t1[0])
        # shoulders must be clearly above (below) the neckline
        if (not inverse and min(ls[2], rs[2]) <= max(t1[2], t2[2])) or (inverse and max(ls[2], rs[2]) >= min(t1[2], t2[2])):
            continue
        j, broke_wrong = None, False
        for t in range(rs[0] + 1, min(len(cs), rs[0] + 31)):
            c = cs[t]
            if (not inverse and c["c"] > hd[2]) or (inverse and c["c"] < hd[2]):
                broke_wrong = True
                break
            if (not inverse and c["c"] < neck(t)) or (inverse and c["c"] > neck(t)):
                j = t
                break
        if j is None and not broke_wrong:
            continue
        end = j if j is not None else t
        a, b = window(cs, ls[0], end, lead=30, tail=25)
        if not clean(cs, a, b, is_index):
            continue
        name = "Inverse head and shoulders" if inverse else "Head and shoulders"
        height = abs(hd[2] - neck(hd[0]))
        s = ["%s from %s to %s: left shoulder %s, head %s, right shoulder %s." % (
            name, cs[ls[0]]["t"], cs[rs[0]]["t"], fmt(ls[2]), fmt(hd[2]), fmt(rs[2])),
            "Neckline joins %s (%s) and %s (%s)%s." % (fmt(t1[2]), cs[t1[0]]["t"], fmt(t2[2]), cs[t2[0]]["t"],
                                                     ", almost flat" if neck_diff < 1 else ", sloped %.1f%%" % neck_diff)]
        imperfect = []
        if sh_diff > 2.5:
            imperfect.append("shoulders %.1f%% apart in height" % sh_diff)
        if neck_diff > 2.5:
            imperfect.append("sloped neckline")
        vl = avg(c["v"] for c in cs[ls[0] - 2:ls[0] + 3])
        vr = avg(c["v"] for c in cs[rs[0] - 2:rs[0] + 3])
        if vl and vr:
            s.append("Volume on the right shoulder was %s than on the left." % ("lighter" if vr < vl else "heavier"))
            if vr >= vl and not inverse:
                imperfect.append("right shoulder volume not lighter")
        draw = {"lines": [{"a": [t1[0], t1[2]], "b": [min(end + 10, len(cs) - 1), neck(min(end + 10, len(cs) - 1))], "text": "Neckline", "color": "#7c3aed"}],
                "labels": [{"i": ls[0], "text": "LS", "pos": "below" if inverse else "above"},
                           {"i": hd[0], "text": "H", "pos": "below" if inverse else "above"},
                           {"i": rs[0], "text": "RS", "pos": "below" if inverse else "above"}]}
        score = (RULES["HS_SHOULDER_TOL"] - sh_diff) + (RULES["HS_NECK_TOL"] - neck_diff) / 2
        if broke_wrong:
            s.append("It was NEVER confirmed: price closed %s the head (%s) before breaking the neckline, so this was not a %s." % (
                "below" if inverse else "above", cs[t]["t"], name.lower()))
            kind = "failed"
        else:
            target = neck(j) + height if inverse else neck(j) - height
            stop = rs[2]
            res, tt = after_outcome(cs, j, target, "up" if inverse else "down", stop)
            s.append("Neckline broken on %s. Measured target %s (head's height from the neckline)." % (cs[j]["t"], fmt(target)))
            s.append(outcome_text(res, tt, j, cs).replace("the stop level", "the right shoulder"))
            draw["hlines"] = [{"price": target, "text": "Target", "color": "#16a34a" if inverse else "#e11d48", "from": j, "to": end + 25}]
            kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            score += 2 if res == "target" else 0
        if imperfect and kind != "failed":
            s.append("Imperfect: " + "; ".join(imperfect) + ".")
        out.append(make(ex, sym, cs, "inverse-head-shoulders" if inverse else "head-shoulders", a, b, ls[0], end, kind, " ".join(s), score, draw))
    return out


# ---------------- flag and pole ----------------

def fit_edge(idx, vals, upper):
    """Least-squares slope, shifted so the line sits on top of (or under) every value."""
    n = len(idx)
    mx, my = avg(idx), avg(vals)
    den = sum((x - mx) ** 2 for x in idx) or 1
    m = sum((x - mx) * (y - my) for x, y in zip(idx, vals)) / den
    off = [y - m * x for x, y in zip(idx, vals)]
    c0 = max(off) if upper else min(off)
    return m, c0


def flags(ex, sym, cs, is_index):
    out = []
    last_end = -1
    for p in range(10, len(cs) - 20):
        if p <= last_end:
            continue
        for bear in (False, True):
            best = None
            for pl in range(RULES["POLE_LEN"][0], RULES["POLE_LEN"][1] + 1):
                s0 = p - pl
                if bear:
                    top = max(c["h"] for c in cs[s0:p + 1])
                    move = pct(top, cs[p]["l"])
                    ok = cs[p]["l"] == min(c["l"] for c in cs[s0:p + 1]) and move <= -RULES["POLE_MIN"]
                else:
                    bot = min(c["l"] for c in cs[s0:p + 1])
                    move = pct(bot, cs[p]["h"])
                    ok = cs[p]["h"] == max(c["h"] for c in cs[s0:p + 1]) and move >= RULES["POLE_MIN"]
                if ok and (best is None or abs(move) > abs(best[1])):
                    best = (s0, move)
            if not best:
                continue
            s0, move = best
            tip = cs[p]["l"] if bear else cs[p]["h"]
            base = max(c["h"] for c in cs[s0:p + 1]) if bear else min(c["l"] for c in cs[s0:p + 1])
            pole_h = abs(tip - base)
            for fl in range(RULES["FLAG_LEN"][0], RULES["FLAG_LEN"][1] + 1):
                f = list(range(p + 1, p + fl + 1))
                j = p + fl + 1
                if j >= len(cs) - 1:
                    break
                fc = [cs[t] for t in f]
                if bear:
                    if min(c["l"] for c in fc) < tip:
                        break
                    retr = (max(c["h"] for c in fc) - tip) / pole_h
                else:
                    if max(c["h"] for c in fc) > tip:
                        break
                    retr = (tip - min(c["l"] for c in fc)) / pole_h
                if retr > RULES["FLAG_MAX_RETRACE"]:
                    break
                mu, cu = fit_edge(f, [c["h"] for c in fc], True)
                ml, cl = fit_edge(f, [c["l"] for c in fc], False)
                slope = (mu + ml) / 2 / cs[p]["c"] * 100
                if (not bear and slope > 0.05) or (bear and slope < -0.05):
                    continue  # flag must slope against the pole (or sideways)
                up_j, lo_j = mu * j + cu, ml * j + cl
                c = cs[j]
                if (not bear and c["c"] > up_j) or (bear and c["c"] < lo_j):
                    a, b = window(cs, s0, j, lead=25, tail=30)
                    if not clean(cs, a, b, is_index):
                        break
                    vpole = avg(k["v"] for k in cs[s0 + 1:p + 1])
                    vflag = avg(k["v"] for k in fc)
                    vbo = c["v"]
                    entry = c["c"]
                    target = entry - pole_h if bear else entry + pole_h
                    stop = max(k["h"] for k in fc) if bear else min(k["l"] for k in fc)
                    res, tt = after_outcome(cs, j, target, "down" if bear else "up", stop)
                    name = "Bear flag" if bear else "Bull flag"
                    s = ["%s: pole of %.1f%% in %d sessions (%s to %s), then a %d-session flag that gave back %.0f%% of the pole." % (
                        name, abs(move), p - s0, cs[s0]["t"], cs[p]["t"], fl, retr * 100),
                        "Breakout close %s on %s." % (fmt(entry), c["t"])]
                    imperfect = []
                    if vpole and vflag:
                        s.append("Volume in the flag was %.0f%% of the pole's average%s." % (vflag / vpole * 100, "" if vflag < vpole else " (it should fall)"))
                        if vflag >= vpole * 0.85:
                            imperfect.append("volume did not dry up in the flag")
                        if vbo < vflag:
                            imperfect.append("no volume jump on the breakout")
                    if retr > 0.38:
                        imperfect.append("deep flag (%.0f%% of the pole)" % (retr * 100))
                    s.append("Measured-move target %s (pole height added to the breakout); stop below the flag at %s." % (fmt(target), fmt(stop)) if not bear
                             else "Measured-move target %s (pole height taken from the breakout); stop above the flag at %s." % (fmt(target), fmt(stop)))
                    s.append(outcome_text(res, tt, j, cs))
                    kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
                    if imperfect and kind != "failed":
                        s.append("Imperfect: " + "; ".join(imperfect) + ".")
                    draw = {"lines": [{"a": [f[0], mu * f[0] + cu], "b": [j, up_j], "text": "", "color": "#7c3aed"},
                                      {"a": [f[0], ml * f[0] + cl], "b": [j, lo_j], "text": "Flag", "color": "#7c3aed"},
                                      {"a": [s0, base], "b": [p, tip], "text": "Pole", "color": "#ea580c"}],
                            "hlines": [{"price": target, "text": "Target", "color": "#e11d48" if bear else "#16a34a", "from": j, "to": j + 30}]}
                    score = min(abs(move), 20) / 4 + (1 - retr) * 2 + (2 if res == "target" else 0) + (1 if vflag < vpole else 0)
                    out.append(make(ex, sym, cs, "flag-pole", a, b, s0, j, kind, " ".join(s), score, draw))
                    last_end = j
                    break
                # a close against the flag direction beyond the lower/upper edge ends the search
                if (not bear and c["c"] < ml * j + cl - 0.02 * cs[p]["c"]) or (bear and c["c"] > mu * j + cu + 0.02 * cs[p]["c"]):
                    break
    return out


# ---------------- triangles and wedges ----------------

def line_through(points):
    xs = [p[0] for p in points]
    ys = [p[2] for p in points]
    mx, my = avg(xs), avg(ys)
    den = sum((x - mx) ** 2 for x in xs) or 1
    m = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den
    return m, my - m * mx


def converging(ex, sym, cs, is_index):
    found = {"triangles": [], "wedges": []}
    pv = pivots(cs, RULES["PIVOT_K_SMALL"])
    for n in range(len(pv)):
        for m_ in (4, 5, 6):
            seq = pv[n:n + m_]
            if len(seq) < m_:
                break
            t0, t1 = seq[0][0], seq[-1][0]
            if not (RULES["TRI_SPAN"][0] <= t1 - t0 <= RULES["TRI_SPAN"][1]):
                continue
            hs = [p for p in seq if p[1] == "H"]
            ls = [p for p in seq if p[1] == "L"]
            if len(hs) < 2 or len(ls) < 2:
                continue
            mu, cu = line_through(hs)
            ml, cl = line_through(ls)
            U = lambda t: mu * t + cu
            Lw = lambda t: ml * t + cl
            if any(abs(p[2] - U(p[0])) / p[2] * 100 > RULES["TRI_FIT"] for p in hs):
                continue
            if any(abs(p[2] - Lw(p[0])) / p[2] * 100 > RULES["TRI_FIT"] for p in ls):
                continue
            if any(cs[t]["c"] > U(t) * 1.01 or cs[t]["c"] < Lw(t) * 0.99 for t in range(t0, t1 + 1)):
                continue
            w0, w1 = U(t0) - Lw(t0), U(t1) - Lw(t1)
            if w0 <= 0 or w1 < 0.25 * w0 or w1 > 0.75 * w0:
                continue
            ref = cs[t0]["c"]
            su, sl = mu / ref * 100, ml / ref * 100
            flat = RULES["TRI_FLAT"]
            if abs(su) < flat and sl > flat:
                typ, topic, exp = "Ascending triangle", "triangles", "up"
            elif su < -flat and abs(sl) < flat:
                typ, topic, exp = "Descending triangle", "triangles", "down"
            elif su < -flat and sl > flat:
                typ, topic = "Symmetrical triangle", "triangles"
                rise, fall = prior_move(cs, t0, 40)
                exp = "up" if rise > -fall else "down"
            elif su > flat and sl > su:
                typ, topic, exp = "Rising wedge", "wedges", "down"
            elif sl < -flat and su < sl:
                typ, topic, exp = "Falling wedge", "wedges", "up"
            else:
                continue
            apex = t0 + w0 / ((ml - mu) or 1e-9) if ml != mu else t1 + 60
            j, dirn = None, None
            for t in range(t1 + 1, min(len(cs) - 1, int(apex) + 1, t1 + 40)):
                if cs[t]["c"] > U(t):
                    j, dirn = t, "up"
                    break
                if cs[t]["c"] < Lw(t):
                    j, dirn = t, "down"
                    break
            if j is None:
                continue
            a, b = window(cs, t0, j, lead=30, tail=30)
            if not clean(cs, a, b, is_index):
                continue
            where = (j - t0) / max(apex - t0, 1)
            entry = cs[j]["c"]
            if topic == "triangles":
                target = entry + w0 if dirn == "up" else entry - w0
                tdesc = "base height projected from the breakout"
            else:
                target = Lw(t0) if typ == "Rising wedge" else U(t0)
                tdesc = "where the wedge began"
            stop = Lw(j) if dirn == "up" else U(j)
            res, tt = after_outcome(cs, j, target, dirn, stop)
            touches = len(hs) + len(ls)
            vh1 = avg(c["v"] for c in cs[t0:(t0 + t1) // 2])
            vh2 = avg(c["v"] for c in cs[(t0 + t1) // 2:t1 + 1])
            vbo = cs[j]["v"]
            s = ["%s from %s to %s with %d touches (%d on the upper line, %d on the lower)." % (typ, cs[t0]["t"], cs[t1]["t"], touches, len(hs), len(ls)),
                 "Broke %s on %s, %.0f%% of the way to the apex." % ("UP" if dirn == "up" else "DOWN", cs[j]["t"], where * 100)]
            imperfect = []
            if vh1 and vh2:
                s.append("Volume %s as it formed%s." % ("shrank" if vh2 < vh1 else "did not shrink", ""))
                if vh2 >= vh1:
                    imperfect.append("volume did not shrink")
            if vbo and vh2 and vbo < vh2 and dirn == "up":
                imperfect.append("no volume rise on the upside breakout")
            if where > 0.8:
                imperfect.append("late breakout, close to the apex")
            draw = {"lines": [{"a": [t0, U(t0)], "b": [j, U(j)], "text": "", "color": "#7c3aed"},
                              {"a": [t0, Lw(t0)], "b": [j, Lw(j)], "text": typ.split()[0], "color": "#7c3aed"}]}
            if dirn != exp:
                s.append("This broke the OPPOSITE way to what the pattern suggests (%s expected), a failed or misleading setup." % exp)
                kind = "failed"
            else:
                s.append("Target %s (%s)." % (fmt(target), tdesc))
                s.append(outcome_text(res, tt, j, cs).replace("the stop level", "the pattern's line"))
                draw["hlines"] = [{"price": target, "text": "Target", "color": "#16a34a" if dirn == "up" else "#e11d48", "from": j, "to": j + 30}]
                kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            if imperfect and kind != "failed":
                s.append("Imperfect: " + "; ".join(imperfect) + ".")
            err = avg([abs(p[2] - U(p[0])) / p[2] for p in hs] + [abs(p[2] - Lw(p[0])) / p[2] for p in ls]) * 100
            score = touches + (RULES["TRI_FIT"] - err) * 2 + (2 if res == "target" and dirn == exp else 0)
            e = make(ex, sym, cs, topic, a, b, t0, j, kind, " ".join(s), score, draw)
            e["span"] = (t0, j)
            found[topic].append(e)
    # keep the best of overlapping detections
    for topic in found:
        best = []
        for e in sorted(found[topic], key=lambda e: e["score"], reverse=True):
            if all(e["span"][1] < o["span"][0] or e["span"][0] > o["span"][1] for o in best):
                best.append(e)
        for e in best:
            e.pop("span", None)
        found[topic] = best
    return found


# ---------------- support and resistance ----------------

def support_resistance(ex, sym, cs, is_index):
    out = []
    pv = pivots(cs, RULES["PIVOT_K"])
    used_until = -1
    for n, p in enumerate(pv):
        if p[0] <= used_until:
            continue
        band = p[2] * RULES["SR_BAND"] / 100
        touches = [p]
        for q in pv[n + 1:]:
            if q[0] - p[0] > RULES["MAX_WINDOW"] - 50:
                break
            prices = [t[2] for t in touches] + [q[2]]
            if max(prices) - min(prices) <= band and q[0] - touches[-1][0] >= 10:
                touches.append(q)
        if len(touches) < RULES["SR_MIN_TOUCHES"] or touches[-1][0] - p[0] < RULES["SR_MIN_SPAN"]:
            continue
        lo = min(t[2] for t in touches)
        hi = max(t[2] for t in touches)
        if hi - lo < p[2] * 0.002:
            hi, lo = hi + p[2] * 0.002, lo - p[2] * 0.002
        start, last = touches[0][0], touches[-1][0]
        a, b = window(cs, start, last, lead=20, tail=25)
        if not clean(cs, a, b, is_index):
            continue
        roles = {t[1] for t in touches}
        mid = (lo + hi) / 2
        # a clean level is respected: count how often the close switches sides of the zone
        side, cross = 0, 0
        for t in range(start, last + 1):
            c = cs[t]["c"]
            sd = 1 if c > hi else -1 if c < lo else 0
            if sd and side and sd != side:
                cross += 1
            if sd:
                side = sd
        if cross > 4:
            continue
        s = ["%d touches of the %s to %s zone between %s and %s." % (len(touches), fmt(lo), fmt(hi), cs[start]["t"], cs[last]["t"])]
        if roles == {"H", "L"}:
            s.append("Role reversal: the zone acted as both resistance (swing highs) and support (swing lows).")
        else:
            s.append("Every touch was a swing %s, so this zone acted as %s." % ("high" if "H" in roles else "low", "resistance" if "H" in roles else "support"))
        # false breaks: closes beyond the zone between touches that came back
        pokes = sum(1 for t in range(start, last) if (cs[t]["c"] > hi * 1.01 and "H" in roles and roles == {"H"}) or (cs[t]["c"] < lo * 0.99 and roles == {"L"}))
        nxt = cs[last + 1:last + 26]
        if nxt:
            mv = pct(cs[last]["c"], nxt[-1]["c"])
            broke_up = any(c["c"] > hi * 1.02 for c in nxt)
            broke_dn = any(c["c"] < lo * 0.98 for c in nxt)
            s.append("In the 25 sessions after the last touch, price %s (net move %+.1f%%)." % (
                "broke out above the zone" if broke_up and not broke_dn else "broke down below the zone" if broke_dn and not broke_up
                else "moved both sides of the zone" if broke_up and broke_dn else "stayed near the zone", mv))
        kind = "textbook" if len(touches) >= 3 and not pokes and cross <= 2 else "imperfect"
        if cross > 2:
            s.append("Imperfect: price crossed the zone %d times along the way, so it was a busy, less clean level." % cross)
        if pokes:
            s.append("Imperfect: price closed beyond the zone %d time%s between touches before coming back (false breaks)." % (pokes, "s" if pokes > 1 else ""))
        draw = {"zones": [{"lo": lo, "hi": hi, "text": "Zone", "color": "#2563eb", "from": max(a, start - 10), "to": b}],
                "labels": [{"i": t[0], "text": str(k + 1), "pos": "above" if t[1] == "H" else "below"} for k, t in enumerate(touches)]}
        score = min(len(touches), 5) * 2 + (3 if roles == {"H", "L"} else 0) - (hi - lo) / mid * 100 - cross * 1.5
        out.append(make(ex, sym, cs, "support-resistance", a, b, start, last, kind, " ".join(s), score, draw))
        used_until = last
    return out


# ---------------- triple top / bottom ----------------

def triple_tops(ex, sym, cs, is_index, bottom=False):
    """Bulkowski: three peaks near the same price after a rise, confirmed by a close below the LOWEST valley.
    Bottom: the mirror image."""
    out = []
    pv = pivots(cs, RULES["PIVOT_K"])
    want = ("L", "H", "L", "H", "L") if bottom else ("H", "L", "H", "L", "H")
    last_end = -1
    for n in range(len(pv) - 4):
        seq = pv[n:n + 5]
        if tuple(p[1] for p in seq) != want:
            continue
        p1, v1, p2, v2, p3 = seq
        if p1[0] <= last_end:
            continue
        if p3[0] - p1[0] > RULES["TT_SPAN_MAX"] or p2[0] - p1[0] < RULES["TT_GAP_MIN"] or p3[0] - p2[0] < RULES["TT_GAP_MIN"]:
            continue
        peaks = [p1[2], p2[2], p3[2]]
        spread = (max(peaks) - min(peaks)) / max(peaks) * 100
        if spread > RULES["TT_PEAK_TOL"]:
            continue
        rise, fall = prior_move(cs, p1[0])
        if (not bottom and rise < RULES["PRIOR_MOVE"]) or (bottom and fall > -RULES["PRIOR_MOVE"]):
            continue
        if bottom:
            level = max(v1[2], v2[2])          # the highest middle peak
            extreme = min(peaks)
            depth = (level - max(peaks)) / level * 100
        else:
            level = min(v1[2], v2[2])          # the lowest valley
            extreme = max(peaks)
            depth = (min(peaks) - level) / min(peaks) * 100
        if depth < RULES["DT_MIN_DEPTH"]:
            continue
        j, broke_wrong, t = None, False, p3[0]
        for t in range(p3[0] + 1, min(len(cs), p3[0] + 41)):
            c = cs[t]
            if (not bottom and c["c"] > extreme) or (bottom and c["c"] < extreme):
                broke_wrong = True
                break
            if (not bottom and c["c"] < level) or (bottom and c["c"] > level):
                j = t
                break
        if j is None and not broke_wrong:
            continue
        end = j if j is not None else t
        a, b = window(cs, p1[0], end, lead=30, tail=25)
        if not clean(cs, a, b, is_index):
            continue
        name = "Triple bottom" if bottom else "Triple top"
        h = abs(extreme - level)
        s = ["%s: %s at %s (%s), %s (%s) and %s (%s), within %.1f%% of each other." % (
            name, "lows" if bottom else "peaks", fmt(p1[2]), cs[p1[0]]["t"], fmt(p2[2]), cs[p2[0]]["t"], fmt(p3[2]), cs[p3[0]]["t"], spread),
            "%s %s, %.1f%% %s." % ("Highest middle peak" if bottom else "Lowest valley", fmt(level), depth, "above the lows" if bottom else "below the peaks")]
        imperfect = []
        if spread > 2.0:
            imperfect.append("the three %s are %.1f%% apart" % ("lows" if bottom else "peaks", spread))
        vs = [avg(c["v"] for c in cs[p[0] - 2:p[0] + 3]) for p in (p1, p2, p3)]
        if all(vs):
            falling = vs[2] < vs[0]
            s.append("Volume around the third %s was %s than around the first." % ("low" if bottom else "peak", "lower" if falling else "higher"))
        labels = [{"i": p[0], "text": str(k + 1), "pos": "below" if bottom else "above"} for k, p in enumerate((p1, p2, p3))]
        draw = {"hlines": [{"price": level, "text": "Confirmation", "color": "#7c3aed", "from": p1[0], "to": end + 20}], "labels": labels}
        score = (RULES["TT_PEAK_TOL"] - spread) * 1.5 + min(depth, 15) / 3
        if broke_wrong:
            s.append("It was NEVER confirmed: price closed %s all three %s first (%s), so this was not a %s." % (
                "below" if bottom else "above", "lows" if bottom else "peaks", cs[t]["t"], name.lower()))
            kind = "failed"
        else:
            target = level + h if bottom else level - h
            res, tt = after_outcome(cs, j, target, "up" if bottom else "down", extreme)
            s.append("Confirmed on %s, close %s %s. Measured target %s (pattern height %s the confirmation line)." % (
                cs[j]["t"], "above" if bottom else "below", fmt(level), fmt(target), "added to" if bottom else "taken from"))
            s.append(outcome_text(res, tt, j, cs))
            draw["hlines"].append({"price": target, "text": "Target", "color": "#16a34a" if bottom else "#e11d48", "from": j, "to": end + 25})
            kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            score += 2 if res == "target" else 0
        if imperfect and kind != "failed":
            s.append("Imperfect: " + "; ".join(imperfect) + ".")
        out.append(make(ex, sym, cs, "triple-bottom" if bottom else "triple-top", a, b, p1[0], end, kind, " ".join(s), score, draw))
        last_end = end
    return out


# ---------------- cup and handle ----------------

def cup_handle(ex, sym, cs, is_index):
    """Cup with handle (Bulkowski, O'Neil, StockCharts): a rounded U between two rims near the same price,
    a short handle in the upper half of the cup, then a close above the right rim."""
    out = []
    pv = pivots(cs, RULES["PIVOT_K"])
    highs = [p for p in pv if p[1] == "H"]
    last_end = -1
    for x, L in enumerate(highs):
        if L[0] <= last_end:
            continue
        rise, _ = prior_move(cs, L[0])
        if rise < RULES["PRIOR_MOVE"]:
            continue
        for R in highs[x + 1:]:
            span = R[0] - L[0]
            if span > RULES["CUP_LEN"][1]:
                break
            if span < RULES["CUP_LEN"][0]:
                continue
            rim = min(L[2], R[2])
            if abs(L[2] - R[2]) / max(L[2], R[2]) * 100 > RULES["CUP_RIM_TOL"]:
                continue
            inner = cs[L[0] + 1:R[0]]
            if max(c["h"] for c in inner) > max(L[2], R[2]):
                break  # price went above the rims: not a cup from this left rim
            bi = min(range(L[0] + 1, R[0]), key=lambda t: cs[t]["l"])
            bot = cs[bi]["l"]
            depth = (rim - bot) / rim * 100
            if not (RULES["CUP_DEPTH"][0] <= depth <= RULES["CUP_DEPTH"][1]):
                continue
            pos = (bi - L[0]) / span
            if not (0.2 <= pos <= 0.8):
                continue
            third = bot + (rim - bot) / 3
            rounded = sum(1 for c in inner if c["c"] <= third) / len(inner)
            if rounded < RULES["CUP_ROUND"]:
                continue
            # handle: from the right rim to the first close above the right rim
            j, hlow, broke_wrong = None, R[2], False
            t = R[0]
            for t in range(R[0] + 1, min(len(cs), R[0] + RULES["HANDLE_LEN"][1] + 1)):
                c = cs[t]
                if c["c"] > R[2]:
                    j = t
                    break
                hlow = min(hlow, c["l"])
                if (R[2] - hlow) > RULES["HANDLE_MAX_RETRACE"] * (R[2] - bot):
                    broke_wrong = True
                    break
            if j is None or broke_wrong or j - R[0] - 1 < RULES["HANDLE_LEN"][0]:
                continue
            a, b = window(cs, L[0], j, lead=20, tail=30)
            if not clean(cs, a, b, is_index):
                continue
            retr = (R[2] - hlow) / (R[2] - bot)
            hl = j - R[0] - 1
            entry = cs[j]["c"]
            height = R[2] - bot
            target = R[2] + height
            res, tt = after_outcome(cs, j, target, "up", hlow)
            v50 = avg(c["v"] for c in cs[max(0, j - 50):j])
            s = ["Cup with handle: left rim %s (%s), bottom %s (%s), right rim %s (%s). Cup %d sessions long and %.1f%% deep." % (
                fmt(L[2]), cs[L[0]]["t"], fmt(bot), cs[bi]["t"], fmt(R[2]), cs[R[0]]["t"], span, depth),
                "Handle of %d sessions gave back %.0f%% of the cup's height (low %s), then price closed above the right rim on %s." % (
                    hl, retr * 100, fmt(hlow), cs[j]["t"])]
            imperfect = []
            if depth > RULES["CUP_DEPTH_IDEAL"]:
                imperfect.append("deep cup (%.0f%%; O'Neil prefers 12-33%%)" % depth)
            if retr > RULES["HANDLE_IDEAL_RETRACE"]:
                imperfect.append("deep handle (more than a third of the cup)")
            if abs(L[2] - R[2]) / max(L[2], R[2]) * 100 > 3:
                imperfect.append("rims %.1f%% apart" % (abs(L[2] - R[2]) / max(L[2], R[2]) * 100))
            if v50 and not is_index:
                ratio = cs[j]["v"] / v50
                s.append("Breakout volume was %.1f× the 50-day average." % ratio)
                if ratio < RULES["CUP_BO_VOL"]:
                    imperfect.append("breakout volume below O'Neil's +40%")
            s.append("Target %s (full cup height added to the rim; Bulkowski's more cautious target uses 61%% of the height). Stop below the handle low %s." % (fmt(target), fmt(hlow)))
            s.append(outcome_text(res, tt, j, cs).replace("the stop level", "the handle low"))
            kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            if imperfect and kind != "failed":
                s.append("Imperfect: " + "; ".join(imperfect) + ".")
            draw = {"lines": [{"a": [L[0], L[2]], "b": [R[0], R[2]], "text": "", "color": "#7c3aed"}],
                    "hlines": [{"price": R[2], "text": "Breakout level", "color": "#7c3aed", "from": R[0], "to": j + 15},
                               {"price": hlow, "text": "Stop (handle low)", "color": "#e11d48", "from": R[0], "to": j + 15},
                               {"price": target, "text": "Target", "color": "#16a34a", "from": j, "to": j + 30}],
                    "labels": [{"i": bi, "text": "Cup", "pos": "below"}, {"i": min(R[0] + max(1, hl // 2), j - 1), "text": "Handle", "pos": "below"}]}
            score = rounded * 5 + (RULES["CUP_RIM_TOL"] - abs(L[2] - R[2]) / max(L[2], R[2]) * 100) + (1 - retr) * 2 + (2 if res == "target" else 0)
            out.append(make(ex, sym, cs, "cup-handle", a, b, L[0], j, kind, " ".join(s), score, draw))
            last_end = j
            break
    return out


# ---------------- rectangle (trading range breakout) ----------------

def rectangles(ex, sym, cs, is_index):
    """Rectangle (Bulkowski) / trading range (Varsity ch.18): flat tops and flat bottoms with at least 5 touches,
    then a CLOSE outside. Varsity: true breakouts come with high volume; target = at least the range's width;
    stop = back at the broken edge."""
    found = []
    pv = pivots(cs, RULES["PIVOT_K_SMALL"])
    for n in range(len(pv)):
        for m_ in range(RULES["RECT_TOUCHES"], 9):
            seq = pv[n:n + m_]
            if len(seq) < m_:
                break
            t0, t1 = seq[0][0], seq[-1][0]
            if t1 - t0 > RULES["RECT_SPAN"][1]:
                break
            if t1 - t0 < RULES["RECT_SPAN"][0]:
                continue
            hs = [p for p in seq if p[1] == "H"]
            ls = [p for p in seq if p[1] == "L"]
            if len(hs) < 2 or len(ls) < 2:
                continue
            top, bot = max(p[2] for p in hs), min(p[2] for p in ls)
            hgt = top - bot
            hp = hgt / bot * 100
            if not (RULES["RECT_HEIGHT"][0] <= hp <= RULES["RECT_HEIGHT"][1]):
                continue
            if any(top - p[2] > RULES["RECT_FLAT"] * hgt for p in hs) or any(p[2] - bot > RULES["RECT_FLAT"] * hgt for p in ls):
                continue
            if any(cs[t]["c"] > top or cs[t]["c"] < bot for t in range(t0, t1 + 1)):
                continue
            j, dirn = None, None
            for t in range(t1 + 1, min(len(cs) - 1, t1 + 41)):
                if cs[t]["c"] > top:
                    j, dirn = t, "up"
                    break
                if cs[t]["c"] < bot:
                    j, dirn = t, "down"
                    break
            if j is None:
                continue
            a, b = window(cs, t0, j, lead=30, tail=30)
            if not clean(cs, a, b, is_index):
                continue
            entry = cs[j]["c"]
            target = top + hgt if dirn == "up" else bot - hgt
            stop = top if dirn == "up" else bot
            # Varsity's stop is the broken edge; judge failure on a close back past the middle of the range,
            # so one close a hair inside the edge does not count as a failed pattern.
            res, tt = after_outcome(cs, j, target, dirn, (top + bot) / 2)
            vavg = avg(c["v"] for c in cs[max(0, j - 10):j])
            s = ["Rectangle (trading range) from %s to %s: %d touches, top %s, bottom %s, width %.1f%%." % (
                cs[t0]["t"], cs[t1]["t"], len(seq), fmt(top), fmt(bot), hp),
                "Closed %s the range on %s at %s." % ("ABOVE" if dirn == "up" else "BELOW", cs[j]["t"], fmt(entry))]
            imperfect = []
            if vavg and not is_index:
                hi_vol = cs[j]["v"] >= vavg
                s.append("Breakout volume %s the 10-day average." % ("above" if hi_vol else "BELOW"))
                if not hi_vol:
                    imperfect.append("low-volume breakout (Varsity's warning sign of a false breakout)")
            s.append("Target %s (range width %s the breakout edge, Varsity's 'at least the width'). Stop %s (the broken edge)." % (
                fmt(target), "added to" if dirn == "up" else "taken from", fmt(stop)))
            s.append(outcome_text(res, tt, j, cs).replace("the stop level", "the middle of the range"))
            kind = "failed" if res == "stop" else ("imperfect" if imperfect else "textbook")
            if imperfect and kind != "failed":
                s.append("Imperfect: " + "; ".join(imperfect) + ".")
            draw = {"zones": [{"lo": bot, "hi": top, "text": "Range", "color": "#7c3aed", "from": t0, "to": j}],
                    "hlines": [{"price": target, "text": "Target", "color": "#16a34a" if dirn == "up" else "#e11d48", "from": j, "to": j + 30}],
                    "labels": [{"i": j, "text": "Breakout", "pos": "below" if dirn == "up" else "above", "color": "#2563eb"}]}
            score = len(seq) + (2 if res == "target" else 0) + (1 if not imperfect else 0)
            e = make(ex, sym, cs, "rectangle", a, b, t0, j, kind, " ".join(s), score, draw)
            e["span"] = (t0, j)
            found.append(e)
    best = []
    for e in sorted(found, key=lambda e: e["score"], reverse=True):
        if all(e["span"][1] < o["span"][0] or e["span"][0] > o["span"][1] for o in best):
            best.append(e)
    for e in best:
        e.pop("span", None)
    return best


def scan(series):
    found = defaultdict(list)
    for ex, sym, cs in series:
        is_index = sym in ("NIFTY", "BANKNIFTY")
        found["double-top"] += double_tops(ex, sym, cs, is_index)
        found["double-bottom"] += double_tops(ex, sym, cs, is_index, bottom=True)
        found["head-shoulders"] += head_shoulders(ex, sym, cs, is_index)
        found["inverse-head-shoulders"] += head_shoulders(ex, sym, cs, is_index, inverse=True)
        found["flag-pole"] += flags(ex, sym, cs, is_index)
        conv = converging(ex, sym, cs, is_index)
        found["triangles"] += conv["triangles"]
        found["wedges"] += conv["wedges"]
        found["support-resistance"] += support_resistance(ex, sym, cs, is_index)
        found["triple-top"] += triple_tops(ex, sym, cs, is_index)
        found["triple-bottom"] += triple_tops(ex, sym, cs, is_index, bottom=True)
        found["cup-handle"] += cup_handle(ex, sym, cs, is_index)
        found["rectangle"] += rectangles(ex, sym, cs, is_index)
    return found

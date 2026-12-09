"""Checks that every textbook diagram on the site passes the detector rules,
and that every 'Does not count' variant fails them.

Usage:  node tools/export.js <site> diagrams.json && python3 scripts/test_diagrams.py diagrams.json
"""
import json
import sys

import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import patterns as P  # noqa: E402

# Variants that are drawn on purpose with a different rule set.
OPTIONS = {
    "Nison version: P3 above midpoint": {"strict": False},
    "Nison version: P3 below midpoint": {"strict": False},
    "No gaps (crypto / intraday)": {"need_gaps": False},
}
# Drawn shapes that the detector rejects on purpose (filtered as "do not trade").
EXPECT_NO_HIT = {"Too long (over 10%)"}

data = json.load(open(sys.argv[1]))
fails = 0
for d in data:
    det = P.DETECTORS[d["topic"]]
    cs = d["candles"]
    opts = OPTIONS.get(d["title"], {})
    if d["topic"] == "inside-bar":
        idx = d["end"] + 1 if d["end"] + 1 < len(cs) else d["end"]
    else:
        idx = d["end"]
    hit = det(cs, idx, **opts) if idx < len(cs) else None
    expect = d["kind"] != "invalid" and d["title"] not in EXPECT_NO_HIT
    ok = bool(hit) == expect
    if not ok:
        fails += 1
    print(("PASS" if ok else "FAIL"), d["topic"], "|", d["title"], "|", d["kind"], "|", hit)
print("\n%d checked, %d failed" % (len(data), fails))
sys.exit(1 if fails else 0)

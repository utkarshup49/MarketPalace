# Screener research (Lab > Research)

Technical-only study of the screener's checklist: every liquid NSE stock, every day since 2019,
followed for 15 sessions. Output: `data/research/study.js`, shown at `lab.html#research`.
Not run by any Action; re-run by hand (about 25 minutes, 4 cores). Big files go to `$RESEARCH_DIR`
(default `/tmp/mp-research`).

    pip install yfinance pandas numpy
    python scripts/research/download.py        # daily candles since 2018, all NSE stocks (~6 min)
    python scripts/research/build_dataset.py   # features, outcomes, checklist replay per stock-day (~15 min)
    python scripts/research/real_picks.py      # grades data/screener/history.json picks
    python scripts/research/exits.py           # stop/target grid
    python scripts/research/study.py           # writes data/research/study.js

`study.py` holds the proposed checklists (rules were picked on 2019-2023 only). Its `ml` and `wf`
numbers were measured separately (a gradient-boosting model and the same rule search run on
2019-2021) and are copied in by hand.

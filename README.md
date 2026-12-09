# MarketPractice: Learn

A static learning section for technical analysis: candlestick patterns, chart
patterns, support/resistance and indicators. Each pattern page lists the full
conditions (prior trend, shape rules, confirmation, entry, stop loss, target,
failure cases), a textbook diagram, real-world variations, and a slot for real
chart examples.

Rules follow Zerodha Varsity module 2 first; Nison, Murphy, Bulkowski and Wilder
where Varsity is silent. Differences are called out on each page.

## Learning features
- Every topic is open at any time. Each is split into short steps with "Got it" ticks.
- Checkpoints: a "spot the variations" drill and a quiz on each topic, plus a Practice page with mixed chart games.
- XP, levels, a daily XP goal, day streaks, 3 mastery stars per topic and badges.
- Spaced revision: tick "I revised this today" on a topic. It reminds you after 1 day, then 3, 7, and then at least every 15 days.
  The clock restarts from your last tick, even an early one. Each topic shows the revision count, last tick, days since, days to go and next date.
  Due topics show in a popup when you open the site, on the dashboard and in the sidebar.
- Mistake journal (`#mistakes`): every wrong answer comes back for review after 1, 3, 7 and 15 days; 3 right in a row = fixed.
- Weekly report (`#report`): accuracy by pattern, worst first, compared with last week.
- Dark mode (the ☾/☀ button: auto, then dark or light) and an installable offline app (`manifest.webmanifest`, `sw.js`).
- All saved data goes through `js/store.js` (`MP.store`), the single place device sync plugs into. Answers go through `MP.track.answer` (`js/track.js`).
- Extra pages live in `js/pages/*.js` and register with `MP.page({ id, title, nav, render })`.

## Run it
No build step. Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

## Publish on GitHub Pages
Push this folder to a repo, then Settings → Pages → Deploy from branch → `main` / root.

## Files
- `js/content/*.js` – all lesson text and diagram definitions (edit here)
- `js/chart.js` – SVG candlestick renderer; `js/indicators.js` – SMA/EMA/RSI/MACD/Bollinger maths
- `data/examples.js` – real chart examples (empty until you run the finder)
- `scripts/patterns.py` – the candlestick rules in code, with every tolerance in `RULES`
- `scripts/chart_finders.py` – chart-pattern and support/resistance finders
- `scripts/find_examples.py` – scans Nifty 50 stocks and indices and fills `data/examples.js`
- `scripts/test_diagrams.py` – checks every textbook diagram passes the coded rules
  and every "Does not count" variant fails them

## Filling the real examples
Needs internet access to Yahoo Finance:

    pip install yfinance
    python scripts/find_examples.py --per-pattern 15 --years 5

Each example is saved as "unchecked". Open it on TradingView (the page links it),
confirm it, and set `"verified": true` in `data/examples.js`. Verified examples
are kept on the next run. Chart patterns and support/resistance are found by
`scripts/chart_finders.py` (tolerances in its `RULES`). Indicator examples are not auto-detected yet.
Use `--only candles` or `--only charts` to refresh one group and keep the other.

## Practice on real charts
The Practice page (`#practice`) has modes that use **real NSE prices** bundled in `data/market/`:
Nifty, Bank Nifty and Nifty 50 stocks, daily (about 6 years) and hourly (about 2 years, Yahoo's limit).
The stock and date stay hidden until you answer. Each mode lives in `js/practice/<mode>.js`
and saves through `MP.store` only.

Refresh the data (needs Yahoo Finance access):

    pip install yfinance
    python scripts/build_market_data.py            # all symbols, about a minute
    python scripts/build_market_data.py --symbols RELIANCE NIFTY

Each symbol file also lists the pattern events found by the same rules as the lessons
(`scripts/patterns.py`, `scripts/chart_finders.py`). On hourly charts the prior-trend test uses
a 2% move over 8 candles instead of 5%, because 5% in 8 hours almost never happens; every other rule is the same.

## More real examples (volume, Fibonacci, pivots, VWAP, SuperTrend)

    python scripts/find_more_examples.py --cache /tmp/mpdata

Writes `data/examples-more.js`: 12-15 examples per topic and the 80-day pool for the
volume drill (`#volume-drill`). Daily NSE data for 6 years; VWAP uses 15-minute data,
which Yahoo only keeps for about 60 days, so re-running replaces those with recent days.
The maths in the script mirrors `js/indicators.js` (ATR/SuperTrend like TradingView,
VWAP like Varsity, pivots like Kite: a daily chart uses the previous month's levels).

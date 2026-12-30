# MarketPractice: Learn

A static learning section for technical analysis: candlestick patterns, chart
patterns, support/resistance and indicators. Each pattern page lists the full
conditions (prior trend, shape rules, confirmation, entry, stop loss, target,
failure cases), a textbook diagram, real-world variations, and a slot for real
chart examples.

Rules follow Zerodha Varsity module 2 first; Nison, Murphy, Bulkowski and Wilder
where Varsity is silent. Differences are called out on each page.

Patterns Varsity does not cover live in `js/content/candles-more.js` (tweezers, three white
soldiers / black crows, three inside and outside, kicker, rising/falling three methods) and
`js/content/chart-more.js` (cup and handle, triple top and bottom, rectangle). Their rules come
from Nison, Morris, Bulkowski (including his test results, which sometimes disagree with the
textbook), O'Neil and StockCharts, and each page says which source a rule comes from.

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
- Progress is stored in the browser (`js/store.js`) and works offline. Sign in with Google to sync it across devices (see below).

## Paper trading (`trade.html`)
A separate space, switched with **Learn | Trade** in the header. Fake money, real rules:
multiple accounts (India: NSE cash, F&O, MCX; crypto spot and perpetuals; US stocks), any starting
balance, add or withdraw funds, real charges, intraday square-off, F&O lots and expiries, crypto
leverage with liquidation and funding. Every market order's fill price can be typed in.
Stats: hit ratio, average R, expectancy, payoff, profit factor, drawdown, by market/strategy/tag.
- Code: `js/trade/` (rules, engine, feeds, data, stats, ui, ticket, pages), `css/trade.css`.
- Data: one store doc `ptrade`, an append-only event log (merged across devices in `js/sync.js`).
- Prices: Binance from the browser; Yahoo/NSE through `worker/price-proxy.js` (setup: `docs/price-proxy-setup.md`).
- Order screen search: instant, offline suggestions from `data/symbols/{nse,us}.js` (all NSE equities and US stocks/ETFs, refreshed weekly by `.github/workflows/refresh-symbols.yml`); typo-tolerant, keyboard friendly. Quote card with change, day and 52-week range, mini chart, market open/closed. Sizing by risk %, amount or max; stop chips in %, target chips in R; summary with total, break-even, profit at target, funding and option max loss.
- Plan and rules: `docs/paper-trading-plan.md`. Tests: `node scripts/test_trade.js`.

## Sync across devices (Google sign-in)
`js/sync.js` uses Firebase Auth (Google) and Firestore, both free on Firebase's Spark plan.
The site keeps working offline; when signed in, changes are pushed a moment later and other devices' changes
are merged in live. Merge rules: XP is counted per device and added up, ticks/badges/revision dates are combined,
best scores take the higher number. Sign-in only appears once `js/firebase-config.js` has a config.

One-time setup (Firebase console, https://console.firebase.google.com):
1. Create a project (Analytics not needed).
2. Build → Authentication → Get started → Sign-in method → Google → Enable → pick a support email → Save.
3. Authentication → Settings → Authorized domains → Add domain → `utkarshup49.github.io`.
4. Build → Firestore Database → Create database → Standard edition, a nearby location (e.g. Mumbai asia-south1) → production mode → Create.
5. Firestore → Rules → paste `firestore.rules` from this repo → Publish.
6. Project settings (gear) → General → Your apps → Web (`</>`) → register the app (no Hosting) → copy the `firebaseConfig` values into `js/firebase-config.js`.

The web config is public by design (it identifies the project; the Firestore rules protect the data), so it is fine to commit.
Sign-in needs http(s): use GitHub Pages or `python3 -m http.server` (localhost is authorized by default), not `file://`.

## Run it
No build step. Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

## Publish on GitHub Pages
Push this folder to a repo, then Settings → Pages → Deploy from branch → `main` / root.

## Files
- `js/store.js` – the one place data is saved; `js/sync.js` + `js/firebase-config.js` – Google sign-in sync; `firestore.rules` – cloud security rules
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
Use `--only candles` or `--only charts` to refresh one group and keep the other, or
`--topics id1 id2` to refresh only some topics. `--from-market` uses the bundled practice prices
in `data/market/` instead of downloading (the kicker is so rare on daily charts that it also
looks at the hourly files).

## Practice on real charts
The Practice page (`#practice`) has modes that use **real NSE prices** bundled in `data/market/`:
Nifty, Bank Nifty and Nifty 50 stocks, daily (about 6 years) and hourly (about 2 years, Yahoo's limit).
The stock and date stay hidden until you answer. Each mode lives in `js/practice/<mode>.js`
and saves through `MP.store` only.

Refresh the data (needs Yahoo Finance access):

    pip install yfinance
    python scripts/build_market_data.py            # all symbols, about a minute
    python scripts/build_market_data.py --symbols RELIANCE NIFTY

After adding a pattern, add its events without downloading anything:

    python scripts/build_market_data.py --from-bundle --topics tweezer cup-handle

Each symbol file also lists the pattern events found by the same rules as the lessons
(`scripts/patterns.py`, `scripts/chart_finders.py`). On hourly charts the prior-trend test uses
a 2% move over 8 candles instead of 5%, because 5% in 8 hours almost never happens; every other rule is the same.

## Forward test (`#forward`)

Call today's real Nifty 50 charts and get graded after 5, 10 or 20 sessions.
`scripts/build_forward.py` downloads the daily candles, finds today's patterns with the
lesson rules (no look-ahead) and writes `data/forward/`. The GitHub Action
`.github/workflows/forward-data.yml` runs it every weekday at 18:15 IST (backup run 22:00 IST)
and commits the new files; run it by hand from the Actions tab with "Run workflow".
Calls are saved in the `forward` store doc and synced per call.

    python scripts/build_forward.py

## Stock screener (`#picks`) and market stats (`#market`)

`scripts/build_screener.py` downloads ~3 years of daily candles for every NSE main-board stock
(the list in `data/symbols/nse.js`), then:

- **Picks**: every liquid stock (price over ₹20, over ₹5 crore traded a day) is scored on the daily
  and the weekly chart against the trade checklist (zone, pattern, trend before, volume, RSI, MACD,
  EMA, reward:risk, long-term trend) for four setups: bounce at support (RSI under 40), breakout
  (RSI over 60), rejected at resistance (RSI over 60) and breakdown (RSI under 40). The 10 best
  scores (5+ of 9) per setup are listed. No look-ahead.
- **Market stats**: one row per stock; the page builds top gainers/losers (1D/1W/1M/1Y), most active,
  volume shockers, 52-week highs/lows, RSI counts and breadth for Nifty 50 / Nifty 500 / all NSE.
- **Scanner sections** (`#picks/x/highs|lows|momentum|weekly`): new/near all-time highs (Yahoo history back to
  the 1990s, kept in `data/screener/ath.json` and adjusted for later splits/bonuses), 52-week highs/lows,
  20-day breakouts on volume, Bollinger squeezes, golden/death crosses, strength vs the Nifty, and weekly-chart
  signals, each list sorted by a 0-100 priority (how many signs of strength or weakness line up).
- **Past days**: each run also saves `data/screener/days/<date>.js` (that evening's picks and scanner lists);
  the last 23 trading days (about a month) are kept and shown in a date bar, with each stock's move since.
- **Live (provisional)**: `.github/workflows/screener-live.yml` runs `build_screener.py --live` every 30 minutes
  while the market is open (today's candle rebuilt from hourly prices) and force-pushes three JSON files to the
  `live-data` branch; the page reads them from raw.githubusercontent.com and shows them, marked provisional,
  until the evening run makes the day final.
- **Track record**: each pick is graded on the candles after it (target or stop first, in R).

Charts and "Replay the run-up" load live candles through the price proxy; each pick also opens the
paper trading order ticket (`trade.html#pick/<SYM>/<buy|sell>/<stop>/<target>`).
`.github/workflows/screener-data.yml` runs it every weekday at 18:30 IST (backup 22:15 IST); about 5 minutes.

    python scripts/build_screener.py                 # add --backfill 60 once to fill the track record

## More real examples (volume, Fibonacci, pivots, VWAP, SuperTrend)

    python scripts/find_more_examples.py --cache /tmp/mpdata

Writes `data/examples-more.js`: 12-15 examples per topic and the 80-day pool for the
volume drill (`#volume-drill`). Daily NSE data for 6 years; VWAP uses 15-minute data,
which Yahoo only keeps for about 60 days, so re-running replaces those with recent days.
The maths in the script mirrors `js/indicators.js` (ATR/SuperTrend like TradingView,
VWAP like Varsity, pivots like Kite: a daily chart uses the previous month's levels).

### Strategy tester (`#rule-test`)
Build a rule from menus (a pattern from the data files and/or RSI, MACD, moving-average, price-vs-MA,
volume and Bollinger conditions; long or short; stop, target, max hold; Zerodha charges and slippage)
and run it over every bundled chart. Signals are read on a candle's close and filled at the next open;
one trade at a time per symbol; a candle touching both stop and target counts as the stop.
Engine: `js/practice/ruletest-engine.js` (tests: `node scripts/test_ruletest.js`); page: `js/practice/ruletest.js`;
saved rules: `MP.store` doc `ruleTests`.

## Bar Replay (`replay.html`)

Practise sweep vs breakout calls on hidden real charts (NSE, crypto, softs/crude futures).
Pick market, timeframe (5m-1W) and scenario; the chart starts 20-60 bars before a detected
event with the name, dates and prices hidden (👁 shows them). Step, draw, switch to bigger
timeframes, then lock in a call (sweep / breakout / failed breakout / chop / no trade) with
entry type, stop, target and one of 5 conviction levels. The reveal shows the true label,
symbol, date and R. Reps go to the Bar Replay journal (with a screenshot kept on the device)
and the stats page (hit rate, rolling 20, average R, baseline, conviction over time).

- Detection rules: `js/replay/detect.js` (also shown on the page's Rules tab). Tests:
  `node scripts/test_replay_detect.js`.
- Candidates: `NODE_USE_ENV_PROXY=1 node scripts/build_replay.js [--only crypto|nse|fut] [--tf 1h,1d]`
  writes `data/replay/cands-<market>-<tf>.js`. Crypto candles are fetched by the browser from
  Binance (not stored); NSE uses `data/market` plus the 5m/15m archive in `data/replay/nse`.
- NSE 5m/15m: Yahoo serves 60 days only; `.github/workflows/replay-archive.yml` saves new days
  nightly (`scripts/archive_nse_intraday.js`). 5m covers Nifty, Bank Nifty and 10 big stocks.
- Chart: TradingView lightweight-charts 5.4 (Apache-2.0), vendored in `js/vendor/`.

## Lab (`lab.html`)

Indicator settings Lab: for every Nifty 50 stock on daily, 4-hour and hourly charts, about 360 EMA, SMA, MACD and RSI settings are ranked on the older 75% of the last 1,200 candles, then the top 5 and the standard setting are tested on the newest 25% (candles the ranking never saw). Verdicts, a heatmap of every setting and the Varsity checklist score of each trade are shown per stock. Results are pre-built: `node scripts/build_lab.js` (about 15 seconds) reads `data/market` and writes `data/lab/`. Re-run it after the market data is rebuilt.

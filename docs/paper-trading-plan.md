# Paper trading accounts: plan (2026-12-09)

Goal: a fake-money trading account that follows real market rules, so every
trade can be judged later (hit ratio, average R, expectancy, drawdown).
It is a separate space from the Learn section (`trade.html`), switched from the header.
The bar-replay paper mode in the practice section stays separate.

## Accounts
- Any number of accounts. Each has a kind, which fixes its currency and markets,
  like a real broker account:
  - India (INR): NSE cash (CNC delivery, MIS intraday), NSE F&O (index and stock
    futures and options), MCX futures (gold, silver, crude, natural gas, copper).
  - Crypto (USDT): spot, and USDT perpetual futures with 1-125x leverage.
  - US (USD): stocks and ETFs, long in a cash account, short in a margin account.
- Any starting balance. Add or withdraw funds at any time (tracked separately
  from trading P&L, so returns stay honest). Reset an account to start again.

## Orders
- Market, limit, stop-loss (SL) and SL-M orders. Pending orders fill from real
  candles when the price is reached (if a candle touches both stop and target, the stop counts).
- Every order shows the delayed price with its source and age, and the price
  can always be typed in instead ("I bought at 25.20").
- Each entry asks for a planned stop (needed for R) and optional target, a strategy
  tag and a reason. Optional automatic stop and target orders (one cancels the other).

## Market rules
- India cash: CNC can only sell what you hold (no overnight short). MIS allows
  short selling, uses 5x leverage (20% margin) and is squared off at 3:20 PM IST
  at the real 3:20 PM price, with the broker's ₹50 + GST square-off fee.
- India F&O: real lot sizes (index lots from the NSE January 2026 revision),
  NIFTY weekly expiry on Tuesday, monthly expiry on the last Tuesday. Option buyers
  pay the premium; option sellers and futures block margin. SPAN margin cannot be
  computed in the browser, so margin is an editable % of contract value
  (defaults: index 12%, stock 20%). Expired contracts settle at intrinsic value.
- MCX: futures with real lot multipliers (GOLD 1 kg quoted per 10 g, etc.), margin %,
  expiry date chosen by you from the MCX contract list.
- Crypto perpetuals: isolated or cross margin, Binance's liquidation formula
  with tier-1 maintenance margin, real funding every 8 hours from Binance's
  history, maker 0.02% / taker 0.05% fees. Spot fee 0.1%.
- US: zero commission, SEC fee 0.00206% on sells; short only in a margin account (50% margin).
- Charges for India follow zerodha.com/charges as of Dec 2026 (STT 0.05% futures,
  0.15% options sell side from 1 April 2026; exchange, SEBI, stamp duty, GST, DP charge).
  Charges can be switched off per account.

## Prices (delayed is fine, never invented)
- Crypto: Binance public API, straight from the browser (live).
- NSE stocks and indices, US stocks: Yahoo Finance (NSE about 1-15 min delayed,
  US 15 min) through a small free Cloudflare Worker (`worker/price-proxy.js`), because
  browsers cannot call Yahoo directly. Setup steps: `docs/price-proxy-setup.md`.
- NSE option and futures prices, MCX: no reliable free feed. The worker tries NSE's
  own website (often blocked for cloud servers); otherwise you type the price.
- Each price shows its source and time.

## Journal and stats
- A trade = a position from open to fully closed. Journal: entry reason, strategy,
  planned stop/target, exit note, mistakes, 1-5 rating.
- Stats per account, market, strategy and period: trades, hit ratio, average win and loss,
  payoff ratio, average R, expectancy (R and money), profit factor, max drawdown,
  streaks, charges paid, % of trades with a planned stop, and an equity curve.

## Storage and sync
- One store doc `ptrade` as an append-only event log (orders, fills, funds,
  funding, settlements). Account state is rebuilt from the log, so devices merge by
  combining events, and nothing is lost.

## Phases
1. Accounts, funds, manual mode, India cash, crypto spot and perpetuals, journal, stats.
2. India F&O, MCX, US stocks. (All built in the first PR as far as data allows.)
3. Later: live NSE option chain from a paid feed if wanted, MCX live prices, options greeks.

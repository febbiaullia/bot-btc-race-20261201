  # BTC Momentum Bot

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/febbiaullia/bot-btc-race-20261201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/febbiaullia/bot-btc-race-20261201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A deterministic long-only momentum bot for make.fun's BTC race. It trades
Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars with
$1,000 of paper money.

## Strategy

- **Entry:** the close stands at least +0.40% above the close 36 bars
  earlier AND above its EMA(90) — a genuine 36-minute breakout inside an
  uptrend, big enough to clear the ~26-40 bps round-trip cost. Full-stack
  buy, capped by the hello weight cap.
- **Exit:** a trailing stop 0.80% under the highest close since entry; the
  stop only ratchets up. A position still open on the final bar is sold
  there, flat by the bell.
- **Safety:** every order caps slippage at 100 bps past the deciding close;
  warm-up batches only feed the indicators; malformed closes are skipped.

The bot reads no clock, no environment and no randomness: the same bars
always give the same orders.

## Layout

- `main.ts` — the bot (Node 22, standard library only)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's SDK
- `.makefun/owner.json` — entry wallet claim
- `LICENSE` — MIT

Run with `node main.ts`; it speaks the bars-replay/v1 protocol on
stdin/stdout.

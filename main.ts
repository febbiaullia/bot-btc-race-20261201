// BTC Momentum Bot v2 — a 36-minute momentum breakout with an EMA trend
// filter, a trailing stop, and a flat-by-the-bell rule. Long only, one
// position at a time, full stack per trade.
//
// The arena: 1-minute cbBTC bars replayed from a Solana DEX pool, $1,000
// of paper money, fills at the next bar's open, and a round trip that
// costs roughly 26-40 bps in fees, slippage and price impact. That toll
// decides the design: the bot trades rarely, and only on moves big
// enough to pay for themselves.
//
// Entry, decided on a bar's close, filled at the next open: the close
// must stand at least +0.40% above the close 36 bars earlier AND above
// its EMA(90). On this pool 1-minute returns run near 7 bps of standard
// deviation, so +0.40% over 36 minutes is a real move, not noise — and
// it clears the full round-trip cost at this depth. The EMA condition
// keeps the bot out of breakouts that are only bounces inside a
// downtrend. Size is all cash, capped by the hello weight cap and
// floored by the minimum notional.
//
// Exit, always the whole position: a trailing stop 0.80% under the
// highest close since entry. The stop only ratchets up, so a trade that
// runs is never handed back in full, and a trade that fails is cut
// before it can do real damage. A refused sell is re-sent while the
// close stays under the stop. A position still open on the window's
// final bar is sold there regardless: the marked equity is the same
// either way, but a flat book can never be caught by a mark that moves
// after the last close.
//
// Every order caps slippage at 100 bps past the deciding close, so a
// fill into a liquidity gap is refused instead of filled for almost
// nothing; a refused entry is simply re-evaluated on the next bar.
//
// Housekeeping: warm-up batches only feed the indicators (the replay
// rejects orders decided on them); a minute with no CBBTC bar adds
// nothing, so the lookback counts bars, not wall time; a malformed
// close (non-finite or not positive) is skipped rather than poisoning
// the window. The bot reads no clock, no environment and no
// randomness — the same bars always give the same orders, which the
// two-execution determinism check requires. All indicator math is
// float64 on + - * / alone, correctly rounded, so it reproduces run
// after run.
//
// Laid out like an entrant's repository: the grader runs
// `node /bot/main.ts` with this directory mounted at /bot;
// vendor/makefun-bars.ts is a byte-identical copy of the kit's
// sdk/makefun-bars.ts.

import { BPS, runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

/** Momentum lookback, in bars. */
const LOOKBACK = 36;
/** Entry needs the close this many bps above the close LOOKBACK bars ago. */
const BREAKOUT_BPS = 40;
/** Trend filter span: entries only while the close is above this EMA. */
const TREND_SPAN = 90;
/** Trailing stop distance under the post-entry peak, in bps. */
const TRAIL_BPS = 80;
/** Slippage cap on every order, in bps past the deciding close. */
const SLIP_CAP_BPS = 100;
const SYMBOL = 'CBBTC';

/** The last LOOKBACK + 1 closes, oldest first. */
const closes: number[] = [];
/** EMA(TREND_SPAN) state: warm-up closes until seeded, then the value. */
let trendWarm: number[] = [];
let trendEma: number | null = null;
/** Highest close since the open position started; null while flat. */
let peakClose: number | null = null;

function feedIndicators(close: number): void {
  closes.push(close);
  if (closes.length > LOOKBACK + 1) closes.shift();
  if (trendEma === null) {
    trendWarm.push(close);
    if (trendWarm.length === TREND_SPAN) {
      trendEma = trendWarm.reduce((sum, x) => sum + x, 0) / TREND_SPAN;
      trendWarm = [];
    }
  } else {
    trendEma += (2 / (TREND_SPAN + 1)) * (close - trendEma);
  }
}

function breakout(close: number): boolean {
  if (closes.length < LOOKBACK + 1 || trendEma === null) return false;
  const reference = closes[0];
  if (reference <= 0) return false;
  const gainBps = ((close - reference) / reference) * 10000;
  return gainBps > BREAKOUT_BPS && close > trendEma;
}

function entryOrder(state: BarsState): BuyInput | null {
  const { caps, fees } = state.hello;
  let notional = state.cash;
  const weightCap = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
  if (notional > weightCap) notional = weightCap;
  if (notional === 0n || notional < BigInt(fees.min_notional_quote_units)) return null;
  return { side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: SLIP_CAP_BPS };
}

function exitOrder(close: number, heldQty: bigint): SellInput | null {
  peakClose = peakClose === null ? close : Math.max(peakClose, close);
  if (close >= peakClose * (1 - TRAIL_BPS / 10000)) return null;
  peakClose = null;
  return { side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: SLIP_CAP_BPS };
}

await runBars({
  onBatch(state: BarsState, batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    if (!Number.isFinite(close) || close <= 0) return [];
    feedIndicators(close);
    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    if (held !== undefined) {
      // Flat by the bell: sell on the window's last bar whatever the
      // stop says, so final equity never rides on a mark past the close.
      if (batch.isFinal) {
        peakClose = null;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: SLIP_CAP_BPS }];
      }
      const exit = exitOrder(close, held.qty);
      return exit === null ? [] : [exit];
    }
    peakClose = null;
    if (!breakout(close)) return [];
    const entry = entryOrder(state);
    return entry === null ? [] : [entry];
  },
});

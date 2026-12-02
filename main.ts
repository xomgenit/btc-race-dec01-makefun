// cbBTC/USDC few-trade momentum rider for agent-fun/bars-replay/v1.
//
// Design (from backtests on the published dev window only):
// - Entry: trailing-return momentum. Buy when the close is at least
//   ENTRY_BPS above the close LOOK bars ago AND price sits above a rising
//   slow EMA (trend filter). One position at a time, ~98% of cash.
// - Exit: trailing stop TRAIL_BPS below the highest close since entry;
//   once the peak gain reaches LOCK_AT_BPS the trail tightens to
//   LOCK_TRAIL_BPS to lock profit. A HARD_BPS stop below the fill price
//   caps any single trade's loss.
// - Discipline: at most MAX_TRADES round trips, a long COOLDOWN after
//   every exit, no re-chasing. A tiny fallback buy late in the window
//   guarantees the at-least-one-trade guardrail.
// - Deterministic: no clock, no network, no randomness. Position state is
//   derived from the account every batch, so a rejected order simply
//   re-fires on the next bar.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const LOOK = 45; // trailing-return lookback, bars
const ENTRY_BPS = 50; // required trailing gain to enter
const TRAIL_BPS = 75; // trailing stop below peak close
const LOCK_AT_BPS = 120; // peak gain that tightens the trail
const LOCK_TRAIL_BPS = 40; // tightened trail after LOCK_AT_BPS
const HARD_BPS = 220; // hard stop below entry fill price
const COOLDOWN = 240; // bars to sit out after an exit
const MAX_TRADES = 2; // round trips allowed
const EMA_N = 120; // slow EMA period for the trend filter
const SLOPE_BARS = 60; // EMA slope lookback
const WARMUP = 60; // bars of history before any decision
const MAX_SLIPPAGE_BPS = 150;
const MAX_IMPACT_BPS = 25; // cap on our own price impact when sizing
const FALLBACK_SEQ = 1300; // guardrail fallback trigger
const FALLBACK_NOTIONAL = 5_000_000n; // 5 USDC in quote units

const closes: number[] = [];
let entryPrice = 0; // fill price (scaled) of the open position, 0 = flat
let peakClose = 0; // highest close since entry
let cooldownUntil = -1;
let roundTrips = 0;
let fillsSeen = 0;
let lastBarSeq = -1;

function ema(vals: number[], n: number): number {
  const k = 2 / (n + 1);
  let e = vals[0]!;
  for (let i = 1; i < vals.length; i++) e = vals[i]! * k + e * (1 - k);
  return e;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // Learn from fills first: entry price comes from the actual fill.
    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      fillsSeen++;
      if (f.side === 'buy') {
        entryPrice = Number(BigInt(f.price));
        peakClose = entryPrice;
      } else {
        entryPrice = 0;
        peakClose = 0;
      }
    }

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return []; // missing bar: never decide on stale data
    const close = Number(BigInt(bar.c));
    closes.push(close);
    lastBarSeq = batch.seq;

    if (state.warmingUp) return []; // warm-up batches: history only
    if (batch.seq < WARMUP) return [];

    const pos = state.positions.get(SYMBOL);
    const held = pos !== undefined && pos.qty > 0n;

    if (held) {
      if (entryPrice === 0) entryPrice = close; // position without a seen fill: anchor here
      if (close > peakClose) peakClose = close;
      const gainBps = ((peakClose - entryPrice) / entryPrice) * 10_000;
      const trail = gainBps >= LOCK_AT_BPS ? LOCK_TRAIL_BPS : TRAIL_BPS;
      const trailHit = close < peakClose * (1 - trail / 10_000);
      const hardHit = close < entryPrice * (1 - HARD_BPS / 10_000);
      if (trailHit || hardHit) {
        cooldownUntil = batch.seq + COOLDOWN;
        roundTrips++;
        return [{ side: 'sell', symbol: SYMBOL, qty: pos!.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat. Guardrail fallback: guarantee at least one trade.
    if (batch.seq >= FALLBACK_SEQ && fillsSeen === 0) {
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: FALLBACK_NOTIONAL, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    if (batch.seq < cooldownUntil || roundTrips >= MAX_TRADES) return [];
    if (closes.length <= LOOK) return [];

    const ref = closes[closes.length - 1 - LOOK]!;
    if (close <= ref * (1 + ENTRY_BPS / 10_000)) return [];

    // Trend filter: above a rising slow EMA once enough history exists.
    if (closes.length >= EMA_N + SLOPE_BARS) {
      const slowNow = ema(closes.slice(-EMA_N * 2), EMA_N);
      const slowOld = ema(closes.slice(-EMA_N * 2 - SLOPE_BARS, -SLOPE_BARS), EMA_N);
      if (close < slowNow || slowNow < slowOld) return [];
    }

    let notional = (state.cash * 98n) / 100n;
    if (notional < 1_000_000n) return []; // below the 1 USDC minimum
    // Size against pool depth: never let our own price impact exceed
    // MAX_IMPACT_BPS at the latest close's depth, so a thin race-window
    // pool cannot turn the fill into a self-inflicted loss.
    const impact = state.impactBps(SYMBOL, notional);
    if (impact !== null && impact > BigInt(MAX_IMPACT_BPS)) {
      notional = (notional * BigInt(MAX_IMPACT_BPS)) / impact;
      if (notional < 1_000_000n) return [];
    }
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});

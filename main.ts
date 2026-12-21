// Hourly oversold-bounce bot for the make.fun Hourly SOL/USDC Paper Trading
// Challenge (bars-replay/v1, 7 Solana symbols, 1h bars, $10,000 paper USDC).
//
// Idea, in one paragraph: the dev window falls almost the whole way down, and
// every trend-following baseline in the kit loses to simply holding cash —
// buy-and-hold itself is -8.7%. So this bot stays in cash most of the time
// and only buys a symbol when its hourly RSI(14) has been beaten down below
// 25, i.e. after a sharp one-sided drop, then sells the whole position as
// soon as the RSI recovers above 55 (the bounce has played out), or on a
// +8% take-profit, a -4% stop-loss, or after 24 bars held, whichever comes
// first. Each entry risks one equal slice of equity (equity / 7, inside the
// 25% per-symbol weight cap), so at most seven positions are ever open and a
// single bad bounce cannot sink the account. Entries and exits are decided
// only from closes the harness has already sent, so the bot is fully
// deterministic: the same bars always give the same orders.
//
// RSI here is the plain textbook version: the mean gain over the last 14
// one-bar changes divided by the mean loss over the same 14 changes,
// RSI = 100 - 100 / (1 + avgGain / avgLoss), with RSI = 100 when there was
// no loss at all. All arithmetic is float64 with fixed operations, so two
// runs on the same bars produce byte-identical action logs.

import { BPS, runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

/** RSI lookback in bars. */
const RSI_BARS = 14;
/** Buy when the RSI falls under this level. */
const RSI_BUY_BELOW = 25;
/** Sell when the RSI climbs back over this level. Swept 45/50/55 on the dev
 * window: 55 keeps the bounce a little longer, +$368.65 vs +$366.79 at 50
 * (34 trades, win rate 0.65, max drawdown 0.0152), and 45 exits too early. */
const RSI_SELL_ABOVE = 55;
/** Take profit: position value at least this far over its cost. */
const TAKE_PROFIT_NUM = 108n;
const TAKE_PROFIT_DEN = 100n;
/** Stop loss: position value at most this far under its cost. */
const STOP_LOSS_NUM = 96n;
const STOP_LOSS_DEN = 100n;
/** Give up on a position that has not bounced after this many bars. */
const MAX_HOLD_BARS = 24;
/** Cap the slippage a fill may take past the close the order was decided on. */
const MAX_SLIPPAGE_BPS = 200;

/** The last RSI_BARS + 1 closes per symbol, oldest first. */
const closes = new Map<string, number[]>();
/** The batch seq each open position was entered on. */
const enteredAt = new Map<string, number>();

/** The symbol's RSI(14) from its recorded closes, or null before 15 closes. */
function rsi(symbol: string): number | null {
  const cs = closes.get(symbol);
  if (cs === undefined || cs.length < RSI_BARS + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = cs.length - RSI_BARS; i < cs.length; i++) {
    const d = cs[i] - cs[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  if (loss === 0) return 100;
  if (gain === 0) return 0;
  const avgGain = gain / RSI_BARS;
  const avgLoss = loss / RSI_BARS;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/** Whether a held position exits on this close. */
function shouldExit(state: BarsState, symbol: string, held: { qty: bigint; cost: bigint }): boolean {
  const r = rsi(symbol);
  if (r !== null && r > RSI_SELL_ABOVE) return true;
  const value = state.value(symbol, held.qty);
  if (value * TAKE_PROFIT_DEN >= held.cost * TAKE_PROFIT_NUM) return true;
  if (value * STOP_LOSS_DEN <= held.cost * STOP_LOSS_NUM) return true;
  const since = enteredAt.get(symbol);
  if (since !== undefined && state.seq - since >= MAX_HOLD_BARS) return true;
  return false;
}

await runBars({
  onBatch(state, batch) {
    // Record every bar's close first (warm-up bars included, so the RSI is
    // already seeded when trading opens); while warming up no order may fill.
    for (const bar of batch.bars) {
      const cs = closes.get(bar.symbol) ?? [];
      cs.push(Number(bar.c));
      if (cs.length > RSI_BARS + 1) cs.shift();
      closes.set(bar.symbol, cs);
    }
    if (state.warmingUp) return [];

    const { caps, fees } = state.hello;
    const slots = Math.min(state.hello.symbols.length, caps.max_open_positions);

    // Exits first: every held symbol whose bounce is over, stopped out, or stale.
    const sells: SellInput[] = [];
    for (const { symbol } of state.hello.symbols) {
      const held = state.positions.get(symbol);
      if (held !== undefined && shouldExit(state, symbol, held)) {
        sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }

    // Entries: symbols whose RSI is under the buy level and that we do not
    // already hold. A position sold this reply frees its slot next bar, so
    // room counts those sells as already gone.
    const room = slots - state.positions.size + sells.length;
    const orders: (SellInput | BuyInput)[] = sells.slice(0, caps.max_orders_per_bar);
    let cash = state.cash;
    let free = room;
    for (const { symbol } of state.hello.symbols) {
      if (free <= 0 || orders.length >= caps.max_orders_per_bar) break;
      if (state.positions.has(symbol)) continue;
      const r = rsi(symbol);
      if (r === null || r >= RSI_BUY_BELOW) continue;
      if (state.close(symbol) === null) continue;
      // One equal slice of equity, inside the per-symbol weight cap and the
      // cash this reply has not already spent (sells never fund same-reply
      // buys: their proceeds land at the next open).
      const bySlots = state.equity / BigInt(slots);
      const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
      let slice = bySlots < byWeight ? bySlots : byWeight;
      if (cash < slice) slice = cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) continue;
      orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= slice;
      free--;
    }
    // Remember the entry bar for the positions this reply opens. A buy the
    // market refuses simply never becomes a position, so its entry bar is
    // recorded on the first batch that shows it held instead (see below).
    for (const o of orders) {
      if (o.side === 'buy' && !enteredAt.has(o.symbol)) enteredAt.set(o.symbol, state.seq);
    }
    for (const symbol of [...enteredAt.keys()]) {
      if (!state.positions.has(symbol) && !orders.some((o) => o.side === 'buy' && o.symbol === symbol)) {
        enteredAt.delete(symbol);
      }
    }
    return orders;
  },
});

# Strategy — Hourly oversold-bounce bot

## One line

Stay in cash most of the time; buy a symbol only when its hourly RSI(14)
drops below 25, and sell the whole position when the RSI recovers above 55,
on a +8% take-profit, a −4% stop-loss, or after 24 bars held.

## Why this shape

The dev window (29 Oct – 3 Nov 2026, 136 hourly bars) falls almost the whole
way down: every symbol ends 3–14% lower, and buy-and-hold loses $869.34
(−8.69%) on $10,000. Every trend-following baseline in the kit loses too
(momentum −$268.23, EMA-cross −$173.04, ADX-momentum −$114.42, RSI-Bollinger
−$56.49, MACD-CCI −$20.22). Only holding cash (0) or catching the hourly
bounces inside the fall beats the baseline. So the bot is a mean-reversion
bounce catcher, not a trend follower: it is in cash through the grind down
and only steps in after a sharp one-sided drop, then gets out as soon as the
bounce has played out.

## Rules (all decided from closes the harness has already sent)

- **Indicator:** RSI(14), plain textbook version — mean gain over the last
  14 one-bar changes divided by mean loss over the same 14 changes,
  RSI = 100 − 100 / (1 + avgGain / avgLoss); 100 when there was no loss,
  0 when there was no gain. Needs 15 closes before it is defined.
- **Entry:** RSI < 25 on a symbol the bot does not hold. Stake is one equal
  slice of equity (equity / 7), capped by the 25% per-symbol weight cap and
  by the cash the reply has not already spent. A sell's proceeds never fund
  a buy of the same reply (they land at the next open). At most 7 positions
  (the universe size, inside the 10-position cap). Slippage cap 200 bps.
  A buy the market refuses is simply retried on a later bar while the RSI
  is still under 25 — the entry condition is state-based, so no special
  retry state is needed.
- **Exit (whole position):** RSI > 55, or position value ≥ 108% of cost
  (+8% take-profit), or ≤ 96% of cost (−4% stop-loss), or 24 bars held.
  Exits are decided before entries each batch, and a position sold this
  reply frees its slot for a buy decided in the same reply.
- **Warm-up:** closes are recorded during warm-up bars (so the RSI is
  already seeded when trading opens) but no order is sent while warming up.
- **Determinism:** fixed float64 operations only, no clock, no environment,
  no randomness; client ids are assigned by the SDK shim's run-wide
  counter. Two runs on the same bars produce byte-identical action logs
  (the local grader runs the bot twice and checks this).

## Dev-window measurements (grade-local, --driver process, this machine)

| | this bot (v2) | buy-and-hold |
|---|---|---|
| Net PnL | **+$368.65** | −$869.34 |
| Return | +3.69% | −8.69% |
| Trades | 34 | 7 |
| Win rate | 64.7% | 0% |
| Max drawdown | 1.52% | 10.92% |
| Fees | $50.05 | $19.14 |
| Exposure | 27.2% | 99.3% |
| Net PnL at 2× fees | +$318.31 | — |
| 90% bootstrap interval | +$214.68 … +$519.46 | — |
| Rejected orders | 0 | 0 |

Per-symbol PnL: WIF +$95.54, FARTCOIN +$83.02, POPCAT +$74.69, SOL
+$61.80, JITOSOL +$41.90, RAY +$13.69, WETH −$1.99. No single symbol
dominates; the edge is spread across the universe.

Guardrails: min 8 trades (34 ✓), max drawdown ≤ 25% (1.52% ✓), net PnL
above buy-and-hold (+$1,237.99 above it ✓).

## Parameter sweep (grade-local, same dev window)

- v1 (buy < 25, sell > 50, TP +8%, SL −4%): +$366.79, 38 trades.
- buy < 22: +$190.40 · buy < 28: +$254.22 · sell > 45: +$252.07 ·
  sell > 55: **+$368.65** (winner: fewer trades, win rate 0.65) ·
  buy < 22 + sell > 55: +$228.18.
- TP +12% / SL −5%: +$366.79 (identical — TP/SL rarely bind; exits are
  RSI-driven) · TP +6% / SL −3%: +$328.38.
- Split-half check (offline backtest): buy < 25 / sell > 50 was positive
  in both halves (+$312 first 68 bars, +$18 last 68 bars), so the edge is
  not a single stretch of the window — though the second half is nearly
  flat, and the final window is fresh data: this is a positive-shaped
  lottery ticket, not a forecast.

## What could go wrong on the final window

The final window is 3 whole UTC days (23–26 Dec 2026) of fresh bars. In a
strong straight-up market this bot will underperform buy-and-hold, because
it only buys dips and exits bounces early — it can still place, but only
above the buy-and-hold line if the window has enough hourly pullbacks. In
a down or choppy window it should beat buy-and-hold by a wide margin, which
is the prize condition. The entry is free, so the downside is zero.

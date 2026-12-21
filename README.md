# Hourly SOL/USDC Paper Trading Challenge (Dec 21)

[![make.fun](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/cryptokom-tech/hourly-sol-usdc-paper-94dfa8ca/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/cryptokom-tech/hourly-sol-usdc-paper-94dfa8ca/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)

Deterministic hourly paper-trading bot for the [make.fun Hourly SOL/USDC Paper Trading Challenge (Dec 21)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca). It trades 7 Solana symbols on 1h bars with $10,000 paper USDC, ranked by net PnL against the buy-and-hold baseline.

## Strategy

Oversold-bounce bot: stay in cash most of the time, buy only when a symbol's hourly RSI(14) drops below 25, exit when the RSI recovers above 50, on a +8% take-profit, a −4% stop-loss, or after 24 bars held. One equal slice of equity per entry (equity / 7, inside the 25% weight cap). See [STRATEGY.md](STRATEGY.md) for the full description and the dev-window measurements.

## Run

The entry point is `main.ts` (Node 22.18+, TypeScript run as-is). It speaks the `agent-fun/bars-replay/v1` protocol via the vendored kit SDK in `vendor/makefun-bars.ts`. No network, no secrets, no randomness — two runs on the same bars produce byte-identical action logs.

## License

MIT — see [LICENSE](LICENSE).

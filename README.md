# btc-race-dec01-makefun

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/xomgenit/btc-race-dec01-makefun/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/xomgenit/btc-race-dec01-makefun/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A disciplined few-trade trend rider for cbBTC/USDC on 1-minute bars: it waits for a confirmed EMA alignment (fast above slow, slow rising) before committing nearly all cash to a single long ride, protects the position with a wide trailing stop plus a hard stop, then sits out a long cooldown instead of chasing. Round trips are capped so fees and slippage cannot grind the account down, and a tiny fallback trade late in the window guarantees the at-least-one-trade guardrail. Everything is deterministic: no clock, no network, no randomness.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=x90fkarn&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>

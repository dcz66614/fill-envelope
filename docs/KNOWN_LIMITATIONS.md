# Known limitations

- The model analyzes a single instrument and one OHLC bar. It assumes continuous motion between prices during the bar. Orders generated after Close belong to a later bar.
- Supported order types are MARKET (at Open), STOP (stop-market), and LIMIT. A scenario has either one pending entry or one existing position, with up to two OCO exits and an integer quantity.
- Full-quantity touch fills abstract away order queue and liquidity. Partial fills, slippage, commissions, spreads, financing costs, and market impact are outside the model.
- `UNKNOWN_FROM_OHLC` is the only value of `actualFillTruth`. The envelope and replay paths describe feasible modeled outcomes. Even a single modeled outcome leaves the actual execution unknown.
- Above the search state budget, `UNKNOWN_LIMIT` reports the visited-state count and leaves the envelope empty. The independent Oracle covers small price ranges and serves as a test reference.

## Tested platforms

| Platform | Browser | Status |
| --- | --- | --- |
| Linux x64 | Chromium, headless via Playwright | PASS |
| Linux x64 | Other browsers | NOT_TESTED |
| Windows | All browsers | NOT_TESTED |
| macOS | All browsers | NOT_TESTED |

Browser coverage includes the production preview, FE-A through FE-F, an offline FE-C run, and a FE-C JSON round trip. See [offline and privacy evidence](../evidence/offline/).

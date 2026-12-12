# FillEnvelope / 成交包络

FillEnvelope shows the range of modeled order fills and gross P&L consistent with a single OHLC bar.

FillEnvelope 展示与单根 OHLC K 线一致的模型成交结果及毛盈亏范围。

## English

FillEnvelope explores the reachable event graph of continuous intrabar price paths. It displays the fill and P&L envelope, replays best and worst witnesses (including non-monotone paths), and shows the two canonical paths for comparison. An independent Python tick-grid Oracle checks the core on small synthetic cases. Every analysis reports `actualFillTruth: UNKNOWN_FROM_OHLC`.

### Run locally

Use Node.js 24.x and npm. Python 3.10+ is needed for Oracle and parity tests.

```sh
npm ci
npm run dev
```

For the production build, run the following and open the local URL printed by Vite. Once loaded, the app can compute with the browser offline.

```sh
npm run build
npm run preview
```

### Worked example — FE-C

Choose **FE-C** and compute. The bar opens and closes at 100, with a high of 105 and a low of 95. A buy stop enters one unit at 102 and activates an OCO stop at 99 and target at 104. The envelope is **[-3, 2]**. Both canonical paths return **+2**.

| Witness | Turning prices | Modeled outcome |
| --- | --- | --- |
| Worst | 100 → 102 → 95 → 105 → 100 | Reversal after entry fills the stop at 99 on the way to 95 and cancels the target. Gross P&L −3. |
| Best | 100 → 105 → 95 → 100 | The rise fills the target at 104 and cancels the stop. Gross P&L +2. |

The selected worst witness follows Project Book §5.2.6's shortest-witness rule. The illustrative §7.2 path, 100 → 102 → 99 → 105 → 95 → 100, replays to the same terminal outcome and gross P&L.

### Assumptions and limits

The model assumes continuous intrabar prices, full-quantity fills on eligible touches, and zero slippage or fees. It covers one bar and three order types, with a pending entry or an existing position and up to two OCO exits. See [Model assumptions](docs/MODEL_ASSUMPTIONS.md) and [Known limitations](docs/KNOWN_LIMITATIONS.md).

## 中文

FillEnvelope 枚举连续盘中价格路径的可达事件图，展示成交范围、毛盈亏包络及最好和最坏路径见证（包括非单调路径），并提供两条基准路径供比较。独立的 Python 逐 tick 网格 Oracle 在小范围合成场景中验证核心算法。所有分析的 `actualFillTruth` 均为 `UNKNOWN_FROM_OHLC`（单凭 OHLC 无法确定真实成交）。

### 安装与运行

使用 Node.js 24.x 和 npm。执行 Oracle 和一致性测试还需 Python 3.10+。

```sh
npm ci
npm run dev
```

运行生产构建后，打开 Vite 输出的本地网址。应用加载后可在浏览器断网时继续计算。

```sh
npm run build
npm run preview
```

### FE-C 示例

选择 **FE-C** 并计算。开盘价和收盘价均为 100，最高价为 105，最低价为 95。买入 STOP 单在 102 成交 1 单位，并激活止损价 99 和止盈价 104 的 OCO 子单。毛盈亏包络为 **[-3, 2]**，两条基准路径的结果均为 **+2**。

| 见证 | 路径转折价 | 模型结果 |
| --- | --- | --- |
| 最坏 | 100 → 102 → 95 → 105 → 100 | 入场后回落，跌向 95 途中在 99 止损，并取消止盈单。毛盈亏 −3。 |
| 最好 | 100 → 105 → 95 → 100 | 上涨途中在 104 止盈，并取消止损单。毛盈亏 +2。 |

最坏见证遵循《项目书》§5.2.6 的最短见证规则。§7.2 的示例路径 100 → 102 → 99 → 105 → 95 → 100 可重放至同一终态，毛盈亏相同。

### 假设与限制

模型假设盘中价格连续，触及且符合成交条件时全额成交，滑点与手续费均为零。范围限于单根 K 线、三种订单类型、一个待入场单或已有仓位，以及最多两个 OCO 退出单。详见[模型假设](docs/MODEL_ASSUMPTIONS.md)及[已知限制](docs/KNOWN_LIMITATIONS.md)。

## FE-C screenshot / FE-C 截图

![FE-C result showing the envelope and worst witness / FE-C 包络和最坏见证](evidence/screenshots/fe-c-result.png)

## Tests / 测试

Install Playwright Chromium once if needed / 首次运行时按需安装 Playwright Chromium。

```sh
npx playwright install chromium
npm run typecheck
npm test -- --run
python3 oracle/tick_grid_oracle.py --self-test
npm run test:e2e
npm run build
npm run verify:release
```

Browser coverage / 浏览器验证范围 — Linux Chromium only / 仅 Linux Chromium。

## License / 许可证

[MIT](LICENSE). Dependency licenses / 依赖许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

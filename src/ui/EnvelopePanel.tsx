import type { AnalysisResult } from "../core";

export function EnvelopePanel({ result, stale = false }: { result?: AnalysisResult; stale?: boolean }) {
  return (
    <section className="panel results" aria-label="Fill envelope">
      <div className="panel-heading">
        <h2>Fill envelope</h2>
        {stale && <span className="badge stale" role="status">STALE</span>}
      </div>
      <div className={stale ? "stale-result" : undefined}>
        {!result && <p className="muted">Compute an envelope to see the model outcomes.</p>}
        {result?.analysisStatus === "INVALID_INPUT" && (
          <ul role="alert" className="error validation-list">
            {result.validationErrors?.map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        )}
        {result?.analysisStatus === "UNKNOWN_LIMIT" && (
          <p role="status" className="limit-notice">Search limit reached — no envelope.</p>
        )}
        {result?.analysisStatus === "COMPLETE" && (
          <>
            <p className="pnl-label">Terminal gross P&L</p>
            <p className="pnl-range" aria-label="Gross P&L range">
              <span>{result.envelope.terminalGrossPnlMin}</span>
              {" / "}
              <span>{result.envelope.terminalGrossPnlMax}</span>
            </p>
            <div className="pnl-ends"><span>Worst</span><span>Best</span></div>
          </>
        )}
        {result && (
          <>
            <div className="outcome-line">
              <span className={`badge outcome${result.modelOutcome === "AMBIGUOUS" ? " ambiguous" : ""}`}>{result.modelOutcome}</span>
              {result.ambiguityKinds.length > 0 && <p>{result.ambiguityKinds.join(" · ")}</p>}
            </div>
            {result.analysisStatus === "COMPLETE" && (
              <div className="ranges">
                <h3>Fill ranges</h3>
                {Object.keys(result.fillRanges).length === 0 ? <p className="muted">No fillable orders.</p> : (
                  <table>
                    <thead><tr><th scope="col">Order</th><th scope="col">Price</th><th scope="col">Qty</th></tr></thead>
                    <tbody>
                      {Object.entries(result.fillRanges).map(([id, range]) => (
                        <tr key={id}>
                          <th scope="row">{id}</th>
                          <td>{range.minPrice === null || range.maxPrice === null ? "—" : `${range.minPrice}–${range.maxPrice}`}</td>
                          <td>{range.minQuantity}–{range.maxQuantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
            <dl className="search-stats">
              <div><dt>Visited states</dt><dd>{result.searchStats.visitedStates}</dd></div>
              <div><dt>Terminal states</dt><dd>{result.searchStats.terminalStates}</dd></div>
            </dl>
            {result.assumptionsApplied.length > 0 && (
              <details className="applied">
                <summary>Assumptions applied</summary>
                <ul>{result.assumptionsApplied.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul>
              </details>
            )}
          </>
        )}
      </div>
      <p className="panel-truth"><code>{result?.actualFillTruth ?? "UNKNOWN_FROM_OHLC"}</code></p>
    </section>
  );
}

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import FE_A from "../../fixtures/presets/FE-A.json";
import FE_B from "../../fixtures/presets/FE-B.json";
import FE_C from "../../fixtures/presets/FE-C.json";
import FE_D from "../../fixtures/presets/FE-D.json";
import FE_E from "../../fixtures/presets/FE-E.json";
import FE_F from "../../fixtures/presets/FE-F.json";
import type { AnalysisResult, AnalyzeRequest } from "../core";
import { parseImport, serializeExport } from "../io/json";
import { EnvelopePanel } from "./EnvelopePanel";
import { getAnalysisClient } from "../worker/client";
import { BarInput, type BarFields } from "./BarInput";
import { CandleView } from "./CandleView";
import { EventGraph } from "./EventGraph";
import { WitnessPanel } from "./WitnessPanel";
import { OrderEditor } from "./OrderEditor";
import "./styles.css";

const presets: Record<string, AnalyzeRequest> = {
  "FE-A": FE_A as AnalyzeRequest,
  "FE-B": FE_B as AnalyzeRequest,
  "FE-C": FE_C as AnalyzeRequest,
  "FE-D": FE_D as AnalyzeRequest,
  "FE-E": FE_E as AnalyzeRequest,
  "FE-F": FE_F as AnalyzeRequest,
};

type Draft = Omit<AnalyzeRequest, "bar"> & { bar: BarFields };

function toDraft(request: AnalyzeRequest): Draft {
  return { ...request, bar: { ...request.bar, priceScale: String(request.bar.priceScale) } };
}

let nextRequestId = 0;

export function App() {
  const [preset, setPreset] = useState("FE-A");
  const [draft, setDraft] = useState(() => toDraft(presets["FE-A"]));
  const [completed, setCompleted] = useState<{ draft: Draft; request: AnalyzeRequest; result: AnalysisResult; id: number }>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [importError, setImportError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const latestImport = useRef(0);
  const result = completed?.result;
  const stale = completed !== undefined && completed.draft !== draft;
  const bar = { ...draft.bar, priceScale: Number(draft.bar.priceScale) };

  function edit(next: Draft) {
    setDraft(next);
    setPreset("");
    setError("");
    setImportError("");
  }

  async function compute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;
    setRunning(true);
    setError("");
    try {
      const id = ++nextRequestId;
      const request = { ...draft, bar };
      const result = await getAnalysisClient().analyze(request, String(id));
      setCompleted({ draft, request, result, id });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Analysis failed.");
    } finally {
      setRunning(false);
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const id = ++latestImport.current;
    setImportError("");
    try {
      const { request } = parseImport(await file.text());
      if (id === latestImport.current) edit(toDraft(request));
    } catch (error) {
      if (id === latestImport.current) {
        setImportError(error instanceof Error ? error.message : "Could not import the request.");
      }
    }
  }

  const canExport = completed && !stale && completed.result.analysisStatus !== "INVALID_INPUT";
  function exportResult() {
    if (!canExport) return;
    const json = serializeExport(completed.request, completed.result);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fill-envelope.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <>
      <header className="app-header">
        <div className="brand">
          <h1>FillEnvelope</h1>
          <span className="badge offline">Offline</span>
        </div>
        <div className="toolbar">
          <label className="preset-label">
            Preset
            <select value={preset} onChange={(event) => {
              const id = event.target.value;
              if (id) setDraft(toDraft(presets[id]));
              setPreset(id);
              setError("");
              setImportError("");
            }}>
              <option value="">Custom</option>
              {Object.keys(presets).map((id) => <option key={id}>{id}</option>)}
            </select>
          </label>
          <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Import JSON file" hidden onChange={importFile} />
          <button type="button" onClick={() => fileInput.current?.click()}>Import JSON</button>
          <button type="button" disabled={!canExport} onClick={exportResult}>Export JSON</button>
        </div>
      </header>
      <main>
        <div className="assumptions">
          <div><strong>Assumptions</strong><p>Continuous intrabar path. Limit touches fill in full. No partial fills, fees, or slippage.</p></div>
          <div className="truth"><strong>Actual fills</strong><p>OHLC alone cannot establish the actual fill sequence.</p></div>
        </div>
        {importError && <p className="error" role="alert">{importError}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="workspace">
          <form className="panel market" onSubmit={compute}>
            <h2>Market inputs</h2>
            <BarInput value={draft.bar} onChange={(bar) => edit({ ...draft, bar })} />
            <OrderEditor value={draft.scenario} onChange={(scenario) => edit({ ...draft, scenario })} />
            <button className="compute" type="submit" disabled={running}>Compute envelope</button>
            {running && <p role="status" className="muted">Computing…</p>}
          </form>
          <section className="panel laboratory">
            <h2>Price path lab</h2>
            <CandleView bar={bar} scenario={draft.scenario} />
            {result && result.analysisStatus !== "INVALID_INPUT" && (
              <div className={stale ? "stale-result" : undefined}>
                <EventGraph key={completed.id} result={result} priceScale={completed.request.bar.priceScale} />
              </div>
            )}
          </section>
          <EnvelopePanel result={result} stale={stale} />
          <section className="panel witness" aria-label="Path witness">
            <h2>Path witness</h2>
            <div className={stale ? "stale-result" : undefined}>
              {result ? <WitnessPanel key={completed.id} result={result} priceScale={completed.request.bar.priceScale} /> : (
                <p className="muted">Compute an envelope to inspect paths and order events.</p>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

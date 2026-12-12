# T015 privacy scan

These searches ran from the repository root against the browser source and HTML entry point. Each returned exit code 1 (no matches).

```sh
rg -ni --hidden --no-ignore 'telemetry|analytics|posthog|sentry|mixpanel|amplitude|segment\.com|google-analytics|https?://' src index.html
rg -n --hidden --no-ignore '\b(localStorage|sessionStorage)\b' src index.html
rg -n --hidden --no-ignore '\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b' src
```

The first search found zero telemetry or analytics endpoints. The second found zero uses of `localStorage` or `sessionStorage`. Form state is local-only and held in React memory for the current page session ([App.tsx](../../src/ui/App.tsx#L37)). The third found zero calls or references to the listed network APIs in `src/`.

Scenario data stays in the browser. The form dispatches the request to the local worker with `postMessage`, the worker calls `analyzeEnvelope`, and the result comes back via `postMessage`. Imports read a user-selected local file. Explicit exports create a local JSON download from a blob URL. [Form and JSON handling](../../src/ui/App.tsx#L58), [worker protocol](../../src/worker/protocol.ts#L25), [worker entry](../../src/worker/fill.worker.ts).

On Linux x64 with Chromium, the built app started a new worker after Playwright set the loaded page's context offline and displayed FE-C's `-3 / 2` envelope. The separate online flow recorded zero external requests from initial navigation through the FE-C JSON round trip. [Playwright assertions](../../tests/e2e/app.spec.ts#L95), [network log](network_log.md).

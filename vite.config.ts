import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  esbuild: { jsx: "automatic" },
  plugins: [{
    name: "offline-react-production",
    apply: "build",
    transform(code, id) {
      if (!/\/react-dom\/cjs\/react-dom(?:-client)?\.production\.js$/.test(id)) return;

      // Keep the error code and arguments available for local diagnosis.
      const offlineErrors = code.replace(/function formatProdErrorMessage\(code\) \{[\s\S]*?\n\}/,
        `function formatProdErrorMessage(code, ...args) {
  return "Minified React error #" + code + (args.length ? " (" + args.join(", ") + ")" : "") +
    ". Use the development build for the full message.";
}`);
      if (!id.endsWith("/react-dom-client.production.js")) return offlineErrors;

      // Derive the XML namespace identifiers from the permitted W3C namespace.
      // URL construction here only combines strings.
      return offlineErrors
        .replace('"use strict";', `"use strict";
const w3cNamespaceOrigin = new URL("http://www.w3.org/2000/svg").origin;`)
        .replace(/"http:\/\/www\.w3\.org(\/(?:1998\/Math\/MathML|1999\/xlink|XML\/1998\/namespace))"/g,
          'w3cNamespaceOrigin + "$1"');
    },
  }],
});

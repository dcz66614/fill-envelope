import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

function filesUnder(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    if (entry.isFile()) return [path];
    throw new Error(`Unexpected filesystem entry ${path}`);
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function check(name, verify) {
  try {
    verify();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name} — ${error.message}`);
    process.exitCode = 1;
  }
}

check("Production build exists", () => {
  const index = statSync(join(root, "dist", "index.html"), { throwIfNoEntry: false });
  assert(index?.isFile() && index.size > 0, "Run npm run build first.");
  assert(filesUnder("dist").some((path) => path.endsWith(".js") && statSync(join(root, path)).size > 0),
    "The build contains no JavaScript bundle.");
});

check("No external HTTP(S) URLs in dist", () => {
  const files = filesUnder("dist");
  assert(files.length > 0, "dist is empty.");
  const svgNamespace = "http://www.w3.org/2000/svg";
  const urls = files.flatMap((path) => {
    const asset = read(path).replaceAll("\\/", "/");
    return (asset.match(/https?:\/\/[^\s"'\x60<>\\)\]}]*/gi) ?? [])
      .filter((url) => url !== svgNamespace)
      .map((url) => `${path}: ${url}`);
  });
  assert(urls.length === 0, [...new Set(urls)].join("\n"));
});

check("No network APIs in src", () => {
  const files = filesUnder("src");
  assert(files.length > 0, "src is empty.");
  const networkApi = /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/;
  const matches = files.flatMap((path) => read(path).split(/\r?\n/)
    .flatMap((line, index) => networkApi.test(line) ? [`${path}:${index + 1}`] : []));
  assert(matches.length === 0, matches.join(", "));
});

check("Project LICENSE is MIT", () => {
  const license = read("LICENSE").replace(/\s+/g, " ").trim();
  const mitTerms = [
    "Permission is hereby granted, free of charge, to any person obtaining a copy",
    "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies",
    "The above copyright notice and this permission notice shall be included",
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND',
    "IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE",
  ];
  assert(license.startsWith("MIT License Copyright ") && mitTerms.every((term) => license.includes(term)),
    "LICENSE does not contain the MIT license terms.");
});

check("Notices cover every locked dependency", () => {
  const packages = JSON.parse(read("package-lock.json")).packages;
  const dependencies = Object.entries(packages).filter(([path]) => path !== "");
  assert(dependencies.length > 0, "The lockfile contains no dependency entries.");
  const rows = new Set(Array.from(
    read("THIRD_PARTY_NOTICES.md").matchAll(/^\| \`([^\x60]+)\` \| \`([^\x60]+)\` \| \`[^\x60]+\` \|/gm),
    ([, name, version]) => `${name}@${version}`,
  ));
  const missing = dependencies.map(([path, entry]) => `${entry.name ?? path.split("node_modules/").at(-1)}@${entry.version}`)
    .filter((dependency) => !rows.has(dependency));
  assert(missing.length === 0, `Missing notices: ${missing.join(", ")}`);
});

check("Runtime dependencies are limited to react and react-dom", () => {
  const manifest = JSON.parse(read("package.json"));
  const allowed = new Set(["react", "react-dom"]);
  const declared = new Set(["dependencies", "optionalDependencies", "peerDependencies"]
    .flatMap((field) => Object.keys(manifest[field] ?? {})));
  const unexpected = [...declared].filter((name) => !allowed.has(name));
  assert(unexpected.length === 0, `Unexpected runtime dependencies: ${unexpected.join(", ")}`);
});

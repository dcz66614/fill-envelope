import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const lock = JSON.parse(readFileSync(new URL("package-lock.json", root), "utf8"));

function readOptional(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function licenseFromFile(directory, reference) {
  const files = readdirSync(directory, { withFileTypes: true });
  const file = reference
    ? files.find((entry) => entry.isFile() && entry.name === reference)
    : files.find((entry) => entry.isFile() && /^licen[cs]e(?:[.-].*)?$/i.test(entry.name));
  if (!file) return "UNKNOWN";

  const head = readFileSync(new URL(encodeURIComponent(file.name), directory), "utf8").split(/\r?\n/, 35).join("\n");
  const spdx = head.match(/SPDX-License-Identifier:\s*([^\r\n]+)/i)?.[1]?.trim();
  if (spdx) return spdx;
  if (/^\s*MIT License\s*$/im.test(head) || /Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(head.replace(/\s+/g, " "))) return "MIT";
  if (/Apache License\s+Version 2\.0/i.test(head)) return "Apache-2.0";
  if (/^\s*ISC License\s*$/im.test(head)) return "ISC";
  if (/^\s*BSD [23]-Clause License\s*$/im.test(head)) return head.match(/BSD [23]-Clause/i)[0].replace(" ", "-");
  return "UNKNOWN";
}

const rows = [];
for (const [path, locked] of Object.entries(lock.packages)) {
  if (!path) continue;

  const directory = new URL(`${path}/`, root);
  const name = locked.name ?? path.split("node_modules/").at(-1);
  const manifest = readOptional(new URL("package.json", directory));
  let license;
  if (manifest !== undefined) {
    const installed = JSON.parse(manifest);
    if (installed.version !== locked.version || installed.name !== name) {
      throw new Error(`Installed package differs from lock at ${path}. Run npm ci.`);
    }
    license = typeof installed.license === "string" ? installed.license.trim() : "";
    const reference = license.match(/^SEE LICENSE IN (.+)$/i)?.[1];
    if (!license || reference) license = licenseFromFile(directory, reference);
  } else {
    // Cross-platform optional packages are in the lock but absent on other platforms.
    license = locked.optional ? locked.license || "UNKNOWN" : "UNKNOWN";
  }

  rows.push({ name, version: locked.version, license, resolved: locked.resolved });
}

rows.sort((a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en"));
const table = rows.map(({ name, version, license, resolved }) =>
  `| \`${name}\` | \`${version}\` | \`${license}\` | ${resolved ? `[tarball](${resolved})` : "—"} |`,
);
const output = [
  "# Third-party notices",
  "",
  "Generated from `package-lock.json` by `node scripts/gen_notices.mjs` after installing dependencies.",
  "The table includes direct, transitive, development, and optional dependencies.",
  "License identifiers come from installed package manifests or their license files.",
  "For uninstalled optional packages, the table uses the license recorded in the lockfile.",
  "UNKNOWN indicates the available metadata did not identify a license.",
  "",
  "| Package | Version | SPDX license | Source |",
  "| --- | --- | --- | --- |",
  ...table,
  "",
].join("\n");
writeFileSync(new URL("THIRD_PARTY_NOTICES.md", root), output);
console.log(`Wrote THIRD_PARTY_NOTICES.md with ${rows.length} locked package entries.`);

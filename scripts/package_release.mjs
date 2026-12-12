#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TextDecoder } from "node:util";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "release", "P047-fill-envelope");
const zipPath = join(output, "source.zip");
const zipTime = [2026, 12, 12, 0, 0, 0];
const packLimit = 120_000;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const excludedParts = new Set([
  ".git", ".agents", ".codex", ".aws", "node_modules", "dist", "release",
  "test-results", "playwright-report", "__pycache__",
]);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const git = (...args) => execFileSync("git", args, { cwd: root });
const compare = (left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right));
const packName = (number) => `REVIEW_PACK_${String(number).padStart(2, "0")}.md`;
const packPattern = /^REVIEW_PACK_\d{2,}\.md$/;

function inRelease(path) {
  return !path.split("/").some((part) =>
    excludedParts.has(part) || /^codex(?:[-_].*)?\.log$/i.test(part) ||
    /^codex_prompt_.*\.md$/i.test(part) || /^\.?(?:git)?worktrees?$/i.test(part) ||
    part.endsWith(".pyc"));
}

function sourceFiles(commit) {
  const entries = git("ls-tree", "-rz", commit).toString("utf8").split("\0").filter(Boolean);
  const files = [];
  for (const entry of entries) {
    const separator = entry.indexOf("\t");
    const path = entry.slice(separator + 1);
    if (!inRelease(path)) continue;
    const [mode, kind, oid] = entry.slice(0, separator).split(" ");
    assert(kind === "blob" && /^(100644|100755)$/.test(mode), `Expected a regular file at ${path}`);
    assert(!/[\x00-\x1f\x7f\\|`]/.test(path), `Unsupported release path ${path}`);
    const bytes = git("cat-file", "blob", oid);
    let text = null;
    if (!bytes.includes(0)) {
      try {
        text = decoder.decode(bytes);
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
      }
    }
    const newlineCount = text?.match(/\n/g)?.length ?? 0;
    const lines = text === null ? "—" : newlineCount + Number(text !== "" && !text.endsWith("\n"));
    files.push({ path, mode, bytes, text, lines, sha: sha256(bytes) });
  }
  assert(files.length, "The source tree is empty.");
  return files.sort((left, right) => compare(left.path, right.path));
}

const groups = [
  ["Core", /^(src\/core\/)/],
  ["Worker and IO", /^src\/(worker|io)\//],
  ["UI", /^src\//],
  ["Oracle, scripts, and configuration", /^(oracle\/|scripts\/|(?:package(?:-lock)?\.json|tsconfig[^/]*\.json|(?:vite|vitest|playwright)\.config[^/]*|\.gitignore|index\.html)$)/],
  ["Tests", /^tests\//],
  ["Documentation, evidence, fixtures, and public assets", /./],
];

function reviewSection(file) {
  const header = `## \`${file.path}\`\n\nSHA-256: \`${file.sha}\`  \nLines: ${file.lines}  \nBytes: ${file.bytes.length}\n\n`;
  if (file.text === null) {
    return header + "Binary asset. Open this path in `source.zip` to review the original bytes.\n\n";
  }
  const markerLength = (file.text.match(/\x60+/g) ?? []).reduce(
    (length, run) => Math.max(length, run.length + 1), 3,
  );
  const marker = "`".repeat(markerLength);
  const separator = file.text && !file.text.endsWith("\n") ? "\n" : "";
  return header + marker + "\n" + file.text + separator + marker + "\n\n";
}

function reviewFiles(files) {
  const packs = new Map();
  const assignments = new Map();
  let overflow = groups.length + 1;
  for (const [index, [title, pattern]] of groups.entries()) {
    let number = index + 1;
    const header = () => `# Review Pack ${String(number).padStart(2, "0")} — ${title}\n\n`;
    let contents = header();
    // Keep the large fixture and lockfile with their own group's overflow if required.
    const members = files.filter((file) => groups.findIndex(([, match]) => match.test(file.path)) === index);
    members.sort((left, right) => {
      const isLarge = (file) => file.bytes.length > packLimit / 2 && file.text !== null;
      return Number(isLarge(left)) - Number(isLarge(right)) || compare(left.path, right.path);
    });
    for (const file of members) {
      const section = reviewSection(file);
      if (Buffer.byteLength(contents) + Buffer.byteLength(section) > packLimit) {
        assert(contents !== header(), `Review section exceeds pack size at ${file.path}`);
        packs.set(packName(number), contents);
        number = overflow++;
        contents = header();
      }
      assert(Buffer.byteLength(contents) + Buffer.byteLength(section) <= packLimit,
        `Review section exceeds pack size at ${file.path}`);
      assignments.set(file.path, packName(number));
      contents += section;
    }
    if (members.length) packs.set(packName(number), contents);
  }
  assert.equal(assignments.size, files.length);
  const rows = files.map(({ path, lines, sha }) => `| \`${path}\` | ${lines} | \`${sha}\` | [${assignments.get(path)}](${assignments.get(path)}) |\n`);
  packs.set("REVIEW_INDEX.md", "# Review Index\n\n" +
    "Every archive entry is listed. Text appears verbatim in the packs. Byte counts distinguish " +
    "a file's contents from any newline needed to close its fence. Binary assets have a hash " +
    "header in the packs and their original bytes in the archive.\n\n" +
    "| Path | Lines | SHA-256 | Review pack |\n| --- | ---: | --- | --- |\n" + rows.join(""));
  return packs;
}

function manifestFor(files) {
  return files.map(({ sha, path }) => `${sha}  ${path}\n`).join("");
}

function writeZip(files) {
  execFileSync("python3", ["-c", `
import base64
import json
import sys
import zipfile

path, timestamp = sys.argv[1:]
with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_STORED) as archive:
    for name, mode, data in json.load(sys.stdin):
        info = zipfile.ZipInfo(name, date_time=tuple(json.loads(timestamp)))
        info.create_system = 3
        info.external_attr = int(mode, 8) << 16
        archive.writestr(info, base64.b64decode(data))
`, zipPath, JSON.stringify(zipTime)], {
    input: JSON.stringify(files.map(({ path, mode, bytes }) => [path, mode, bytes.toString("base64")])),
  });
}

function zipManifest() {
  return execFileSync("python3", ["-c", `
import hashlib
import json
import sys
import zipfile

path, timestamp = sys.argv[1:]
with zipfile.ZipFile(path) as archive:
    entries = archive.infolist()
    names = [entry.filename for entry in entries]
    assert names == sorted(set(names), key=lambda name: name.encode("utf-8")), "Unexpected ZIP order or duplicate entries"
    for entry in entries:
        assert entry.date_time == tuple(json.loads(timestamp)), entry.filename
        digest = hashlib.sha256(archive.read(entry)).hexdigest()
        sys.stdout.buffer.write(f"{digest}  {entry.filename}\\n".encode("utf-8"))
`, zipPath, JSON.stringify(zipTime)], { encoding: "utf8" });
}

function releaseMetadata(commit, count) {
  const zip = readFileSync(zipPath);
  return `${sha256(zip)}  source.zip\n\nBytes: ${zip.length}\nFiles: ${count}\nSource commit: ${commit}\n`;
}

function verify(commit, files, manifest, packs) {
  assert.equal(readFileSync(join(output, "MANIFEST.sha256"), "utf8"), manifest, "Manifest differs from source commit");
  assert.equal(zipManifest(), manifest, "ZIP entries differ from manifest");
  assert.equal(readFileSync(join(output, "RELEASE_SHA256.txt"), "utf8"),
    releaseMetadata(commit, files.length), "Release metadata differs from archive or source commit");
  const onDisk = readdirSync(output).filter((name) => packPattern.test(name)).sort();
  assert.deepEqual(onDisk, [...packs.keys()].filter((name) => packPattern.test(name)).sort());
  // Compare the index and all packs with the same source bytes and hashes that were verified in the ZIP.
  for (const [name, contents] of packs) {
    assert.equal(readFileSync(join(output, name), "utf8"), contents, `${name} differs from committed source`);
  }
  console.log(`Verified ZIP, manifest, review index, and review packs for ${files.length} files.`);
}

function releaseNotes(version) {
  return `# FillEnvelope ${version}

The freeze includes the runnable source, pinned dependencies, screenshots and test evidence.
[RELEASE_SHA256.txt](RELEASE_SHA256.txt) identifies the exact source commit and ZIP.
Run \`sha256sum -c MANIFEST.sha256\` from the extracted source directory with the manifest available there.

## Gate evidence

- The clean-copy gate records npm install, typecheck, Vitest, Linux Chromium Playwright,
  production build, release checks, Oracle self-test, manifest checks, and review coverage.
  See [exit codes](03_tests/clean-copy-summary.md).
- Oracle parity checks terminal signatures, P&L bounds, and per-order fill ranges on
  100 pinned scenarios. See [Vitest](03_tests/vitest.log).
- The archive includes T015 performance, offline startup, zero external request and
  privacy records under \`evidence/\`. It also includes the MIT license and notices
  for the locked dependencies. The production verifier records its checks in
  [verify-release.log](03_tests/verify-release.log).
- The archive includes FE-A through FE-F screenshots and independent code review
  and fix records under \`evidence/\`.

## Non-blocking notes

- FE-C uses the Project Book §5.2.6 shortest-witness convention. The §7.2 example
  turns at 99 and replays to the same stop terminal and −3 gross P&L. Both
  conventions give the envelope \`[-3, 2]\`.
- Browser verification covers Linux x64 Chromium. Windows, macOS, and other
  browsers are \`NOT_TESTED\`.
`;
}

const args = process.argv.slice(2);
assert(args.length <= 2 && (args.length < 2 || args[0] === "--check"),
  "Usage: node scripts/package_release.mjs [--check] [source-commit]");
const checkOnly = args[0] === "--check";
const ref = checkOnly
  ? args[1] ?? /^Source commit: ([0-9a-f]+)$/m.exec(readFileSync(join(output, "RELEASE_SHA256.txt"), "utf8"))?.[1]
  : args[0] ?? "HEAD";
assert(ref, "Missing source commit in release metadata.");
const commit = git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).toString().trim();
const files = sourceFiles(commit);
const manifest = manifestFor(files);
const packs = reviewFiles(files);

if (!checkOnly) {
  mkdirSync(output, { recursive: true });
  writeZip(files);
  for (const name of readdirSync(output)) {
    if (packPattern.test(name) && !packs.has(name)) unlinkSync(join(output, name));
  }
  for (const [name, contents] of packs) writeFileSync(join(output, name), contents);
  writeFileSync(join(output, "MANIFEST.sha256"), manifest);
  writeFileSync(join(output, "source-tree.txt"), files.map(({ path }) => `${path}\n`).join(""));
  writeFileSync(join(output, "RELEASE_SHA256.txt"), releaseMetadata(commit, files.length));
  const { version } = JSON.parse(files.find(({ path }) => path === "package.json").text);
  writeFileSync(join(output, "release-notes.md"), releaseNotes(version));
}
verify(commit, files, manifest, packs);
console.log(releaseMetadata(commit, files.length).trim());

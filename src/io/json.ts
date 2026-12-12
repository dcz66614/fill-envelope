import type { AnalysisResult, AnalyzeRequest } from "../core";
import { validateRequest } from "../core/validate";
import { EXPORT_SCHEMA, isImportableResult, isRecord } from "./json-schema";

function canonicalJson(value: unknown, depth = 0): string {
  const indent = "  ".repeat(depth);
  const childIndent = indent + "  ";
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalJson(item ?? null, depth + 1));
    return items.length ? `[\n${childIndent}${items.join(",\n" + childIndent)}\n${indent}]` : "[]";
  }
  if (isRecord(value)) {
    const entries = Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}: ${canonicalJson(value[key], depth + 1)}`);
    return entries.length ? `{\n${childIndent}${entries.join(",\n" + childIndent)}\n${indent}}` : "{}";
  }
  return JSON.stringify(value);
}

export function serializeExport(request: AnalyzeRequest, result: AnalysisResult): string {
  return canonicalJson({ schema: EXPORT_SCHEMA, request, result }) + "\n";
}

export function parseImport(source: string): { request: AnalyzeRequest } {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error("Import requires valid JSON.");
  }

  if (isRecord(data) && data.schema === EXPORT_SCHEMA) {
    const validation = validateRequest(data.request);
    if (!validation.ok) throw new Error(validation.errors.join(" "));
    if (!isImportableResult(data.result)) {
      throw new Error("Invalid export result. Expected a fill-envelope-result/v1 result with actualFillTruth UNKNOWN_FROM_OHLC.");
    }
    return { request: data.request as AnalyzeRequest };
  }

  const validation = validateRequest(data);
  if (!validation.ok) throw new Error(validation.errors.join(" "));
  return { request: data as AnalyzeRequest };
}

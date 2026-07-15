import type { Finding, FindingKind, ScanResult } from "./types.js";
import { VERSION } from "./version.js";

const TITLES: Record<FindingKind, string> = {
  "missing-script": "Missing package scripts",
  "wrong-manager": "Package-manager mismatches",
  "missing-directory": "Missing directories",
  "missing-manifest": "Missing package manifests",
};

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function formatText(result: ScanResult): string {
  const lines: string[] = [];
  lines.push(result.ok ? "scriptdrift: documentation commands are in sync" : "scriptdrift: documentation drift detected");
  lines.push(`Expected package manager: ${result.expectedManager ?? "not detected"}`);
  lines.push(
    `Scanned: ${plural(result.documentsScanned, "document")}, ${plural(result.shellBlocksScanned, "shell block")}, ${plural(result.commandsScanned, "command")}`,
  );
  if (result.ignoredCommands > 0) {
    lines.push(`Ignored: ${plural(result.ignoredCommands, "command")}`);
  }

  for (const kind of Object.keys(TITLES) as FindingKind[]) {
    const findings = result.findings.filter((finding) => finding.kind === kind);
    if (findings.length === 0) continue;
    lines.push("", `${TITLES[kind]}:`);
    for (const finding of findings) {
      lines.push(`  ${finding.file}:${finding.line}:${finding.column}  ${finding.message}`);
    }
  }

  if (result.findings.length === 0) {
    lines.push("", "No documentation drift found.");
  } else if (result.ok) {
    lines.push(
      "",
      `${plural(result.findings.length, "finding")} reported; configuration does not fail on them.`,
    );
  } else {
    lines.push(
      "",
      `${plural(result.findings.length, "finding")} found. Failing on: ${result.failedFindings.join(", ")}.`,
    );
  }

  return `${lines.join("\n")}\n`;
}

export function formatJson(result: ScanResult): string {
  return `${JSON.stringify({ schemaVersion: 1, ...result }, null, 2)}\n`;
}

function sarifResult(finding: Finding, failedKinds: FindingKind[]): object {
  return {
    ruleId: `scriptdrift/${finding.kind}`,
    level: failedKinds.includes(finding.kind) ? "error" : "warning",
    message: { text: finding.message },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: finding.file },
          region: { startLine: finding.line, startColumn: finding.column },
        },
      },
    ],
  };
}

export function formatSarif(result: ScanResult): string {
  const rules = (Object.keys(TITLES) as FindingKind[]).map((kind) => ({
    id: `scriptdrift/${kind}`,
    shortDescription: { text: TITLES[kind] },
  }));

  return `${JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "scriptdrift",
              version: VERSION,
              informationUri: "https://github.com/robyroro/scriptdrift",
              rules,
            },
          },
          results: result.findings.map((finding) => sarifResult(finding, result.failedFindings)),
        },
      ],
    },
    null,
    2,
  )}\n`;
}

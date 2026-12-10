import type {
  AttentionDebtReport,
  AttentionFinding,
  FindingKind,
} from "../domain/report.js";

const DEFAULT_MAX_FINDINGS = 20;

const KIND_LABELS: Record<FindingKind, string> = {
  unanswered_issue: "Unanswered issue",
  stale_issue: "Inactive issue",
  waiting_for_review: "Waiting for review",
  approved_unmerged_pr: "Approved PR unmerged",
  stale_pull_request: "Inactive pull request",
};

export interface MarkdownSummaryOptions {
  /** Rows shown in the findings table. Defaults to 20. */
  maxFindings?: number;
}

/**
 * Renders a report as Markdown, for a GitHub Actions job summary or a comment.
 * Findings arrive sorted by points, so the table keeps the most pressing ones.
 */
export function renderMarkdownSummary(
  report: AttentionDebtReport,
  options: MarkdownSummaryOptions = {},
): string {
  const maxFindings = options.maxFindings ?? DEFAULT_MAX_FINDINGS;
  const { summary } = report;
  const scoreLine = report.trend
    ? `**Score:** ${report.score}/100 (${report.grade}) — ${formatSigned(report.trend.scoreDelta)} score, ${formatSigned(report.trend.totalPointsDelta)} pts vs. previous scan (${report.trend.newFindings} new, ${report.trend.resolvedFindings} resolved)`
    : `**Score:** ${report.score}/100 (${report.grade})`;
  const medianNote =
    summary.findings > 0
      ? ` Median inactivity: ${count(summary.medianInactiveDays, "day")}.`
      : "";
  const lines = [
    `## Attention Debt Radar: ${escapeMarkdown(report.repository)}`,
    "",
    scoreLine,
    "",
    `Scanned ${count(summary.issuesScanned, "issue")} and ${count(summary.pullRequestsScanned, "pull request")}. ` +
      `Found ${count(summary.findings, "item")} waiting for attention, worth ${count(summary.totalPoints, "point")}.${medianNote}`,
  ];

  if (summary.truncated) {
    lines.push(
      "",
      "> The repository has more open items than the scan limit, so this report is partial.",
    );
  }

  const shown = report.findings.slice(0, maxFindings);
  if (shown.length > 0) {
    lines.push(
      "",
      "| Item | Finding | Severity | Points | Reason |",
      "| --- | --- | --- | ---: | --- |",
      ...shown.map(findingRow),
    );
  }
  if (shown.length < report.findings.length) {
    lines.push("", `Showing ${shown.length} of ${report.findings.length} findings.`);
  }

  return `${lines.join("\n")}\n`;
}

function findingRow(finding: AttentionFinding): string {
  const reference = isSafeLink(finding.url)
    ? `[#${finding.number}](${finding.url})`
    : `#${finding.number}`;
  const cells = [
    `${reference} ${escapeMarkdown(finding.title)}`,
    KIND_LABELS[finding.kind],
    finding.severity,
    String(finding.points),
    escapeMarkdown(finding.reason),
  ];
  return `| ${cells.join(" | ")} |`;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}

function isSafeLink(url: string): boolean {
  return /^https:\/\/[^\s()<>|]+$/.test(url);
}

/** Titles come from anyone who can open an issue, so they must not shape the table. */
function escapeMarkdown(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`*_[\]<>|#@!~]/g, (character) => `\\${character}`);
}

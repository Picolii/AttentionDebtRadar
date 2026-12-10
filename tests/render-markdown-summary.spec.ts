import { describe, expect, it } from "vitest";
import { renderMarkdownSummary } from "../src/application/render-markdown-summary.js";
import type { AttentionDebtReport, AttentionFinding } from "../src/domain/report.js";

describe("renderMarkdownSummary", () => {
  it("renders the score, the totals and one row per finding", () => {
    const markdown = renderMarkdownSummary(
      report([
        finding({ number: 4, kind: "waiting_for_review", points: 12 }),
        finding({ number: 2, kind: "stale_issue", points: 6, title: "Crash on start" }),
      ]),
    );

    expect(markdown).toBe(
      [
        "## Attention Debt Radar: octocat/Hello-World",
        "",
        "**Score:** 18/100 (healthy)",
        "",
        "Scanned 3 issues and 1 pull request. Found 2 items waiting for attention, worth 18 points. Median inactivity: 8 days.",
        "",
        "| Item | Finding | Severity | Points | Reason |",
        "| --- | --- | --- | ---: | --- |",
        "| [#4](https://github.com/octocat/Hello-World/issues/4) Title | Waiting for review | medium | 12 | Reason. |",
        "| [#2](https://github.com/octocat/Hello-World/issues/2) Crash on start | Inactive issue | medium | 6 | Reason. |",
        "",
      ].join("\n"),
    );
  });

  it("leaves the table out when nothing was found", () => {
    const markdown = renderMarkdownSummary(report([]));

    expect(markdown).toContain("Found 0 items waiting for attention, worth 0 points.");
    expect(markdown).not.toContain("| Item |");
  });

  it("limits the table and says how many findings were left out", () => {
    const findings = Array.from({ length: 5 }, (_, index) =>
      finding({ number: index + 1 }),
    );

    const markdown = renderMarkdownSummary(report(findings), { maxFindings: 2 });

    expect(markdown.match(/^\| \[#/gm)).toHaveLength(2);
    expect(markdown).toContain("Showing 2 of 5 findings.");
  });

  it("warns when the scan was truncated", () => {
    const partial = report([]);
    partial.summary.truncated = true;

    expect(renderMarkdownSummary(partial)).toContain("this report is partial");
  });

  it("keeps hostile titles from breaking the table or injecting markup", () => {
    const markdown = renderMarkdownSummary(
      report([
        finding({
          title: "a | b\n| c <img src=x> [click](https://evil.example) @team",
          url: "https://evil.example/x) [y](z",
        }),
      ]),
    );

    const row = markdown.split("\n").find((line) => line.startsWith("| #1")) ?? "";
    expect(row).toBe(
      "| #1 a \\| b \\| c \\<img src=x\\> \\[click\\](https://evil.example) \\@team | Unanswered issue | medium | 10 | Reason. |",
    );
  });
});

function finding(overrides: Partial<AttentionFinding> = {}): AttentionFinding {
  const number = overrides.number ?? 1;
  return {
    kind: "unanswered_issue",
    severity: "medium",
    points: 10,
    number,
    title: "Title",
    url: `https://github.com/octocat/Hello-World/issues/${number}`,
    author: "contributor",
    labels: [],
    ageDays: 8,
    inactiveDays: 8,
    reason: "Reason.",
    ...overrides,
  };
}

function report(findings: AttentionFinding[]): AttentionDebtReport {
  const totalPoints = findings.reduce((total, item) => total + item.points, 0);
  return {
    schemaVersion: 1,
    generatedAt: "2026-08-05T12:00:00.000Z",
    repository: "octocat/Hello-World",
    score: Math.min(totalPoints, 100),
    grade: "healthy",
    summary: {
      issuesScanned: 3,
      pullRequestsScanned: 1,
      truncated: false,
      findings: findings.length,
      totalPoints,
      medianInactiveDays: findings.length > 0 ? 8 : 0,
      byKind: {
        unanswered_issue: 0,
        stale_issue: 0,
        waiting_for_review: 0,
        approved_unmerged_pr: 0,
        stale_pull_request: 0,
      },
    },
    findings,
  };
}

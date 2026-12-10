import { describe, expect, it } from "vitest";
import { compareReports } from "../src/application/compare-reports.js";
import { renderShieldsBadge } from "../src/application/render-badge.js";
import { renderHtmlDashboard } from "../src/application/render-html-dashboard.js";
import type { AttentionDebtReport, AttentionFinding } from "../src/domain/report.js";

function makeFinding(number: number, overrides: Partial<AttentionFinding> = {}): AttentionFinding {
  return {
    kind: "waiting_for_review",
    severity: "medium",
    points: 12,
    number,
    title: `PR ${number}`,
    url: `https://github.com/acme/api/pull/${number}`,
    author: "alice",
    labels: ["backend"],
    ageDays: 5,
    inactiveDays: 5,
    reason: "Open for 5 days without a review.",
    ...overrides,
  };
}

function makeReport(
  findings: AttentionFinding[],
  generatedAt = "2026-08-05T12:00:00.000Z",
): AttentionDebtReport {
  const totalPoints = findings.reduce((sum, item) => sum + item.points, 0);
  const score = Math.min(totalPoints, 100);
  const grade =
    score >= 80 ? "critical" : score >= 50 ? "overloaded" : score >= 20 ? "watch" : "healthy";
  return {
    schemaVersion: 1,
    generatedAt,
    repository: "acme/api",
    score,
    grade,
    summary: {
      issuesScanned: 10,
      pullRequestsScanned: 5,
      truncated: false,
      findings: findings.length,
      totalPoints,
      medianInactiveDays: findings.length > 0 ? 5 : 0,
      byKind: {
        unanswered_issue: 0,
        stale_issue: 0,
        waiting_for_review: findings.length,
        approved_unmerged_pr: 0,
        stale_pull_request: 0,
      },
    },
    findings,
  };
}

describe("compareReports", () => {
  it("computes score, points, new, and resolved finding deltas", () => {
    const previous = makeReport([makeFinding(1), makeFinding(2)], "2026-08-01T12:00:00.000Z");
    const current = makeReport([makeFinding(2), makeFinding(3), makeFinding(4)]);

    const trend = compareReports(previous, current);

    expect(trend).toEqual({
      previousGeneratedAt: "2026-08-01T12:00:00.000Z",
      previousScore: 24,
      scoreDelta: 12,
      totalPointsDelta: 12,
      findingsDelta: 1,
      newFindings: 2,
      resolvedFindings: 1,
    });
  });
});

describe("renderShieldsBadge", () => {
  it("maps grades to Shields.io endpoint colors", () => {
    expect(renderShieldsBadge(makeReport([]))).toEqual({
      schemaVersion: 1,
      label: "attention debt",
      message: "0/100 (healthy)",
      color: "brightgreen",
    });

    expect(renderShieldsBadge(makeReport([makeFinding(1), makeFinding(2)]))).toEqual({
      schemaVersion: 1,
      label: "attention debt",
      message: "24/100 (watch)",
      color: "yellow",
    });
  });
});

describe("renderHtmlDashboard", () => {
  it("renders a standalone dashboard and escapes hostile titles and URLs", () => {
    const report = makeReport([
      makeFinding(99, {
        title: '<script>alert("xss")</script>',
        url: 'javascript:alert(1)',
      }),
    ]);

    const html = renderHtmlDashboard(report);

    expect(html).toContain("<!doctype html>");
    expect(html).toContain("acme/api");
    expect(html).toContain("Customize &amp; Live Rules");
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).not.toContain('href="javascript:alert(1)"');
  });
});

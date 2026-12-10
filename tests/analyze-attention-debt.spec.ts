import { describe, expect, it } from "vitest";
import { AnalyzeAttentionDebt } from "../src/application/analyze-attention-debt.js";
import type { Clock } from "../src/application/ports.js";
import { normalizeConfig, parseRepository } from "../src/config/normalize-config.js";
import type { RadarConfig } from "../src/domain/config.js";
import type {
  GitHubIssue,
  GitHubPullRequest,
  RepositorySnapshot,
} from "../src/domain/github.js";

describe("AnalyzeAttentionDebt", () => {
  it("classifies each item once and produces an explainable score", () => {
    const snapshot: RepositorySnapshot = {
      issues: [
        issue({ number: 1, comments: 0, createdAt: daysAgo(8), updatedAt: daysAgo(8) }),
        issue({ number: 2, comments: 2, createdAt: daysAgo(100), updatedAt: daysAgo(70) }),
        issue({ number: 3, labels: ["no-radar"], createdAt: daysAgo(100) }),
      ],
      pullRequests: [
        pullRequest({ number: 4, createdAt: daysAgo(4), updatedAt: daysAgo(4) }),
        pullRequest({
          number: 5,
          reviewed: true,
          createdAt: daysAgo(60),
          updatedAt: daysAgo(20),
        }),
        pullRequest({ number: 6, draft: true, createdAt: daysAgo(30) }),
      ],
      truncatedIssues: false,
      truncatedPullRequests: false,
    };
    const analyzer = new AnalyzeAttentionDebt(fixedClock());
    const config = normalizeConfig({ repository: "octocat/Hello-World" });

    const report = analyzer.execute(
      snapshot,
      config,
      parseRepository(config.repository),
    );

    expect(report.score).toBe(42);
    expect(report.grade).toBe("watch");
    expect(report.findings.map((finding) => finding.kind)).toEqual([
      "waiting_for_review",
      "stale_issue",
      "stale_pull_request",
      "unanswered_issue",
    ]);
    expect(report.summary).toEqual({
      issuesScanned: 3,
      pullRequestsScanned: 3,
      truncated: false,
      findings: 4,
      totalPoints: 42,
      medianInactiveDays: 14,
      byKind: {
        unanswered_issue: 1,
        stale_issue: 1,
        waiting_for_review: 1,
        approved_unmerged_pr: 0,
        stale_pull_request: 1,
      },
    });
  });

  it.each([
    [29, []],
    [30, ["medium"]],
    [59, ["medium"]],
    [60, ["high"]],
    [119, ["high"]],
    [120, ["critical"]],
  ])("grades an issue inactive for %i days as %j", (days, severities) => {
    const report = analyze({
      issues: [issue({ comments: 1, createdAt: daysAgo(200), updatedAt: daysAgo(days) })],
    });

    expect(report.findings.map((finding) => finding.severity)).toEqual(severities);
  });

  it("prefers the unanswered finding over the inactive one", () => {
    const report = analyze({
      issues: [issue({ comments: 0, createdAt: daysAgo(90), updatedAt: daysAgo(90) })],
    });

    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      kind: "unanswered_issue",
      severity: "critical",
      points: 20,
      ageDays: 90,
      reason: "Open for 90 days without a response.",
    });
  });

  it("does not flag a reviewed pull request that is still active", () => {
    const report = analyze({
      pullRequests: [
        pullRequest({ reviewed: true, createdAt: daysAgo(40), updatedAt: daysAgo(2) }),
      ],
    });

    expect(report.findings).toEqual([]);
  });

  it("flags a reviewed pull request again once a new review is requested", () => {
    const report = analyze({
      pullRequests: [
        pullRequest({
          reviewed: true,
          requestedReviewers: ["maintainer"],
          requestedTeams: ["core"],
          createdAt: daysAgo(40),
          updatedAt: daysAgo(6),
        }),
      ],
    });

    expect(report.findings[0]).toMatchObject({
      kind: "waiting_for_review",
      severity: "high",
      reason: "Review requested from 2 reviewer target(s) with no activity for 6 days.",
    });
  });

  it("scans draft pull requests when they are not ignored", () => {
    const snapshot = {
      pullRequests: [pullRequest({ draft: true, createdAt: daysAgo(5) })],
    };

    expect(analyze(snapshot).findings).toHaveLength(0);
    expect(analyze(snapshot, { ignoreDraftPullRequests: false }).findings).toHaveLength(1);
  });

  it("matches ignored labels without regard to letter case", () => {
    const report = analyze(
      { issues: [issue({ labels: ["WontFix"], createdAt: daysAgo(40) })] },
      { ignoreLabels: ["wontfix"] },
    );

    expect(report.findings).toEqual([]);
  });

  it("orders findings by points, then by days without activity", () => {
    const report = analyze({
      issues: [
        issue({ number: 1, comments: 1, createdAt: daysAgo(50), updatedAt: daysAgo(35) }),
        issue({ number: 2, comments: 1, createdAt: daysAgo(50), updatedAt: daysAgo(45) }),
        issue({ number: 3, comments: 0, createdAt: daysAgo(8), updatedAt: daysAgo(8) }),
      ],
    });

    expect(report.findings.map((finding) => finding.number)).toEqual([3, 2, 1]);
  });

  it("reports whether either list was truncated", () => {
    expect(analyze({ truncatedPullRequests: true }).summary.truncated).toBe(true);
    expect(analyze({}).summary.truncated).toBe(false);
  });

  it("leaves out items opened by ignored authors, whatever the letter case", () => {
    const analyzer = new AnalyzeAttentionDebt(fixedClock());
    const config = normalizeConfig({
      repository: "octocat/Hello-World",
      ignoreAuthors: ["Dependabot[bot]"],
    });

    const report = analyzer.execute(
      {
        issues: [
          issue({ number: 1, author: "dependabot[bot]", createdAt: daysAgo(40) }),
          issue({ number: 2, createdAt: daysAgo(40), updatedAt: daysAgo(40) }),
        ],
        pullRequests: [
          pullRequest({ number: 3, author: "dependabot[bot]", createdAt: daysAgo(40) }),
        ],
        truncatedIssues: false,
        truncatedPullRequests: false,
      },
      config,
      parseRepository(config.repository),
    );

    expect(report.findings.map((finding) => finding.number)).toEqual([2]);
  });

  it("caps the repository score at 100 and keeps the uncapped total", () => {
    const oldIssues = Array.from({ length: 6 }, (_, index) =>
      issue({ number: index + 1, createdAt: daysAgo(40), updatedAt: daysAgo(40) }),
    );
    const analyzer = new AnalyzeAttentionDebt(fixedClock());
    const config = normalizeConfig({ repository: "octocat/Hello-World" });

    const report = analyzer.execute(
      {
        issues: oldIssues,
        pullRequests: [],
        truncatedIssues: false,
        truncatedPullRequests: false,
      },
      config,
      parseRepository(config.repository),
    );

    expect(report.score).toBe(100);
    expect(report.summary.totalPoints).toBe(120);
    expect(report.grade).toBe("critical");
  });

  it("flags approved pull requests sitting unmerged past approvedPullRequestDays", () => {
    const report = analyze({
      pullRequests: [
        pullRequest({
          number: 10,
          reviewed: true,
          reviewDecision: "APPROVED",
          createdAt: daysAgo(12),
          updatedAt: daysAgo(6),
        }),
      ],
    });

    expect(report.findings[0]).toMatchObject({
      kind: "approved_unmerged_pr",
      severity: "high",
      points: 15,
      reason: "Approved pull request waiting to merge for 6 days.",
    });
  });

  it("does not flag CHANGES_REQUESTED pull requests as waiting for maintainer review", () => {
    const report = analyze({
      pullRequests: [
        pullRequest({
          number: 11,
          reviewed: true,
          reviewDecision: "CHANGES_REQUESTED",
          createdAt: daysAgo(10),
          updatedAt: daysAgo(5),
        }),
      ],
    });

    expect(report.findings).toEqual([]);
  });

  it("flags issues with only non-maintainer comments when maintainerReplied is false", () => {
    const report = analyze({
      issues: [
        issue({
          number: 12,
          comments: 3,
          maintainerReplied: false,
          createdAt: daysAgo(10),
          updatedAt: daysAgo(2),
        }),
      ],
    });

    expect(report.findings[0]).toMatchObject({
      kind: "unanswered_issue",
      severity: "medium",
      reason: "Open for 10 days without a maintainer response.",
    });
  });
});

const NOW = new Date("2026-08-05T12:00:00.000Z");

function fixedClock(): Clock {
  return { now: () => NOW };
}

function analyze(
  snapshot: Partial<RepositorySnapshot>,
  overrides: Partial<RadarConfig> = {},
) {
  const config = normalizeConfig({ repository: "octocat/Hello-World", ...overrides });
  return new AnalyzeAttentionDebt(fixedClock()).execute(
    {
      issues: [],
      pullRequests: [],
      truncatedIssues: false,
      truncatedPullRequests: false,
      ...snapshot,
    },
    config,
    parseRepository(config.repository),
  );
}

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

function issue(overrides: Partial<GitHubIssue>): GitHubIssue {
  return {
    number: 1,
    title: "Issue",
    url: "https://github.com/octocat/Hello-World/issues/1",
    author: "contributor",
    labels: [],
    comments: 0,
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    ...overrides,
  };
}

function pullRequest(overrides: Partial<GitHubPullRequest>): GitHubPullRequest {
  return {
    number: 1,
    title: "Pull request",
    url: "https://github.com/octocat/Hello-World/pull/1",
    author: "contributor",
    labels: [],
    draft: false,
    requestedReviewers: [],
    requestedTeams: [],
    reviewed: false,
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    ...overrides,
  };
}

import { describe, expect, it } from "vitest";
import { AnalyzeAttentionDebt } from "../src/application/analyze-attention-debt.js";
import type { Clock } from "../src/application/ports.js";
import { normalizeConfig, parseRepository } from "../src/config/normalize-config.js";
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
      byKind: {
        unanswered_issue: 1,
        stale_issue: 1,
        waiting_for_review: 1,
        stale_pull_request: 1,
      },
    });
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
});

const NOW = new Date("2026-08-05T12:00:00.000Z");

function fixedClock(): Clock {
  return { now: () => NOW };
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

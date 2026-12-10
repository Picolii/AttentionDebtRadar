import type { RadarConfig, RepositoryRef } from "../domain/config.js";
import type {
  GitHubIssue,
  GitHubPullRequest,
  RepositorySnapshot,
} from "../domain/github.js";
import type {
  AttentionDebtReport,
  AttentionFinding,
  FindingKind,
  FindingSeverity,
  RadarGrade,
} from "../domain/report.js";
import type { Clock } from "./ports.js";

const DAY_IN_MILLISECONDS = 86_400_000;
const MAX_SCORE = 100;

const POINTS: Record<FindingKind, Record<FindingSeverity, number>> = {
  unanswered_issue: { medium: 10, high: 15, critical: 20 },
  stale_issue: { medium: 6, high: 10, critical: 14 },
  waiting_for_review: { medium: 12, high: 18, critical: 24 },
  approved_unmerged_pr: { medium: 10, high: 15, critical: 20 },
  stale_pull_request: { medium: 10, high: 15, critical: 20 },
};

export class AnalyzeAttentionDebt {
  public constructor(private readonly clock: Clock) {}

  public execute(
    snapshot: RepositorySnapshot,
    config: RadarConfig,
    repository: RepositoryRef,
  ): AttentionDebtReport {
    const now = this.clock.now();
    const ignoredLabels = new Set(config.ignoreLabels.map((label) => label.toLowerCase()));
    const ignoredAuthors = new Set(
      config.ignoreAuthors.map((author) => author.toLowerCase()),
    );
    const isIgnored = (item: GitHubIssue | GitHubPullRequest): boolean =>
      hasIgnoredLabel(item.labels, ignoredLabels) ||
      ignoredAuthors.has(item.author.toLowerCase());
    const visibleIssues = snapshot.issues.filter((issue) => !isIgnored(issue));
    const visiblePullRequests = snapshot.pullRequests.filter(
      (pullRequest) =>
        !(config.ignoreDraftPullRequests && pullRequest.draft) &&
        !isIgnored(pullRequest),
    );

    const findings = [
      ...visibleIssues.flatMap((issue) =>
        analyzeIssue(issue, config, now),
      ),
      ...visiblePullRequests.flatMap((pullRequest) =>
        analyzePullRequest(pullRequest, config, now),
      ),
    ].sort(
      (left, right) =>
        right.points - left.points || right.inactiveDays - left.inactiveDays,
    );
    const totalPoints = findings.reduce((total, finding) => total + finding.points, 0);
    const score = Math.min(totalPoints, MAX_SCORE);

    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      repository: repository.fullName,
      score,
      grade: gradeFor(score),
      summary: {
        issuesScanned: snapshot.issues.length,
        pullRequestsScanned: snapshot.pullRequests.length,
        truncated: snapshot.truncatedIssues || snapshot.truncatedPullRequests,
        findings: findings.length,
        totalPoints,
        medianInactiveDays: medianInactiveDays(findings),
        byKind: countByKind(findings),
      },
      findings,
    };
  }
}

function analyzeIssue(
  issue: GitHubIssue,
  config: RadarConfig,
  now: Date,
): AttentionFinding[] {
  const ageDays = elapsedDays(issue.createdAt, now);
  const inactiveDays = elapsedDays(issue.updatedAt, now);

  const unanswered =
    issue.maintainerReplied !== undefined
      ? !issue.maintainerReplied
      : issue.comments === 0;

  if (unanswered && ageDays >= config.unansweredIssueDays) {
    const reason =
      issue.comments > 0
        ? `Open for ${ageDays} days without a maintainer response.`
        : `Open for ${ageDays} days without a response.`;
    return [
      finding(
        issue,
        "unanswered_issue",
        severityFor(ageDays, config.unansweredIssueDays),
        ageDays,
        inactiveDays,
        reason,
      ),
    ];
  }

  if (inactiveDays >= config.staleIssueDays) {
    return [
      finding(
        issue,
        "stale_issue",
        severityFor(inactiveDays, config.staleIssueDays),
        ageDays,
        inactiveDays,
        `No activity for ${inactiveDays} days.`,
      ),
    ];
  }

  return [];
}

function analyzePullRequest(
  pullRequest: GitHubPullRequest,
  config: RadarConfig,
  now: Date,
): AttentionFinding[] {
  const ageDays = elapsedDays(pullRequest.createdAt, now);
  const inactiveDays = elapsedDays(pullRequest.updatedAt, now);
  const reviewTargets =
    pullRequest.requestedReviewers.length + pullRequest.requestedTeams.length;

  if (
    pullRequest.reviewDecision === "APPROVED" &&
    inactiveDays >= config.approvedPullRequestDays
  ) {
    return [
      finding(
        pullRequest,
        "approved_unmerged_pr",
        severityFor(inactiveDays, config.approvedPullRequestDays),
        ageDays,
        inactiveDays,
        `Approved pull request waiting to merge for ${inactiveDays} days.`,
      ),
    ];
  }

  const waitingOnAuthor =
    pullRequest.reviewDecision === "CHANGES_REQUESTED" && reviewTargets === 0;
  const waitingDays = reviewTargets > 0 ? inactiveDays : ageDays;
  const isWaitingForReview =
    !waitingOnAuthor &&
    ((reviewTargets > 0 && inactiveDays >= config.reviewWaitDays) ||
      (!pullRequest.reviewed && ageDays >= config.reviewWaitDays));

  if (isWaitingForReview) {
    const reason =
      reviewTargets > 0
        ? `Review requested from ${reviewTargets} reviewer target(s) with no activity for ${inactiveDays} days.`
        : `Open for ${ageDays} days without a review.`;
    return [
      finding(
        pullRequest,
        "waiting_for_review",
        severityFor(waitingDays, config.reviewWaitDays),
        ageDays,
        inactiveDays,
        reason,
      ),
    ];
  }

  if (inactiveDays >= config.stalePullRequestDays) {
    return [
      finding(
        pullRequest,
        "stale_pull_request",
        severityFor(inactiveDays, config.stalePullRequestDays),
        ageDays,
        inactiveDays,
        `No pull request activity for ${inactiveDays} days.`,
      ),
    ];
  }

  return [];
}

function finding(
  item: GitHubIssue | GitHubPullRequest,
  kind: FindingKind,
  severity: FindingSeverity,
  ageDays: number,
  inactiveDays: number,
  reason: string,
): AttentionFinding {
  return {
    kind,
    severity,
    points: POINTS[kind][severity],
    number: item.number,
    title: item.title,
    url: item.url,
    author: item.author,
    labels: item.labels,
    ageDays,
    inactiveDays,
    reason,
  };
}

function severityFor(days: number, threshold: number): FindingSeverity {
  if (days >= threshold * 4) return "critical";
  if (days >= threshold * 2) return "high";
  return "medium";
}

function elapsedDays(timestamp: string, now: Date): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - new Date(timestamp).getTime()) / DAY_IN_MILLISECONDS),
  );
}

function hasIgnoredLabel(labels: string[], ignoredLabels: Set<string>): boolean {
  return labels.some((label) => ignoredLabels.has(label.toLowerCase()));
}

function gradeFor(score: number): RadarGrade {
  if (score >= 80) return "critical";
  if (score >= 50) return "overloaded";
  if (score >= 20) return "watch";
  return "healthy";
}

function countByKind(findings: AttentionFinding[]): Record<FindingKind, number> {
  const counts: Record<FindingKind, number> = {
    unanswered_issue: 0,
    stale_issue: 0,
    waiting_for_review: 0,
    approved_unmerged_pr: 0,
    stale_pull_request: 0,
  };

  for (const finding of findings) counts[finding.kind] += 1;
  return counts;
}

function medianInactiveDays(findings: AttentionFinding[]): number {
  if (findings.length === 0) return 0;
  const sorted = findings.map((item) => item.inactiveDays).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

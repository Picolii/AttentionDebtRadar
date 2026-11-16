export const FINDING_KINDS = [
  "unanswered_issue",
  "stale_issue",
  "waiting_for_review",
  "stale_pull_request",
] as const;

export type FindingKind = (typeof FINDING_KINDS)[number];
export type FindingSeverity = "medium" | "high" | "critical";
export type RadarGrade = "healthy" | "watch" | "overloaded" | "critical";

export interface AttentionFinding {
  kind: FindingKind;
  severity: FindingSeverity;
  points: number;
  number: number;
  title: string;
  url: string;
  author: string;
  labels: string[];
  ageDays: number;
  inactiveDays: number;
  reason: string;
}

export interface AttentionDebtReport {
  schemaVersion: 1;
  generatedAt: string;
  repository: string;
  score: number;
  grade: RadarGrade;
  summary: {
    issuesScanned: number;
    pullRequestsScanned: number;
    truncated: boolean;
    findings: number;
    /** Sum of all finding points before the score is capped at 100. */
    totalPoints: number;
    byKind: Record<FindingKind, number>;
  };
  findings: AttentionFinding[];
}

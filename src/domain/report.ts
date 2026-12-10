export const FINDING_KINDS = [
  "unanswered_issue",
  "stale_issue",
  "waiting_for_review",
  "approved_unmerged_pr",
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

export interface ReportTrend {
  previousGeneratedAt: string;
  previousScore: number;
  scoreDelta: number;
  totalPointsDelta: number;
  findingsDelta: number;
  newFindings: number;
  resolvedFindings: number;
}

export interface ShieldsBadge {
  schemaVersion: 1;
  label: string;
  message: string;
  color: "brightgreen" | "yellow" | "orange" | "red";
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
    /** Median inactive days across all findings, or 0 when there are none. */
    medianInactiveDays: number;
    byKind: Record<FindingKind, number>;
  };
  trend?: ReportTrend;
  findings: AttentionFinding[];
}

export type PullRequestReviewDecision =
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "REVIEW_REQUIRED"
  | null;

export interface GitHubIssue {
  number: number;
  title: string;
  url: string;
  author: string;
  labels: string[];
  comments: number;
  /** Whether a repository maintainer has commented. Undefined when unknown (REST). */
  maintainerReplied?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  url: string;
  author: string;
  labels: string[];
  draft: boolean;
  requestedReviewers: string[];
  requestedTeams: string[];
  /** Whether at least one review was submitted, whatever its outcome. */
  reviewed: boolean;
  /** Latest review decision when known (GraphQL or REST search). */
  reviewDecision?: PullRequestReviewDecision;
  createdAt: string;
  updatedAt: string;
}

export interface RepositorySnapshot {
  issues: GitHubIssue[];
  pullRequests: GitHubPullRequest[];
  truncatedIssues: boolean;
  truncatedPullRequests: boolean;
}

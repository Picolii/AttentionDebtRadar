export interface GitHubIssue {
  number: number;
  title: string;
  url: string;
  author: string;
  labels: string[];
  comments: number;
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
  createdAt: string;
  updatedAt: string;
}

export interface RepositorySnapshot {
  issues: GitHubIssue[];
  pullRequests: GitHubPullRequest[];
  truncatedIssues: boolean;
  truncatedPullRequests: boolean;
}

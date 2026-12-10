export interface RadarConfig {
  repository: string;
  output: string;
  unansweredIssueDays: number;
  staleIssueDays: number;
  reviewWaitDays: number;
  approvedPullRequestDays: number;
  stalePullRequestDays: number;
  maxItemsPerType: number;
  ignoreDraftPullRequests: boolean;
  ignoreLabels: string[];
  /** Logins whose issues and pull requests are left out, such as bots. */
  ignoreAuthors: string[];
}

export type RadarConfigInput = Partial<Omit<RadarConfig, "repository">> &
  Pick<RadarConfig, "repository">;

export interface RepositoryRef {
  owner: string;
  name: string;
  fullName: string;
}

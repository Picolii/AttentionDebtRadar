export interface RadarConfig {
  repository: string;
  output: string;
  unansweredIssueDays: number;
  staleIssueDays: number;
  reviewWaitDays: number;
  stalePullRequestDays: number;
  maxItemsPerType: number;
  ignoreDraftPullRequests: boolean;
  ignoreLabels: string[];
}

export type RadarConfigInput = Partial<Omit<RadarConfig, "repository">> &
  Pick<RadarConfig, "repository">;

export interface RepositoryRef {
  owner: string;
  name: string;
  fullName: string;
}

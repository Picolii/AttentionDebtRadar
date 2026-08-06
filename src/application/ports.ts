import type { RepositorySnapshot } from "../domain/github.js";
import type { AttentionDebtReport } from "../domain/report.js";

export interface GitHubGateway {
  getRepositorySnapshot(
    owner: string,
    repository: string,
    maxItemsPerType: number,
  ): Promise<RepositorySnapshot>;
}

export interface Clock {
  now(): Date;
}

export interface ReportWriter {
  write(path: string, report: AttentionDebtReport): Promise<void>;
}

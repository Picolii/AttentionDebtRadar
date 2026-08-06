import type { RadarConfig, RepositoryRef } from "../domain/config.js";
import type { AttentionDebtReport } from "../domain/report.js";
import type { AnalyzeAttentionDebt } from "./analyze-attention-debt.js";
import type { GitHubGateway, ReportWriter } from "./ports.js";

export class ScanRepository {
  public constructor(
    private readonly github: GitHubGateway,
    private readonly analyzer: AnalyzeAttentionDebt,
    private readonly writer: ReportWriter,
  ) {}

  public async execute(
    config: RadarConfig,
    repository: RepositoryRef,
  ): Promise<AttentionDebtReport> {
    const snapshot = await this.github.getRepositorySnapshot(
      repository.owner,
      repository.name,
      config.maxItemsPerType,
    );
    const report = this.analyzer.execute(snapshot, config, repository);
    await this.writer.write(config.output, report);
    return report;
  }
}

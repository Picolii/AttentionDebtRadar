import { AnalyzeAttentionDebt } from "./application/analyze-attention-debt.js";
import { ScanRepository } from "./application/scan-repository.js";
import { normalizeConfig, parseRepository } from "./config/normalize-config.js";
import type { RadarConfigInput } from "./domain/config.js";
import { JsonReportWriter } from "./infrastructure/json-report-writer.js";
import {
  RestGitHubClient,
  type RestGitHubClientOptions,
} from "./infrastructure/rest-github-client.js";
import { SystemClock } from "./infrastructure/system-clock.js";

export type AttentionDebtRadarOptions = RestGitHubClientOptions;

export async function scanRepository(
  input: RadarConfigInput,
  options: AttentionDebtRadarOptions = {},
) {
  const config = normalizeConfig(input);
  const repository = parseRepository(config.repository);
  const scanner = new ScanRepository(
    new RestGitHubClient(options),
    new AnalyzeAttentionDebt(new SystemClock()),
    new JsonReportWriter(),
  );
  return scanner.execute(config, repository);
}

export { AnalyzeAttentionDebt } from "./application/analyze-attention-debt.js";
export { compareReports } from "./application/compare-reports.js";
export type { Clock, GitHubGateway, ReportWriter } from "./application/ports.js";
export { renderShieldsBadge } from "./application/render-badge.js";
export {
  renderHtmlDashboard,
  type HtmlDashboardOptions,
} from "./application/render-html-dashboard.js";
export {
  renderMarkdownSummary,
  type MarkdownSummaryOptions,
} from "./application/render-markdown-summary.js";
export { ScanRepository } from "./application/scan-repository.js";
export { normalizeConfig, parseRepository } from "./config/normalize-config.js";
export type {
  RadarConfig,
  RadarConfigInput,
  RepositoryRef,
} from "./domain/config.js";
export type {
  GitHubIssue,
  GitHubPullRequest,
  PullRequestReviewDecision,
  RepositorySnapshot,
} from "./domain/github.js";
export type {
  AttentionDebtReport,
  AttentionFinding,
  FindingKind,
  FindingSeverity,
  RadarGrade,
  ReportTrend,
  ShieldsBadge,
} from "./domain/report.js";
export {
  GraphQLGitHubClient,
  type GraphQLGitHubClientOptions,
} from "./infrastructure/graphql-github-client.js";
export { JsonReportWriter } from "./infrastructure/json-report-writer.js";
export { RestGitHubClient } from "./infrastructure/rest-github-client.js";
export { SystemClock } from "./infrastructure/system-clock.js";

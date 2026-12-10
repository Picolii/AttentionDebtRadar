import type { AttentionDebtReport, ReportTrend } from "../domain/report.js";

/**
 * Computes the delta between a previous scan and the current scan of the same repository.
 */
export function compareReports(
  previous: AttentionDebtReport,
  current: AttentionDebtReport,
): ReportTrend {
  const previousNumbers = new Set(previous.findings.map((finding) => finding.number));
  const currentNumbers = new Set(current.findings.map((finding) => finding.number));

  let newFindings = 0;
  for (const number of currentNumbers) {
    if (!previousNumbers.has(number)) newFindings += 1;
  }

  let resolvedFindings = 0;
  for (const number of previousNumbers) {
    if (!currentNumbers.has(number)) resolvedFindings += 1;
  }

  return {
    previousGeneratedAt: previous.generatedAt,
    previousScore: previous.score,
    scoreDelta: current.score - previous.score,
    totalPointsDelta: current.summary.totalPoints - previous.summary.totalPoints,
    findingsDelta: current.summary.findings - previous.summary.findings,
    newFindings,
    resolvedFindings,
  };
}

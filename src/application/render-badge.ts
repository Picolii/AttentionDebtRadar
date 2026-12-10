import type {
  AttentionDebtReport,
  RadarGrade,
  ShieldsBadge,
} from "../domain/report.js";

const GRADE_COLORS: Record<RadarGrade, ShieldsBadge["color"]> = {
  healthy: "brightgreen",
  watch: "yellow",
  overloaded: "orange",
  critical: "red",
};

/**
 * Renders a Shields.io endpoint badge JSON payload from a report.
 * Host the generated file (e.g. on GitHub raw/Pages) and point
 * https://img.shields.io/endpoint?url=<raw-url> to it.
 */
export function renderShieldsBadge(
  report: AttentionDebtReport,
  label = "attention debt",
): ShieldsBadge {
  return {
    schemaVersion: 1,
    label,
    message: `${report.score}/100 (${report.grade})`,
    color: GRADE_COLORS[report.grade],
  };
}

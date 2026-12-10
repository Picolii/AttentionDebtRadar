import type {
  AttentionDebtReport,
  AttentionFinding,
  FindingKind,
  RadarGrade,
} from "../domain/report.js";
import { renderMarkdownSummary } from "./render-markdown-summary.js";

const KIND_META: Record<
  FindingKind,
  { label: string; shortLabel: string; color: string; action: string; itemType: "pr" | "issue" }
> = {
  waiting_for_review: {
    label: "Waiting for review",
    shortLabel: "Needs review",
    color: "#f97316",
    action: "Review waiting pull requests",
    itemType: "pr",
  },
  approved_unmerged_pr: {
    label: "Approved PR unmerged",
    shortLabel: "Ready to merge",
    color: "#eab308",
    action: "Merge approved pull requests",
    itemType: "pr",
  },
  unanswered_issue: {
    label: "Unanswered issue",
    shortLabel: "Unanswered",
    color: "#ef4444",
    action: "Reply to unanswered issues",
    itemType: "issue",
  },
  stale_pull_request: {
    label: "Inactive pull request",
    shortLabel: "Stale PR",
    color: "#a855f7",
    action: "Revive or close stale PRs",
    itemType: "pr",
  },
  stale_issue: {
    label: "Inactive issue",
    shortLabel: "Stale issue",
    color: "#3b82f6",
    action: "Triage inactive issues",
    itemType: "issue",
  },
};

const GRADE_META: Record<
  RadarGrade,
  { accent: string; soft: string; label: string; diagnosis: string }
> = {
  healthy: {
    accent: "#22c55e",
    soft: "rgba(34, 197, 94, 0.14)",
    label: "Healthy",
    diagnosis: "Maintainer attention is keeping up with open work.",
  },
  watch: {
    accent: "#eab308",
    soft: "rgba(234, 179, 8, 0.14)",
    label: "Watch",
    diagnosis: "A few items are starting to wait — quick triage will keep debt low.",
  },
  overloaded: {
    accent: "#f97316",
    soft: "rgba(249, 115, 22, 0.14)",
    label: "Overloaded",
    diagnosis: "Backlog is building up and contributors are waiting longer than expected.",
  },
  critical: {
    accent: "#ef4444",
    soft: "rgba(239, 68, 68, 0.14)",
    label: "Critical",
    diagnosis: "Significant attention debt — prioritize the top actions to regain flow.",
  },
};

/**
 * Renders a standalone, zero-dependency interactive HTML dashboard for a report.
 */
export function renderHtmlDashboard(report: AttentionDebtReport): string {
  const grade = GRADE_META[report.grade];
  const { summary, findings } = report;
  const totalScanned = summary.issuesScanned + summary.pullRequestsScanned;
  const debtRate =
    totalScanned > 0 ? Math.round((summary.findings / totalScanned) * 100) : 0;

  const prFindings = findings.filter(
    (item) => KIND_META[item.kind].itemType === "pr",
  ).length;
  const issueFindings = findings.length - prFindings;

  const oldestFinding = findings.reduce<AttentionFinding | undefined>(
    (oldest, item) =>
      !oldest || item.inactiveDays > oldest.inactiveDays ? item : oldest,
    undefined,
  );

  // Build prioritized recommended actions (non-zero finding kinds, sorted by total points impact)
  const actionOrder: FindingKind[] = [
    "waiting_for_review",
    "approved_unmerged_pr",
    "unanswered_issue",
    "stale_pull_request",
    "stale_issue",
  ];
  const actions = actionOrder
    .map((kind) => {
      const matching = findings.filter((item) => item.kind === kind);
      const points = matching.reduce((sum, item) => sum + item.points, 0);
      return { kind, count: matching.length, points, meta: KIND_META[kind] };
    })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.points - a.points);

  const actionsHtml =
    actions.length === 0
      ? `<div class="action-empty">No pending actions — everything looks healthy!</div>`
      : actions
          .map(
            (entry) => `
        <button class="action-row" type="button" data-filter-kind="${entry.kind}">
          <span class="action-dot" style="background:${entry.meta.color}"></span>
          <span class="action-body">
            <span class="action-title">${escapeHtml(entry.meta.action)}</span>
            <span class="action-sub">${entry.count} ${entry.count === 1 ? "item" : "items"} · ${escapeHtml(entry.meta.shortLabel)}</span>
          </span>
          <span class="action-impact">-${entry.points} pts</span>
          <span class="action-arrow" aria-hidden="true">›</span>
        </button>`,
          )
          .join("");

  // Aging buckets
  const buckets = [
    { id: "fresh", label: "< 14d", count: 0 },
    { id: "month", label: "14–30d", count: 0 },
    { id: "half", label: "1–6m", count: 0 },
    { id: "year", label: "6–12m", count: 0 },
    { id: "ancient", label: "1y+", count: 0 },
  ];
  for (const item of findings) {
    if (item.inactiveDays < 14) buckets[0]!.count += 1;
    else if (item.inactiveDays < 30) buckets[1]!.count += 1;
    else if (item.inactiveDays < 180) buckets[2]!.count += 1;
    else if (item.inactiveDays < 365) buckets[3]!.count += 1;
    else buckets[4]!.count += 1;
  }
  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));
  const histogramHtml = buckets
    .map((bucket) => {
      const pct = bucket.count === 0 ? 4 : Math.max(10, Math.round((bucket.count / maxBucket) * 100));
      return `
        <div class="hist-col" title="${bucket.label}: ${bucket.count} item(s)">
          <span class="hist-count">${bucket.count}</span>
          <div class="hist-track">
            <div class="hist-bar ${bucket.count === 0 ? "hist-zero" : ""}" style="height:${pct}%"></div>
          </div>
          <span class="hist-label">${bucket.label}</span>
        </div>`;
    })
    .join("");

  // Top labels across findings
  const labelCounts = new Map<string, number>();
  for (const item of findings) {
    for (const label of item.labels) {
      labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    }
  }
  const topLabels = Array.from(labelCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8);
  const topLabelsHtml =
    topLabels.length === 0
      ? `<span class="muted-note">No labels on current findings.</span>`
      : topLabels
          .map(
            ([label, count]) =>
              `<button class="label-filter" type="button" data-filter-label="${escapeHtml(label.toLowerCase())}">${escapeHtml(label)} <span class="label-count">${count}</span></button>`,
          )
          .join("");

  // Gauge SVG math
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference * (1 - Math.min(100, Math.max(0, report.score)) / 100);

  const trendHtml = report.trend
    ? `<div class="trend-badge ${report.trend.scoreDelta <= 0 ? "trend-down" : "trend-up"}">
        ${report.trend.scoreDelta > 0 ? `+${report.trend.scoreDelta}` : report.trend.scoreDelta} score
        · ${report.trend.newFindings} new · ${report.trend.resolvedFindings} resolved
      </div>`
    : "";

  const truncatedBanner = summary.truncated
    ? `<div class="notice"><strong>Partial scan:</strong> GitHub returned more open items than the configured scan limit (${summary.issuesScanned} issues, ${summary.pullRequestsScanned} PRs). Raise <code>maxItemsPerType</code> to scan more.</div>`
    : "";

  const rowsHtml =
    findings.length === 0
      ? `<div class="empty-state">No attention debt findings. Your maintainers are on top of everything!</div>`
      : findings.map(renderFindingItem).join("");

  const safeRepo = escapeHtml(report.repository);
  const repoUrl = `https://github.com/${report.repository}`;
  const safeGeneratedAt = escapeHtml(report.generatedAt);
  const markdown = renderMarkdownSummary(report);
  const safeMarkdownJson = escapeJsonForScript(markdown);
  const safeReportJson = escapeJsonForScript(JSON.stringify(report, null, 2));

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Attention Debt Radar — ${safeRepo}</title>
  <style>
    :root {
      --bg: #09090b;
      --bg-elevated: #111114;
      --bg-subtle: #18181b;
      --bg-hover: #1f1f24;
      --border: #27272a;
      --border-strong: #3f3f46;
      --text: #fafafa;
      --text-secondary: #a1a1aa;
      --text-muted: #71717a;
      --accent: ${grade.accent};
      --accent-soft: ${grade.soft};
      --brand: #3b82f6;
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 8px 24px rgba(0, 0, 0, 0.25);
    }
    html[data-theme="light"] {
      --bg: #f8fafc;
      --bg-elevated: #ffffff;
      --bg-subtle: #f1f5f9;
      --bg-hover: #e2e8f0;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --text: #0f172a;
      --text-secondary: #475569;
      --text-muted: #64748b;
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 8px 24px rgba(15, 23, 42, 0.04);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .topbar {
      position: sticky; top: 0; z-index: 20;
      background: color-mix(in srgb, var(--bg) 86%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .topbar-inner {
      max-width: 1240px; margin: 0 auto; padding: 14px 24px;
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .brand-icon {
      width: 34px; height: 34px; border-radius: 9px; flex-shrink: 0;
      background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
      display: grid; place-items: center; color: var(--accent);
    }
    .brand-text { min-width: 0; }
    .brand-kicker {
      font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase;
      color: var(--text-muted);
    }
    .brand-repo {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    }
    .brand-repo a {
      color: var(--text); text-decoration: none; font-size: 18px; font-weight: 700;
      letter-spacing: -0.02em;
    }
    .brand-repo a:hover { color: var(--brand); }
    .timestamp { font-size: 12px; color: var(--text-muted); }
    .topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--bg-elevated); border: 1px solid var(--border); color: var(--text);
      padding: 7px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 500;
      cursor: pointer; transition: border-color 0.15s, background 0.15s;
    }
    .btn:hover { border-color: var(--border-strong); background: var(--bg-hover); }
    .container { max-width: 1240px; margin: 0 auto; padding: 24px 24px 64px; }
    .notice {
      background: rgba(234, 179, 8, 0.1); border: 1px solid rgba(234, 179, 8, 0.3);
      color: var(--text); padding: 12px 16px; border-radius: 10px; font-size: 13px; margin-bottom: 20px;
    }
    .notice code {
      background: var(--bg-subtle); padding: 1px 6px; border-radius: 4px; font-size: 12px;
    }

    /* Bento Hero Grid */
    .bento {
      display: grid; grid-template-columns: 310px 1fr 340px; gap: 16px; margin-bottom: 16px;
    }
    @media (max-width: 1080px) { .bento { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 720px) { .bento { grid-template-columns: 1fr; } }

    .card {
      background: var(--bg-elevated); border: 1px solid var(--border);
      border-radius: 14px; padding: 20px; box-shadow: var(--shadow);
      display: flex; flex-direction: column;
    }
    .card-header {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      margin-bottom: 14px;
    }
    .card-title {
      margin: 0; font-size: 12px; font-weight: 600; text-transform: uppercase;
      letter-spacing: 0.07em; color: var(--text-muted);
    }

    /* Score Card */
    .score-card { justify-content: space-between; }
    .score-top { display: flex; align-items: center; gap: 18px; }
    .gauge { position: relative; width: 122px; height: 122px; flex-shrink: 0; }
    .gauge svg { width: 122px; height: 122px; transform: rotate(-90deg); }
    .gauge-center {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center;
    }
    .gauge-num { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
    .gauge-max { font-size: 11px; color: var(--text-muted); margin-top: 3px; }
    .score-info { min-width: 0; }
    .grade-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.02em;
      color: var(--accent); background: var(--accent-soft);
      border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
    }
    .grade-dot { width: 7px; height: 7px; border-radius: 999px; background: var(--accent); }
    .diagnosis { margin: 10px 0 0; font-size: 13px; color: var(--text-secondary); line-height: 1.45; }
    .trend-badge {
      margin-top: 10px; display: inline-block; font-size: 11.5px; font-weight: 500;
      padding: 3px 9px; border-radius: 6px; background: var(--bg-subtle); color: var(--text-secondary);
    }
    .trend-down { color: #4ade80; }
    .trend-up { color: #f87171; }
    .score-footer {
      margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border);
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
    }
    .mini-stat-label { font-size: 11px; color: var(--text-muted); }
    .mini-stat-val { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }

    /* Recommended Actions */
    .action-list { display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .action-row {
      width: 100%; display: flex; align-items: center; gap: 12px; text-align: left;
      background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 10px;
      padding: 10px 12px; color: var(--text); cursor: pointer;
      transition: border-color 0.15s, background 0.15s, transform 0.12s;
    }
    .action-row:hover, .action-row.active {
      border-color: var(--brand); background: var(--bg-hover); transform: translateY(-1px);
    }
    .action-dot { width: 9px; height: 9px; border-radius: 999px; flex-shrink: 0; }
    .action-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .action-title { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .action-sub { font-size: 11.5px; color: var(--text-muted); }
    .action-impact {
      font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums;
      color: var(--accent); background: var(--accent-soft); padding: 3px 8px; border-radius: 6px;
      white-space: nowrap;
    }
    .action-arrow { color: var(--text-muted); font-size: 18px; line-height: 1; }
    .action-empty {
      flex: 1; display: grid; place-items: center; color: var(--text-muted);
      font-size: 13px; background: var(--bg-subtle); border-radius: 10px; padding: 20px;
    }

    /* Debt Profile (Histogram + Labels) */
    .histogram {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px;
      height: 108px; align-items: end; padding: 6px 4px 2px;
    }
    .hist-col { display: flex; flex-direction: column; align-items: center; gap: 5px; height: 100%; }
    .hist-count { font-size: 11px; font-weight: 600; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
    .hist-track {
      flex: 1; width: 100%; max-width: 34px; display: flex; align-items: flex-end;
      background: var(--bg-subtle); border-radius: 6px; overflow: hidden;
    }
    .hist-bar {
      width: 100%; background: linear-gradient(180deg, #60a5fa, #3b82f6);
      border-radius: 6px 6px 0 0; transition: height 0.2s;
    }
    .hist-bar.hist-zero { background: var(--border); opacity: 0.45; }
    .hist-label { font-size: 10.5px; color: var(--text-muted); white-space: nowrap; }
    .labels-block { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border); }
    .label-cloud { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .label-filter {
      display: inline-flex; align-items: center; gap: 5px;
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-secondary);
      padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 500; cursor: pointer;
      transition: all 0.15s;
    }
    .label-filter:hover, .label-filter.active {
      background: var(--brand); border-color: var(--brand); color: #fff;
    }
    .label-filter.active .label-count { color: rgba(255, 255, 255, 0.85); }
    .label-count { font-size: 10.5px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .muted-note { font-size: 12px; color: var(--text-muted); }

    /* KPI Strip */
    .kpi-strip {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 18px;
    }
    @media (max-width: 820px) { .kpi-strip { grid-template-columns: repeat(2, 1fr); } }
    .kpi {
      background: var(--bg-elevated); border: 1px solid var(--border);
      border-radius: 12px; padding: 14px 16px;
    }
    .kpi-label { font-size: 11.5px; color: var(--text-muted); font-weight: 500; }
    .kpi-value { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 11.5px; color: var(--text-muted); margin-top: 2px; }

    /* Findings Workbench */
    .workbench { padding: 0; overflow: hidden; }
    .wb-toolbar {
      padding: 16px 20px; border-bottom: 1px solid var(--border);
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between;
    }
    .wb-left, .wb-right { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .segmented {
      display: inline-flex; background: var(--bg-subtle); border: 1px solid var(--border);
      border-radius: 8px; padding: 2px;
    }
    .seg-btn {
      background: transparent; border: none; color: var(--text-secondary);
      padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .seg-btn.active { background: var(--bg-elevated); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.2); }
    .search-input {
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text);
      padding: 7px 12px; border-radius: 8px; font-size: 13px; width: 250px; max-width: 100%;
    }
    .search-input:focus { outline: none; border-color: var(--brand); }
    .sort-select {
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text);
      padding: 7px 10px; border-radius: 8px; font-size: 12.5px; cursor: pointer;
    }
    .filter-bar {
      padding: 9px 20px; background: var(--bg-subtle); border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 12px; color: var(--text-secondary);
    }
    .clear-btn {
      background: none; border: none; color: var(--brand); font-size: 12px; font-weight: 600;
      cursor: pointer; padding: 2px 6px;
    }
    .clear-btn:hover { text-decoration: underline; }

    /* Finding Rows */
    .findings-list { display: flex; flex-direction: column; }
    .finding-item {
      display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: center;
      padding: 14px 20px; border-bottom: 1px solid var(--border);
      border-left: 3px solid transparent; transition: background 0.12s;
    }
    .finding-item:last-child { border-bottom: none; }
    .finding-item:hover { background: var(--bg-hover); }
    .finding-item[data-severity="critical"] { border-left-color: #ef4444; }
    .finding-item[data-severity="high"] { border-left-color: #f97316; }
    .finding-item[data-severity="medium"] { border-left-color: #eab308; }
    @media (max-width: 780px) {
      .finding-item { grid-template-columns: 1fr; gap: 10px; }
      .finding-metrics { justify-content: flex-start; }
    }
    .finding-main { min-width: 0; }
    .finding-title-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .item-num {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px;
      color: var(--text-muted); font-weight: 600; flex-shrink: 0;
    }
    .item-link {
      color: var(--text); text-decoration: none; font-size: 14px; font-weight: 600;
      word-break: break-word;
    }
    .item-link:hover { color: var(--brand); text-decoration: underline; }
    .type-tag {
      font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
      padding: 1px 6px; border-radius: 4px; background: var(--bg-subtle); color: var(--text-muted);
      border: 1px solid var(--border);
    }
    .finding-meta {
      margin-top: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
      font-size: 12px; color: var(--text-muted);
    }
    .chip {
      display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px;
      background: var(--bg-subtle); color: var(--text-secondary); border: 1px solid var(--border);
      cursor: pointer;
    }
    .chip:hover { border-color: var(--brand); color: var(--text); }
    .finding-metrics {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: flex-end;
    }
    .signal-pill {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500;
      color: var(--text-secondary); background: var(--bg-subtle); border: 1px solid var(--border);
      padding: 4px 10px; border-radius: 999px; white-space: nowrap;
    }
    .signal-dot { width: 7px; height: 7px; border-radius: 999px; }
    .sev-badge {
      font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
      padding: 3px 8px; border-radius: 6px; white-space: nowrap;
    }
    .sev-critical { background: rgba(239, 68, 68, 0.14); color: #f87171; }
    .sev-high { background: rgba(249, 115, 22, 0.14); color: #fb923c; }
    .sev-medium { background: rgba(234, 179, 8, 0.14); color: #facc15; }
    .age-col { text-align: right; min-width: 72px; }
    .age-primary { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .age-sub { font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .pts-pill {
      font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums;
      min-width: 54px; text-align: center; padding: 4px 8px; border-radius: 7px;
      background: var(--bg-subtle); color: var(--text); border: 1px solid var(--border);
    }
    .ext-link {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; border-radius: 7px; color: var(--text-muted);
      border: 1px solid transparent; text-decoration: none; font-size: 14px;
    }
    .ext-link:hover { border-color: var(--border-strong); color: var(--text); background: var(--bg-subtle); }
    .empty-state { padding: 48px 20px; text-align: center; color: var(--text-muted); font-size: 14px; }
    footer {
      margin-top: 24px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      font-size: 12px; color: var(--text-muted);
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <div class="brand-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" opacity="0.35" />
            <circle cx="12" cy="12" r="5" opacity="0.65" />
            <circle cx="12" cy="12" r="1.8" fill="currentColor" />
            <path d="M12 12L19 5" />
          </svg>
        </div>
        <div class="brand-text">
          <div class="brand-kicker">Attention Debt Radar</div>
          <div class="brand-repo">
            <a href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer">${safeRepo}</a>
            <span class="timestamp" id="scan-time" data-iso="${safeGeneratedAt}">${safeGeneratedAt}</span>
          </div>
        </div>
      </div>
      <div class="topbar-actions">
        <button class="btn" id="theme-toggle" type="button">Light mode</button>
        <button class="btn" id="copy-md" type="button">Copy Markdown</button>
        <button class="btn" id="download-json" type="button">Export JSON</button>
      </div>
    </div>
  </header>

  <main class="container">
    ${truncatedBanner}

    <section class="bento">
      <div class="card score-card">
        <div class="card-header">
          <h2 class="card-title">Repository Health</h2>
        </div>
        <div class="score-top">
          <div class="gauge">
            <svg viewBox="0 0 122 122">
              <circle cx="61" cy="61" r="${radius}" fill="none" stroke="var(--border)" stroke-width="10" />
              <circle cx="61" cy="61" r="${radius}" fill="none" stroke="${grade.accent}" stroke-width="10"
                stroke-linecap="round" stroke-dasharray="${circumference.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}" />
            </svg>
            <div class="gauge-center">
              <span class="gauge-num">${report.score}</span>
              <span class="gauge-max">/ 100</span>
            </div>
          </div>
          <div class="score-info">
            <span class="grade-pill"><span class="grade-dot"></span>${grade.label}</span>
            <p class="diagnosis">${escapeHtml(grade.diagnosis)}</p>
            ${trendHtml}
          </div>
        </div>
        <div class="score-footer">
          <div>
            <div class="mini-stat-label">Uncapped Points</div>
            <div class="mini-stat-val">${summary.totalPoints.toLocaleString("en-US")} pts</div>
          </div>
          <div>
            <div class="mini-stat-label">Waiting Ratio</div>
            <div class="mini-stat-val">${debtRate}% of open</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Recommended Actions</h2>
          <span class="muted-note">Click to filter</span>
        </div>
        <div class="action-list">${actionsHtml}</div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Inactivity Distribution</h2>
        </div>
        <div class="histogram">${histogramHtml}</div>
        <div class="labels-block">
          <div class="card-title">Top Labels</div>
          <div class="label-cloud">${topLabelsHtml}</div>
        </div>
      </div>
    </section>

    <section class="kpi-strip">
      <div class="kpi">
        <div class="kpi-label">Items Waiting</div>
        <div class="kpi-value">${summary.findings}</div>
        <div class="kpi-sub">${prFindings} PRs · ${issueFindings} issues</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Median Inactivity</div>
        <div class="kpi-value">${formatDuration(summary.medianInactiveDays)}</div>
        <div class="kpi-sub">${summary.medianInactiveDays.toLocaleString("en-US")} days</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Oldest Waiting Item</div>
        <div class="kpi-value">${oldestFinding ? formatDuration(oldestFinding.inactiveDays) : "—"}</div>
        <div class="kpi-sub">${oldestFinding ? `#${oldestFinding.number} · ${oldestFinding.inactiveDays.toLocaleString("en-US")}d inactive` : "No findings"}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Scan Coverage</div>
        <div class="kpi-value">${totalScanned}</div>
        <div class="kpi-sub">${summary.issuesScanned} issues · ${summary.pullRequestsScanned} PRs${summary.truncated ? " (partial)" : ""}</div>
      </div>
    </section>

    <section class="card workbench" id="workbench">
      <div class="wb-toolbar">
        <div class="wb-left">
          <div class="segmented" id="type-tabs">
            <button class="seg-btn active" type="button" data-type="all">All (${findings.length})</button>
            <button class="seg-btn" type="button" data-type="pr">PRs (${prFindings})</button>
            <button class="seg-btn" type="button" data-type="issue">Issues (${issueFindings})</button>
          </div>
          <div class="segmented" id="severity-pills">
            <button class="seg-btn active" type="button" data-severity="all">All</button>
            <button class="seg-btn" type="button" data-severity="critical">Critical</button>
            <button class="seg-btn" type="button" data-severity="high">High</button>
            <button class="seg-btn" type="button" data-severity="medium">Medium</button>
          </div>
        </div>
        <div class="wb-right">
          <input class="search-input" id="search" type="search" placeholder="Search title, #num, @author, label..." />
          <select class="sort-select" id="sort-select" aria-label="Sort findings">
            <option value="points">Sort: Highest Priority</option>
            <option value="inactive">Sort: Most Inactive</option>
            <option value="oldest">Sort: Oldest Created</option>
            <option value="newest">Sort: Most Recent</option>
          </select>
        </div>
      </div>

      <div class="filter-bar">
        <span id="visible-count">Showing ${findings.length} of ${findings.length} findings</span>
        <button class="clear-btn" id="clear-filters" type="button" hidden>Clear active filters</button>
      </div>

      <div class="findings-list" id="findings-list">${rowsHtml}</div>
      <div class="empty-state" id="no-matches" hidden>No findings match the current filters.</div>
    </section>

    <footer>
      <span>Attention Debt Radar · Schema v${report.schemaVersion}</span>
      <span>Tip: click any action or label chip to slice the queue</span>
    </footer>
  </main>

  <script>
    const MARKDOWN = ${safeMarkdownJson};
    const REPORT_JSON = ${safeReportJson};
    const REPO_SLUG = ${escapeJsonForScript(report.repository.replace("/", "-"))};

    // Format ISO timestamp into local human-readable date
    const timeEl = document.getElementById("scan-time");
    if (timeEl && timeEl.dataset.iso) {
      const parsed = new Date(timeEl.dataset.iso);
      if (!Number.isNaN(parsed.getTime())) {
        timeEl.textContent = "Scanned " + new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(parsed);
      }
    }

    // Theme toggle
    const themeBtn = document.getElementById("theme-toggle");
    themeBtn.addEventListener("click", () => {
      const root = document.documentElement;
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      themeBtn.textContent = next === "dark" ? "Light mode" : "Dark mode";
    });

    const state = { type: "all", kind: "all", severity: "all", label: "", query: "", sort: "points" };
    const listEl = document.getElementById("findings-list");
    const items = Array.from(listEl.querySelectorAll(".finding-item"));
    const searchInput = document.getElementById("search");
    const sortSelect = document.getElementById("sort-select");
    const visibleCountEl = document.getElementById("visible-count");
    const clearBtn = document.getElementById("clear-filters");
    const noMatchesEl = document.getElementById("no-matches");

    function render() {
      const q = state.query.trim().toLowerCase();
      let shown = 0;

      const sorted = [...items].sort((a, b) => {
        if (state.sort === "inactive") return Number(b.dataset.inactive) - Number(a.dataset.inactive);
        if (state.sort === "oldest") return Number(b.dataset.age) - Number(a.dataset.age);
        if (state.sort === "newest") return Number(a.dataset.age) - Number(b.dataset.age);
        return Number(b.dataset.points) - Number(a.dataset.points) || Number(b.dataset.inactive) - Number(a.dataset.inactive);
      });

      for (const el of sorted) {
        listEl.appendChild(el);
        const labels = (el.dataset.labels || "").split("|").filter(Boolean);
        const okType = state.type === "all" || el.dataset.type === state.type;
        const okKind = state.kind === "all" || el.dataset.kind === state.kind;
        const okSev = state.severity === "all" || el.dataset.severity === state.severity;
        const okLabel = !state.label || labels.includes(state.label);
        const okQuery = !q || (el.dataset.search || "").includes(q);
        const visible = okType && okKind && okSev && okLabel && okQuery;
        el.style.display = visible ? "" : "none";
        if (visible) shown += 1;
      }

      const hasFilters = state.type !== "all" || state.kind !== "all" || state.severity !== "all" || Boolean(state.label) || Boolean(q);
      const activeParts = [];
      if (state.kind !== "all") activeParts.push("signal: " + state.kind.replace(/_/g, " "));
      if (state.label) activeParts.push("label: " + state.label);
      const suffix = activeParts.length ? " (" + activeParts.join(", ") + ")" : "";
      visibleCountEl.textContent = "Showing " + shown + " of " + items.length + " findings" + suffix;
      clearBtn.hidden = !hasFilters;
      noMatchesEl.hidden = items.length === 0 || shown > 0;

      document.querySelectorAll(".action-row").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.filterKind === state.kind),
      );
      document.querySelectorAll(".label-filter").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.filterLabel === state.label),
      );
    }

    searchInput.addEventListener("input", () => { state.query = searchInput.value; render(); });
    sortSelect.addEventListener("change", () => { state.sort = sortSelect.value; render(); });

    document.querySelectorAll("#type-tabs .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.type = btn.dataset.type;
        document.querySelectorAll("#type-tabs .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    });

    document.querySelectorAll("#severity-pills .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.severity = btn.dataset.severity;
        document.querySelectorAll("#severity-pills .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    });

    document.querySelectorAll(".action-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.filterKind;
        state.kind = state.kind === kind ? "all" : kind;
        render();
        if (state.kind !== "all") {
          document.getElementById("workbench").scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    document.querySelectorAll("[data-filter-label]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const label = btn.dataset.filterLabel;
        state.label = state.label === label ? "" : label;
        render();
      });
    });

    clearBtn.addEventListener("click", () => {
      state.type = "all"; state.kind = "all"; state.severity = "all"; state.label = ""; state.query = "";
      searchInput.value = "";
      document.querySelectorAll("#type-tabs .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.type === "all"));
      document.querySelectorAll("#severity-pills .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.severity === "all"));
      render();
    });

    document.getElementById("copy-md").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(MARKDOWN);
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = "Copy Markdown"), 1800);
      } catch {
        btn.textContent = "Copy failed";
      }
    });

    document.getElementById("download-json").addEventListener("click", () => {
      const blob = new Blob([REPORT_JSON], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "attention-debt-" + REPO_SLUG + ".json";
      a.click();
      URL.revokeObjectURL(url);
    });
  </script>
</body>
</html>
`;
}

function renderFindingItem(finding: AttentionFinding): string {
  const meta = KIND_META[finding.kind];
  const safeUrl = isSafeUrl(finding.url) ? escapeHtml(finding.url) : "";
  const titleHtml = safeUrl
    ? `<a class="item-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(finding.title)}</a>`
    : `<span class="item-link">${escapeHtml(finding.title)}</span>`;
  const labelsHtml = finding.labels
    .slice(0, 5)
    .map(
      (label) =>
        `<button class="chip" type="button" data-filter-label="${escapeHtml(label.toLowerCase())}">${escapeHtml(label)}</button>`,
    )
    .join("");
  const extButton = safeUrl
    ? `<a class="ext-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="Open on GitHub" aria-label="Open #${finding.number} on GitHub">↗</a>`
    : "";

  const normalizedLabels = finding.labels.map((l) => l.toLowerCase()).join("|");
  const searchBlob = escapeHtml(
    `#${finding.number} ${finding.title} @${finding.author} ${finding.labels.join(" ")} ${meta.label}`.toLowerCase(),
  );

  return `<article class="finding-item"
      data-type="${meta.itemType}"
      data-kind="${finding.kind}"
      data-severity="${finding.severity}"
      data-points="${finding.points}"
      data-inactive="${finding.inactiveDays}"
      data-age="${finding.ageDays}"
      data-labels="${escapeHtml(normalizedLabels)}"
      data-search="${searchBlob}">
    <div class="finding-main">
      <div class="finding-title-row">
        <span class="item-num">#${finding.number}</span>
        ${titleHtml}
        <span class="type-tag">${meta.itemType === "pr" ? "PR" : "Issue"}</span>
      </div>
      <div class="finding-meta">
        <span>@${escapeHtml(finding.author)}</span>
        <span>· opened ${formatDuration(finding.ageDays)} ago</span>
        ${labelsHtml}
      </div>
    </div>
    <div class="finding-metrics">
      <span class="signal-pill"><span class="signal-dot" style="background:${meta.color}"></span>${escapeHtml(meta.shortLabel)}</span>
      <span class="sev-badge sev-${finding.severity}">${finding.severity}</span>
      <div class="age-col">
        <div class="age-primary">${formatDuration(finding.inactiveDays)}</div>
        <div class="age-sub">${finding.inactiveDays.toLocaleString("en-US")}d quiet</div>
      </div>
      <span class="pts-pill">+${finding.points} pts</span>
      ${extButton}
    </div>
  </article>`;
}

function formatDuration(days: number): string {
  if (days < 30) return `${days}d`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    const remDays = days % 30;
    return remDays >= 5 ? `${months}mo ${remDays}d` : `${months}mo`;
  }
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return months > 0 ? `${years}y ${months}mo` : `${years}y`;
}

function isSafeUrl(url: string): boolean {
  return /^https:\/\/[^\s"'<>]+$/.test(url);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsonForScript(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

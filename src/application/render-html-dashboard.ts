import type { RadarConfig } from "../domain/config.js";
import type { RepositorySnapshot } from "../domain/github.js";
import type { AttentionDebtReport } from "../domain/report.js";
import { renderMarkdownSummary } from "./render-markdown-summary.js";

export interface HtmlDashboardOptions {
  /** Scan configuration used to initialize the live threshold simulator. */
  config?: RadarConfig;
  /** Raw repository snapshot enabling full live threshold recalculation in the browser. */
  snapshot?: RepositorySnapshot;
}

const DEFAULT_CLIENT_CONFIG = {
  unansweredIssueDays: 7,
  staleIssueDays: 30,
  reviewWaitDays: 3,
  approvedPullRequestDays: 3,
  stalePullRequestDays: 14,
  ignoreDraftPullRequests: true,
  ignoreLabels: ["no-radar", "wontfix"],
  ignoreAuthors: [] as string[],
};

/**
 * Renders a standalone, zero-dependency, interactive and customizable HTML dashboard
 * with a live client-side threshold simulator, triage checklist, clickable analytics,
 * dark/light theme, layout customization, and radar.config.json export.
 */
export function renderHtmlDashboard(
  report: AttentionDebtReport,
  options: HtmlDashboardOptions = {},
): string {
  const safeRepo = escapeHtml(report.repository);
  const repoUrl = `https://github.com/${report.repository}`;
  const safeGeneratedAt = escapeHtml(report.generatedAt);

  const clientConfig = options.config
    ? {
        repository: options.config.repository,
        output: options.config.output,
        unansweredIssueDays: options.config.unansweredIssueDays,
        staleIssueDays: options.config.staleIssueDays,
        reviewWaitDays: options.config.reviewWaitDays,
        approvedPullRequestDays: options.config.approvedPullRequestDays,
        stalePullRequestDays: options.config.stalePullRequestDays,
        maxItemsPerType: options.config.maxItemsPerType,
        ignoreDraftPullRequests: options.config.ignoreDraftPullRequests,
        ignoreLabels: options.config.ignoreLabels,
        ignoreAuthors: options.config.ignoreAuthors,
      }
    : {
        repository: report.repository,
        output: "attention-debt-report.json",
        ...DEFAULT_CLIENT_CONFIG,
        maxItemsPerType: 500,
      };

  // Pre-sanitize finding titles & URLs for SSR fallback / initial render and embed JSON safely.
  const initialData = {
    report,
    config: clientConfig,
    snapshot: options.snapshot ?? null,
    markdown: renderMarkdownSummary(report),
  };

  const safeDataJson = escapeJsonForScript(initialData);

  // Also include sanitized finding titles in a noscript fallback so static HTML tests & non-JS viewers work cleanly.
  const noscriptSummary = report.findings
    .slice(0, 10)
    .map((f) => {
      const link = isSafeUrl(f.url)
        ? `<a href="${escapeHtml(f.url)}">#${f.number} ${escapeHtml(f.title)}</a>`
        : `#${f.number} ${escapeHtml(f.title)}`;
      return `<li>${link} — ${escapeHtml(f.kind)} (${f.points} pts)</li>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en" data-theme="antigravity" data-bg-style="ambient">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Attention Debt Radar — ${safeRepo}</title>
  <style>
    :root, html[data-theme="midnight"] {
      --bg: #09090b;
      --bg-elevated: #111114;
      --bg-subtle: #18181b;
      --bg-hover: #1f1f24;
      --border: #27272a;
      --border-strong: #3f3f46;
      --text: #fafafa;
      --text-secondary: #a1a1aa;
      --text-muted: #71717a;
      --brand: #3b82f6;
      --brand-soft: rgba(59, 130, 246, 0.14);
      --accent: #ef4444;
      --accent-soft: rgba(239, 68, 68, 0.14);
      --glow-1: rgba(59, 130, 246, 0.14);
      --glow-2: rgba(139, 92, 246, 0.10);
      --pattern-color: rgba(255, 255, 255, 0.045);
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 10px 28px rgba(0, 0, 0, 0.25);
      --radius: 14px;
    }
    html[data-theme="antigravity"] {
      --bg: #070a12;
      --bg-elevated: rgba(15, 20, 34, 0.88);
      --bg-subtle: rgba(24, 32, 54, 0.82);
      --bg-hover: rgba(34, 45, 74, 0.88);
      --border: rgba(148, 163, 184, 0.14);
      --border-strong: rgba(148, 163, 184, 0.28);
      --text: #f8fafc;
      --text-secondary: #94a3b8;
      --text-muted: #64748b;
      --brand: #38bdf8;
      --brand-soft: rgba(56, 189, 248, 0.15);
      --glow-1: rgba(56, 189, 248, 0.16);
      --glow-2: rgba(129, 140, 248, 0.15);
      --pattern-color: rgba(148, 163, 184, 0.075);
      --shadow: 0 2px 4px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.32);
    }
    html[data-theme="vscode"] {
      --bg: #1e1e1e;
      --bg-elevated: #252526;
      --bg-subtle: #2d2d30;
      --bg-hover: #37373d;
      --border: #3c3c3c;
      --border-strong: #525252;
      --text: #cccccc;
      --text-secondary: #9d9d9d;
      --text-muted: #7a7a7a;
      --brand: #007acc;
      --brand-soft: rgba(0, 122, 204, 0.18);
      --glow-1: rgba(0, 122, 204, 0.14);
      --glow-2: rgba(78, 201, 176, 0.08);
      --pattern-color: rgba(255, 255, 255, 0.04);
      --shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
    }
    html[data-theme="tokyo"] {
      --bg: #1a1b26;
      --bg-elevated: #24283b;
      --bg-subtle: #1f2335;
      --bg-hover: #292e42;
      --border: #3b4261;
      --border-strong: #545c7e;
      --text: #c0caf5;
      --text-secondary: #9aa5ce;
      --text-muted: #565f89;
      --brand: #7aa2f7;
      --brand-soft: rgba(122, 162, 247, 0.16);
      --glow-1: rgba(122, 162, 247, 0.15);
      --glow-2: rgba(187, 154, 247, 0.13);
      --pattern-color: rgba(192, 202, 245, 0.055);
      --shadow: 0 4px 20px rgba(0, 0, 0, 0.32);
    }
    html[data-theme="catppuccin"] {
      --bg: #1e1e2e;
      --bg-elevated: #262637;
      --bg-subtle: #313244;
      --bg-hover: #3b3d54;
      --border: #45475a;
      --border-strong: #585b70;
      --text: #cdd6f4;
      --text-secondary: #a6adc8;
      --text-muted: #7f849c;
      --brand: #cba6f7;
      --brand-soft: rgba(203, 166, 247, 0.16);
      --glow-1: rgba(203, 166, 247, 0.15);
      --glow-2: rgba(137, 180, 250, 0.12);
      --pattern-color: rgba(205, 214, 244, 0.05);
      --shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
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
      --brand: #2563eb;
      --brand-soft: rgba(37, 99, 235, 0.12);
      --glow-1: rgba(59, 130, 246, 0.12);
      --glow-2: rgba(168, 85, 247, 0.08);
      --pattern-color: rgba(15, 23, 42, 0.055);
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 8px 24px rgba(15, 23, 42, 0.04);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background-color: var(--bg);
      color: var(--text);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      transition: background-color 0.2s ease, color 0.2s ease;
    }
    body.drawer-open { overflow: hidden; }
    html[data-bg-style="ambient"] body {
      background-image:
        radial-gradient(ellipse 68% 45% at 15% -5%, var(--glow-1), transparent 65%),
        radial-gradient(ellipse 55% 40% at 88% 5%, var(--glow-2), transparent 60%);
      background-attachment: fixed;
    }
    html[data-bg-style="grid"] body {
      background-image:
        linear-gradient(to right, var(--pattern-color) 1px, transparent 1px),
        linear-gradient(to bottom, var(--pattern-color) 1px, transparent 1px);
      background-size: 28px 28px;
      background-attachment: fixed;
    }
    html[data-bg-style="dots"] body {
      background-image:
        radial-gradient(var(--pattern-color) 1.3px, transparent 1.3px),
        radial-gradient(ellipse 65% 40% at 50% -10%, var(--glow-1), transparent 65%);
      background-size: 20px 20px, 100% 100%;
      background-attachment: fixed;
    }
    html[data-bg-style="solid"] body {
      background-image: none;
    }
    button, input, select { font-family: inherit; }

    /* Topbar */
    .topbar {
      position: sticky; top: 0; z-index: 30;
      background: color-mix(in srgb, var(--bg) 86%, transparent);
      backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--border);
    }
    .topbar-inner {
      max-width: 1280px; margin: 0 auto; padding: 12px 24px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .brand-icon {
      width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
      background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
      display: grid; place-items: center; color: var(--accent);
      transition: color 0.25s, background 0.25s, border-color 0.25s;
    }
    .brand-kicker {
      font-size: 10.5px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase;
      color: var(--text-muted); display: flex; align-items: center; gap: 8px;
    }
    .sim-pill {
      display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700;
      padding: 1px 7px; border-radius: 999px; background: var(--brand-soft); color: #60a5fa;
      border: 1px solid color-mix(in srgb, var(--brand) 40%, transparent);
    }
    .brand-repo { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .brand-repo a {
      color: var(--text); text-decoration: none; font-size: 18px; font-weight: 700; letter-spacing: -0.02em;
    }
    .brand-repo a:hover { color: var(--brand); }
    .timestamp { font-size: 12px; color: var(--text-muted); }
    .topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--bg-elevated); border: 1px solid var(--border); color: var(--text);
      padding: 7px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 500;
      cursor: pointer; transition: all 0.15s;
    }
    .btn:hover { border-color: var(--border-strong); background: var(--bg-hover); }
    .btn-primary {
      background: var(--brand); border-color: var(--brand); color: #fff;
    }
    .btn-primary:hover { background: #2563eb; border-color: #2563eb; }

    /* Main Layout */
    .container { max-width: 1280px; margin: 0 auto; padding: 22px 24px 72px; }
    .notice {
      background: rgba(234, 179, 8, 0.1); border: 1px solid rgba(234, 179, 8, 0.3);
      color: var(--text); padding: 11px 16px; border-radius: 10px; font-size: 13px; margin-bottom: 18px;
    }
    .notice code { background: var(--bg-subtle); padding: 1px 6px; border-radius: 4px; font-size: 12px; }

    /* Bento Grid */
    .bento {
      display: grid; grid-template-columns: 320px 1fr 340px; gap: 16px; margin-bottom: 16px;
    }
    @media (max-width: 1100px) { .bento { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 720px) { .bento { grid-template-columns: 1fr; } }

    .insights-row {
      display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px;
    }
    @media (max-width: 820px) { .insights-row { grid-template-columns: 1fr; } }

    .card {
      background: var(--bg-elevated); border: 1px solid var(--border);
      border-radius: var(--radius); padding: 18px 20px; box-shadow: var(--shadow);
      display: flex; flex-direction: column;
    }
    .card-header {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 14px;
    }
    .card-title {
      margin: 0; font-size: 11.5px; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.08em; color: var(--text-muted);
    }
    .muted-note { font-size: 11.5px; color: var(--text-muted); }

    /* Score Card */
    .score-card { justify-content: space-between; }
    .score-top { display: flex; align-items: center; gap: 18px; }
    .gauge { position: relative; width: 120px; height: 120px; flex-shrink: 0; }
    .gauge svg { width: 120px; height: 120px; transform: rotate(-90deg); }
    .gauge-ring { transition: stroke-dashoffset 0.35s ease, stroke 0.25s ease; }
    .gauge-center {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center;
    }
    .gauge-num { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
    .gauge-max { font-size: 11px; color: var(--text-muted); margin-top: 3px; }
    .score-info { min-width: 0; }
    .grade-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border-radius: 999px; font-size: 12px; font-weight: 700;
      color: var(--accent); background: var(--accent-soft);
      border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
    }
    .grade-dot { width: 7px; height: 7px; border-radius: 999px; background: var(--accent); }
    .diagnosis { margin: 9px 0 0; font-size: 12.5px; color: var(--text-secondary); line-height: 1.45; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
    .trend-badge {
      font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
      background: var(--bg-subtle); color: var(--text-secondary);
    }
    .trend-good { color: #4ade80; }
    .trend-bad { color: #f87171; }
    .score-footer {
      margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border);
      display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
    }
    .mini-stat-label { font-size: 11px; color: var(--text-muted); }
    .mini-stat-val { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }

    /* Recommended Actions */
    .action-list { display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .action-row {
      width: 100%; display: flex; align-items: center; gap: 12px; text-align: left;
      background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 10px;
      padding: 10px 12px; color: var(--text); cursor: pointer; transition: all 0.15s;
    }
    .action-row:hover, .action-row.active {
      border-color: var(--brand); background: var(--bg-hover); transform: translateY(-1px);
    }
    .action-dot { width: 9px; height: 9px; border-radius: 999px; flex-shrink: 0; }
    .action-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .action-title { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .action-sub { font-size: 11.5px; color: var(--text-muted); }
    .action-impact {
      font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums;
      color: var(--accent); background: var(--accent-soft); padding: 3px 8px; border-radius: 6px;
      white-space: nowrap;
    }
    .action-arrow { color: var(--text-muted); font-size: 18px; line-height: 1; }
    .action-empty {
      flex: 1; display: grid; place-items: center; color: var(--text-muted);
      font-size: 13px; background: var(--bg-subtle); border-radius: 10px; padding: 20px; text-align: center;
    }

    /* Stacked Signal Bar & Aging Histogram */
    .stacked-bar {
      height: 10px; border-radius: 999px; overflow: hidden; display: flex; gap: 2px;
      background: var(--bg-subtle); margin-bottom: 12px;
    }
    .stacked-seg { height: 100%; cursor: pointer; transition: opacity 0.15s; }
    .stacked-seg:hover { opacity: 0.8; }
    .histogram {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px;
      height: 112px; align-items: end; padding: 4px 2px 0;
    }
    .hist-btn {
      display: flex; flex-direction: column; align-items: center; gap: 5px; height: 100%;
      background: transparent; border: 1px solid transparent; border-radius: 8px; padding: 4px 2px;
      cursor: pointer; color: inherit; transition: all 0.15s;
    }
    .hist-btn:hover, .hist-btn.active { background: var(--bg-subtle); border-color: var(--brand); }
    .hist-count { font-size: 11px; font-weight: 700; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
    .hist-track {
      flex: 1; width: 100%; max-width: 34px; display: flex; align-items: flex-end;
      background: var(--bg-subtle); border-radius: 6px; overflow: hidden;
    }
    .hist-bar {
      width: 100%; background: linear-gradient(180deg, #60a5fa, #3b82f6);
      border-radius: 6px 6px 0 0; transition: height 0.25s ease;
    }
    .hist-bar.hist-zero { background: var(--border); opacity: 0.45; }
    .hist-label { font-size: 10.5px; color: var(--text-muted); white-space: nowrap; }

    /* Labels & Contributors Insights */
    .label-cloud { display: flex; flex-wrap: wrap; gap: 6px; }
    .label-filter {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-secondary);
      padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 500; cursor: pointer;
      transition: all 0.15s;
    }
    .label-filter:hover, .label-filter.active {
      background: var(--brand); border-color: var(--brand); color: #fff;
    }
    .label-filter.active .label-count { color: rgba(255, 255, 255, 0.85); }
    .label-count { font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .contrib-list { display: flex; flex-direction: column; gap: 7px; }
    .contrib-row {
      display: grid; grid-template-columns: 120px 1fr auto; align-items: center; gap: 10px;
      background: transparent; border: 1px solid transparent; border-radius: 8px;
      padding: 5px 8px; color: var(--text); cursor: pointer; text-align: left; font-size: 12.5px;
    }
    .contrib-row:hover, .contrib-row.active { background: var(--bg-subtle); border-color: var(--brand); }
    .contrib-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .contrib-track { height: 7px; background: var(--bg-subtle); border-radius: 999px; overflow: hidden; }
    .contrib-fill { height: 100%; background: #818cf8; border-radius: 999px; }
    .contrib-val { font-size: 11.5px; color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }

    /* KPI Strip */
    .kpi-strip {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 16px;
    }
    @media (max-width: 820px) { .kpi-strip { grid-template-columns: repeat(2, 1fr); } }
    .kpi {
      background: var(--bg-elevated); border: 1px solid var(--border);
      border-radius: 12px; padding: 14px 16px;
    }
    .kpi-label { font-size: 11.5px; color: var(--text-muted); font-weight: 500; }
    .kpi-value { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .kpi-sub { font-size: 11.5px; color: var(--text-muted); margin-top: 2px; }

    /* Workbench */
    .workbench { padding: 0; overflow: hidden; }
    .wb-toolbar {
      padding: 14px 18px; border-bottom: 1px solid var(--border);
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between;
    }
    .wb-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .segmented {
      display: inline-flex; background: var(--bg-subtle); border: 1px solid var(--border);
      border-radius: 8px; padding: 2px;
    }
    .seg-btn {
      background: transparent; border: none; color: var(--text-secondary);
      padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer;
    }
    .seg-btn.active { background: var(--bg-elevated); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22); }
    .search-input {
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text);
      padding: 7px 12px; border-radius: 8px; font-size: 13px; width: 240px; max-width: 100%;
    }
    .search-input:focus { outline: none; border-color: var(--brand); }
    .sort-select {
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text);
      padding: 7px 10px; border-radius: 8px; font-size: 12.5px; cursor: pointer;
    }
    .filter-bar {
      padding: 9px 18px; background: var(--bg-subtle); border-bottom: 1px solid var(--border);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 12px; color: var(--text-secondary);
    }
    .active-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .filter-chip {
      display: inline-flex; align-items: center; gap: 5px;
      background: var(--brand-soft); color: #60a5fa; border: 1px solid color-mix(in srgb, var(--brand) 35%, transparent);
      padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; cursor: pointer;
    }
    .clear-btn {
      background: none; border: none; color: var(--brand); font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .clear-btn:hover { text-decoration: underline; }

    /* Finding Rows */
    .findings-list { display: flex; flex-direction: column; }
    .finding-item {
      display: grid; grid-template-columns: 24px 1fr auto; gap: 12px; align-items: center;
      padding: 13px 18px; border-bottom: 1px solid var(--border);
      border-left: 3px solid transparent; transition: background 0.12s, opacity 0.15s;
    }
    .findings-list.compact .finding-item { padding: 8px 18px; }
    .findings-list.compact .finding-meta { display: none; }
    .finding-item:last-child { border-bottom: none; }
    .finding-item:hover { background: var(--bg-hover); }
    .finding-item.triaged { opacity: 0.48; }
    .finding-item.triaged .item-link { text-decoration: line-through; }
    .finding-item[data-severity="critical"] { border-left-color: #ef4444; }
    .finding-item[data-severity="high"] { border-left-color: #f97316; }
    .finding-item[data-severity="medium"] { border-left-color: #eab308; }
    @media (max-width: 780px) {
      .finding-item { grid-template-columns: 24px 1fr; }
      .finding-metrics { grid-column: 2; justify-content: flex-start; margin-top: 6px; }
    }
    .triage-check {
      width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--border-strong);
      background: transparent; color: #fff; display: grid; place-items: center;
      cursor: pointer; font-size: 11px; padding: 0; transition: all 0.15s;
    }
    .triage-check:hover { border-color: #22c55e; }
    .triage-check.checked { background: #22c55e; border-color: #22c55e; }
    .finding-main { min-width: 0; }
    .finding-title-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .item-num {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
      color: var(--text-muted); font-weight: 600; flex-shrink: 0;
    }
    .item-link {
      color: var(--text); text-decoration: none; font-size: 13.5px; font-weight: 600; word-break: break-word;
    }
    .item-link:hover { color: var(--brand); text-decoration: underline; }
    .type-tag {
      font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
      padding: 1px 6px; border-radius: 4px; background: var(--bg-subtle); color: var(--text-muted);
      border: 1px solid var(--border);
    }
    .finding-meta {
      margin-top: 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
      font-size: 12px; color: var(--text-muted);
    }
    .author-btn {
      background: none; border: none; padding: 0; color: var(--text-secondary);
      font-size: 12px; cursor: pointer;
    }
    .author-btn:hover { color: var(--brand); text-decoration: underline; }
    .chip {
      display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px;
      background: var(--bg-subtle); color: var(--text-secondary); border: 1px solid var(--border);
      cursor: pointer;
    }
    .chip:hover { border-color: var(--brand); color: var(--text); }
    .finding-metrics {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end;
    }
    .signal-pill {
      display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 500;
      color: var(--text-secondary); background: var(--bg-subtle); border: 1px solid var(--border);
      padding: 3px 9px; border-radius: 999px; white-space: nowrap;
    }
    .signal-dot { width: 7px; height: 7px; border-radius: 999px; }
    .sev-badge {
      font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
      padding: 3px 7px; border-radius: 6px; white-space: nowrap;
    }
    .sev-critical { background: rgba(239, 68, 68, 0.14); color: #f87171; }
    .sev-high { background: rgba(249, 115, 22, 0.14); color: #fb923c; }
    .sev-medium { background: rgba(234, 179, 8, 0.14); color: #facc15; }
    .age-col { text-align: right; min-width: 70px; }
    .age-primary { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .age-sub { font-size: 10.5px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .pts-pill {
      font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums;
      min-width: 52px; text-align: center; padding: 4px 7px; border-radius: 7px;
      background: var(--bg-subtle); color: var(--text); border: 1px solid var(--border);
    }
    .ext-link {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; border-radius: 7px; color: var(--text-muted);
      border: 1px solid transparent; text-decoration: none; font-size: 14px;
    }
    .ext-link:hover { border-color: var(--border-strong); color: var(--text); background: var(--bg-subtle); }
    .empty-state { padding: 48px 20px; text-align: center; color: var(--text-muted); font-size: 14px; }

    /* Customize Slide-Over Drawer */
    .drawer-backdrop {
      position: fixed; inset: 0; background: rgba(0, 0, 0, 0.58);
      backdrop-filter: blur(5px); z-index: 50;
      opacity: 0; pointer-events: none; transition: opacity 0.22s ease;
    }
    .drawer-backdrop.open { opacity: 1; pointer-events: auto; }
    .drawer {
      position: fixed; top: 0; right: 0; bottom: 0; width: 420px; max-width: 94vw;
      background: var(--bg-elevated); border-left: 1px solid var(--border);
      backdrop-filter: blur(20px);
      z-index: 60; transform: translateX(100%); transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex; flex-direction: column; box-shadow: -16px 0 48px rgba(0, 0, 0, 0.45);
    }
    .drawer.open { transform: translateX(0); }
    .drawer-header {
      padding: 18px 22px 14px; border-bottom: 1px solid var(--border);
      display: flex; flex-direction: column; gap: 14px; flex-shrink: 0;
    }
    .drawer-title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .drawer-header h3 { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: -0.01em; }
    .drawer-sub { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
    .icon-close {
      width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg-subtle); color: var(--text-secondary); cursor: pointer;
      display: grid; place-items: center; font-size: 16px; line-height: 1; transition: all 0.15s;
    }
    .icon-close:hover { background: var(--bg-hover); color: var(--text); border-color: var(--border-strong); }
    .drawer-tabs {
      display: grid; grid-template-columns: 1fr 1fr; gap: 4px;
      background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 9px; padding: 3px;
    }
    .drawer-tab {
      border: none; background: transparent; color: var(--text-secondary);
      padding: 7px 10px; border-radius: 7px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; transition: all 0.15s;
    }
    .drawer-tab.active {
      background: var(--bg-elevated); color: var(--text);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    }
    .drawer-body {
      padding: 20px 22px; overflow-y: auto; overscroll-behavior: contain;
      flex: 1; display: flex; flex-direction: column; gap: 22px;
    }
    .drawer-panel { display: flex; flex-direction: column; gap: 20px; }
    .drawer-group {
      background: var(--bg-subtle); border: 1px solid var(--border);
      border-radius: 12px; padding: 14px 16px;
    }
    .drawer-section-title {
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;
      color: var(--text-muted); margin-bottom: 12px;
    }
    .slider-row { margin-bottom: 14px; }
    .slider-row:last-child { margin-bottom: 0; }
    .slider-head { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; margin-bottom: 6px; }
    .slider-val {
      font-size: 11.5px; font-weight: 700; color: var(--brand); background: var(--brand-soft);
      padding: 2px 8px; border-radius: 6px; font-variant-numeric: tabular-nums;
    }
    input[type="range"] {
      -webkit-appearance: none; appearance: none; width: 100%; height: 5px;
      border-radius: 999px; background: var(--border); outline: none; cursor: pointer;
    }
    input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 16px; height: 16px;
      border-radius: 50%; background: var(--brand); border: 2px solid var(--bg-elevated);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35); cursor: pointer;
    }
    input[type="range"]::-moz-range-thumb {
      width: 16px; height: 16px; border-radius: 50%; background: var(--brand);
      border: 2px solid var(--bg-elevated); cursor: pointer;
    }
    .field-label { display: block; font-size: 12px; font-weight: 500; color: var(--text-secondary); margin: 10px 0 5px; }
    .text-input {
      width: 100%; background: var(--bg-elevated); border: 1px solid var(--border);
      color: var(--text); padding: 8px 11px; border-radius: 8px; font-size: 12.5px;
    }
    .text-input:focus { outline: none; border-color: var(--brand); }

    /* Styled Pill Switch */
    .toggle-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      font-size: 13px; padding: 7px 0; cursor: pointer; user-select: none;
    }
    .switch { position: relative; display: inline-block; width: 38px; height: 22px; flex-shrink: 0; }
    .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .switch-track {
      position: absolute; inset: 0; border-radius: 999px; background: var(--border-strong);
      transition: background 0.18s;
    }
    .switch-track::after {
      content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
      border-radius: 50%; background: #fff; transition: transform 0.18s;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
    }
    .switch input:checked + .switch-track { background: var(--brand); }
    .switch input:checked + .switch-track::after { transform: translateX(16px); }

    /* Theme Swatch Gallery */
    .theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .theme-card {
      display: flex; align-items: center; gap: 10px; text-align: left;
      background: var(--bg-elevated); border: 1.5px solid var(--border);
      border-radius: 10px; padding: 9px 10px; color: var(--text); cursor: pointer;
      transition: all 0.15s;
    }
    .theme-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
    .theme-card.active { border-color: var(--brand); box-shadow: 0 0 0 2px var(--brand-soft); }
    .theme-swatch {
      width: 28px; height: 28px; border-radius: 7px; flex-shrink: 0;
      border: 1px solid rgba(148, 163, 184, 0.25); position: relative; overflow: hidden;
    }
    .theme-swatch-accent {
      position: absolute; right: 0; bottom: 0; width: 12px; height: 12px; border-radius: 4px 0 0 0;
    }
    .theme-name { font-size: 12px; font-weight: 600; line-height: 1.2; }
    .theme-tag { font-size: 10px; color: var(--text-muted); }

    /* Background Pattern Picker */
    .bg-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .bg-btn {
      display: flex; align-items: center; justify-content: center; gap: 6px;
      background: var(--bg-elevated); border: 1.5px solid var(--border);
      color: var(--text-secondary); padding: 9px 10px; border-radius: 9px;
      font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.15s;
    }
    .bg-btn:hover { border-color: var(--border-strong); color: var(--text); }
    .bg-btn.active { border-color: var(--brand); color: var(--text); background: var(--brand-soft); }

    .drawer-footer {
      padding: 14px 22px; border-top: 1px solid var(--border); flex-shrink: 0;
      display: flex; flex-direction: column; gap: 8px; background: var(--bg-subtle);
    }
    .drawer-footer-row { display: flex; gap: 8px; }
    .drawer-footer-row .btn { flex: 1; justify-content: center; }

    .hidden { display: none !important; }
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
        <div>
          <div class="brand-kicker">
            <span>Attention Debt Radar</span>
            <span class="sim-pill hidden" id="sim-indicator">Live Simulator</span>
          </div>
          <div class="brand-repo">
            <a href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer">${safeRepo}</a>
            <span class="timestamp" id="scan-time" data-iso="${safeGeneratedAt}">${safeGeneratedAt}</span>
          </div>
        </div>
      </div>
      <div class="topbar-actions">
        <button class="btn btn-primary" id="open-drawer" type="button">Customize &amp; Rules</button>
        <button class="btn" id="theme-toggle" type="button">Light mode</button>
        <button class="btn" id="copy-md" type="button">Copy Markdown</button>
        <button class="btn" id="download-json" type="button">Export JSON</button>
      </div>
    </div>
  </header>

  <main class="container">
    <div class="notice hidden" id="truncated-banner"></div>

    <section class="bento" id="section-bento">
      <div class="card score-card">
        <div class="card-header">
          <h2 class="card-title">Repository Health</h2>
          <span class="muted-note" id="triage-progress"></span>
        </div>
        <div class="score-top">
          <div class="gauge">
            <svg viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="50" fill="none" stroke="var(--border)" stroke-width="10" />
              <circle id="gauge-ring" class="gauge-ring" cx="60" cy="60" r="50" fill="none" stroke="var(--accent)" stroke-width="10"
                stroke-linecap="round" stroke-dasharray="314.16" stroke-dashoffset="314.16" />
            </svg>
            <div class="gauge-center">
              <span class="gauge-num" id="score-value">${report.score}</span>
              <span class="gauge-max">/ 100</span>
            </div>
          </div>
          <div class="score-info">
            <span class="grade-pill" id="grade-pill"><span class="grade-dot"></span><span id="grade-label">${escapeHtml(report.grade)}</span></span>
            <p class="diagnosis" id="diagnosis-text"></p>
            <div class="meta-pills" id="score-meta-pills"></div>
          </div>
        </div>
        <div class="score-footer">
          <div>
            <div class="mini-stat-label">Uncapped Points</div>
            <div class="mini-stat-val" id="stat-uncapped">0 pts</div>
          </div>
          <div>
            <div class="mini-stat-label">Waiting Ratio</div>
            <div class="mini-stat-val" id="stat-ratio">0% of open</div>
          </div>
        </div>
      </div>

      <div class="card" id="widget-actions">
        <div class="card-header">
          <h2 class="card-title">Recommended Actions</h2>
          <span class="muted-note">Click to focus queue</span>
        </div>
        <div class="action-list" id="action-list"></div>
      </div>

      <div class="card" id="widget-aging">
        <div class="card-header">
          <h2 class="card-title">Signal Mix &amp; Inactivity Age</h2>
          <span class="muted-note">Click bar to filter</span>
        </div>
        <div class="stacked-bar" id="stacked-bar"></div>
        <div class="histogram" id="histogram"></div>
      </div>
    </section>

    <section class="insights-row" id="widget-insights">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Top Labels in Debt</h2>
          <span class="muted-note">Click to filter</span>
        </div>
        <div class="label-cloud" id="label-cloud"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Contributors Waiting Most</h2>
          <span class="muted-note">Click to filter by author</span>
        </div>
        <div class="contrib-list" id="contrib-list"></div>
      </div>
    </section>

    <section class="kpi-strip" id="widget-kpis">
      <div class="kpi">
        <div class="kpi-label">Items Waiting</div>
        <div class="kpi-value" id="kpi-findings">0</div>
        <div class="kpi-sub" id="kpi-findings-sub">0 PRs · 0 issues</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Median Inactivity</div>
        <div class="kpi-value" id="kpi-median">0d</div>
        <div class="kpi-sub" id="kpi-median-sub">0 days</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Oldest Waiting Item</div>
        <div class="kpi-value" id="kpi-oldest">—</div>
        <div class="kpi-sub" id="kpi-oldest-sub">No findings</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Scan Coverage</div>
        <div class="kpi-value" id="kpi-scanned">0</div>
        <div class="kpi-sub" id="kpi-scanned-sub">0 issues · 0 PRs</div>
      </div>
    </section>

    <section class="card workbench" id="workbench">
      <div class="wb-toolbar">
        <div class="wb-group">
          <div class="segmented" id="type-tabs">
            <button class="seg-btn active" type="button" data-type="all" id="tab-all">All</button>
            <button class="seg-btn" type="button" data-type="pr" id="tab-pr">PRs</button>
            <button class="seg-btn" type="button" data-type="issue" id="tab-issue">Issues</button>
          </div>
          <div class="segmented" id="severity-pills">
            <button class="seg-btn active" type="button" data-severity="all">All</button>
            <button class="seg-btn" type="button" data-severity="critical">Critical</button>
            <button class="seg-btn" type="button" data-severity="high">High</button>
            <button class="seg-btn" type="button" data-severity="medium">Medium</button>
          </div>
        </div>
        <div class="wb-group">
          <input class="search-input" id="search" type="search" placeholder="Search title, #num, @author, label..." />
          <select class="sort-select" id="sort-select" aria-label="Sort findings">
            <option value="points">Sort: Highest Priority</option>
            <option value="inactive">Sort: Most Inactive</option>
            <option value="oldest">Sort: Oldest Created</option>
            <option value="newest">Sort: Most Recent</option>
          </select>
          <div class="segmented" id="density-tabs">
            <button class="seg-btn active" type="button" data-density="comfortable">Cards</button>
            <button class="seg-btn" type="button" data-density="compact">Compact</button>
          </div>
        </div>
      </div>

      <div class="filter-bar">
        <div class="active-chips" id="active-chips"></div>
        <div class="wb-group">
          <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
            <input type="checkbox" id="hide-triaged" /> Hide triaged
          </label>
          <button class="clear-btn hidden" id="clear-filters" type="button">Reset filters</button>
        </div>
      </div>

      <div class="findings-list" id="findings-list"></div>
      <noscript>
        <div class="empty-state">
          <p>JavaScript is disabled. Top findings:</p>
          <ul style="text-align:left;max-width:720px;margin:12px auto;">${noscriptSummary}</ul>
        </div>
      </noscript>
    </section>

    <footer>
      <span>Attention Debt Radar · Schema v${report.schemaVersion}</span>
      <span>Changes in Customize &amp; Rules recalculate live and can be exported as radar.config.json</span>
    </footer>
  </main>

  <div class="drawer-backdrop" id="drawer-backdrop"></div>
  <aside class="drawer" id="drawer" aria-label="Customize dashboard and scoring rules">
    <div class="drawer-header">
      <div class="drawer-title-row">
        <div>
          <h3>Customize &amp; Live Rules</h3>
          <div class="drawer-sub">Tune thresholds, themes, and workspace layout</div>
        </div>
        <button class="icon-close" id="close-drawer" type="button" aria-label="Close panel">×</button>
      </div>
      <div class="drawer-tabs" role="tablist">
        <button class="drawer-tab active" type="button" data-drawer-tab="rules">Scoring Rules</button>
        <button class="drawer-tab" type="button" data-drawer-tab="appearance">Appearance</button>
      </div>
    </div>

    <div class="drawer-body">
      <div class="drawer-panel" id="panel-rules">
        <div class="drawer-group">
          <div class="drawer-section-title">Threshold Simulator (Live)</div>
          <div class="slider-row">
            <div class="slider-head"><span>Unanswered Issue</span><span class="slider-val" id="val-unansweredIssueDays"></span></div>
            <input type="range" id="cfg-unansweredIssueDays" min="1" max="60" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Stale Issue</span><span class="slider-val" id="val-staleIssueDays"></span></div>
            <input type="range" id="cfg-staleIssueDays" min="7" max="365" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>PR Waiting for Review</span><span class="slider-val" id="val-reviewWaitDays"></span></div>
            <input type="range" id="cfg-reviewWaitDays" min="1" max="30" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Approved PR Unmerged</span><span class="slider-val" id="val-approvedPullRequestDays"></span></div>
            <input type="range" id="cfg-approvedPullRequestDays" min="1" max="30" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Stale Pull Request</span><span class="slider-val" id="val-stalePullRequestDays"></span></div>
            <input type="range" id="cfg-stalePullRequestDays" min="3" max="120" />
          </div>
        </div>

        <div class="drawer-group">
          <div class="drawer-section-title">Exclusions</div>
          <label class="toggle-row">
            <span>Ignore draft pull requests</span>
            <span class="switch"><input type="checkbox" id="cfg-ignoreDraftPullRequests" /><span class="switch-track"></span></span>
          </label>
          <label class="field-label" for="cfg-ignoreLabels">Ignore labels (comma-separated)</label>
          <input class="text-input" id="cfg-ignoreLabels" type="text" placeholder="no-radar, wontfix, enhancement" />
          <label class="field-label" for="cfg-ignoreAuthors">Ignore authors (comma-separated)</label>
          <input class="text-input" id="cfg-ignoreAuthors" type="text" placeholder="dependabot[bot], renovate[bot]" />
        </div>
      </div>

      <div class="drawer-panel hidden" id="panel-appearance">
        <div class="drawer-group">
          <div class="drawer-section-title">Color Theme</div>
          <div class="theme-grid" id="theme-grid">
            <button class="theme-card" type="button" data-set-theme="antigravity">
              <span class="theme-swatch" style="background:#070a12"><span class="theme-swatch-accent" style="background:#38bdf8"></span></span>
              <span><div class="theme-name">Antigravity</div><div class="theme-tag">Obsidian Glow</div></span>
            </button>
            <button class="theme-card" type="button" data-set-theme="vscode">
              <span class="theme-swatch" style="background:#1e1e1e"><span class="theme-swatch-accent" style="background:#007acc"></span></span>
              <span><div class="theme-name">VS Code Dark+</div><div class="theme-tag">Classic Editor</div></span>
            </button>
            <button class="theme-card" type="button" data-set-theme="midnight">
              <span class="theme-swatch" style="background:#09090b"><span class="theme-swatch-accent" style="background:#3b82f6"></span></span>
              <span><div class="theme-name">Midnight Zinc</div><div class="theme-tag">Minimal Dark</div></span>
            </button>
            <button class="theme-card" type="button" data-set-theme="tokyo">
              <span class="theme-swatch" style="background:#1a1b26"><span class="theme-swatch-accent" style="background:#7aa2f7"></span></span>
              <span><div class="theme-name">Tokyo Night</div><div class="theme-tag">Deep Indigo</div></span>
            </button>
            <button class="theme-card" type="button" data-set-theme="catppuccin">
              <span class="theme-swatch" style="background:#1e1e2e"><span class="theme-swatch-accent" style="background:#cba6f7"></span></span>
              <span><div class="theme-name">Catppuccin</div><div class="theme-tag">Mocha Pastel</div></span>
            </button>
            <button class="theme-card" type="button" data-set-theme="light">
              <span class="theme-swatch" style="background:#f8fafc"><span class="theme-swatch-accent" style="background:#2563eb"></span></span>
              <span><div class="theme-name">Daylight</div><div class="theme-tag">Clean Light</div></span>
            </button>
          </div>
        </div>

        <div class="drawer-group">
          <div class="drawer-section-title">Background Style</div>
          <div class="bg-grid" id="bg-grid">
            <button class="bg-btn" type="button" data-set-bg="ambient">Ambient Glow</button>
            <button class="bg-btn" type="button" data-set-bg="dots">Dot Matrix</button>
            <button class="bg-btn" type="button" data-set-bg="grid">Engineering Grid</button>
            <button class="bg-btn" type="button" data-set-bg="solid">Solid Flat</button>
          </div>
        </div>

        <div class="drawer-group">
          <div class="drawer-section-title">Visible Panels</div>
          <label class="toggle-row"><span>Recommended Actions</span><span class="switch"><input type="checkbox" data-widget="widget-actions" checked /><span class="switch-track"></span></span></label>
          <label class="toggle-row"><span>Signal Mix &amp; Aging</span><span class="switch"><input type="checkbox" data-widget="widget-aging" checked /><span class="switch-track"></span></span></label>
          <label class="toggle-row"><span>Labels &amp; Contributors</span><span class="switch"><input type="checkbox" data-widget="widget-insights" checked /><span class="switch-track"></span></span></label>
          <label class="toggle-row"><span>KPI Metrics Strip</span><span class="switch"><input type="checkbox" data-widget="widget-kpis" checked /><span class="switch-track"></span></span></label>
        </div>
      </div>
    </div>

    <div class="drawer-footer">
      <div class="drawer-footer-row">
        <button class="btn btn-primary" id="copy-config" type="button">Copy radar.config.json</button>
        <button class="btn" id="download-config" type="button">Download</button>
      </div>
      <button class="btn" id="reset-config" type="button">Reset to Scan Defaults</button>
    </div>
  </aside>

  <script>
    const INITIAL = ${safeDataJson};
    const DAY_MS = 86400000;
    const POINTS = {
      unanswered_issue: { medium: 10, high: 15, critical: 20 },
      stale_issue: { medium: 6, high: 10, critical: 14 },
      waiting_for_review: { medium: 12, high: 18, critical: 24 },
      approved_unmerged_pr: { medium: 10, high: 15, critical: 20 },
      stale_pull_request: { medium: 10, high: 15, critical: 20 },
    };
    const KIND_META = {
      waiting_for_review: { label: "Waiting for review", short: "Needs review", color: "#f97316", action: "Review waiting pull requests", type: "pr" },
      approved_unmerged_pr: { label: "Approved PR unmerged", short: "Ready to merge", color: "#eab308", action: "Merge approved pull requests", type: "pr" },
      unanswered_issue: { label: "Unanswered issue", short: "Unanswered", color: "#ef4444", action: "Reply to unanswered issues", type: "issue" },
      stale_pull_request: { label: "Inactive pull request", short: "Stale PR", color: "#a855f7", action: "Revive or close stale PRs", type: "pr" },
      stale_issue: { label: "Inactive issue", short: "Stale issue", color: "#3b82f6", action: "Triage inactive issues", type: "issue" },
    };
    const GRADE_META = {
      healthy: { accent: "#22c55e", soft: "rgba(34, 197, 94, 0.14)", label: "Healthy", diagnosis: "Maintainer attention is keeping up with open work." },
      watch: { accent: "#eab308", soft: "rgba(234, 179, 8, 0.14)", label: "Watch", diagnosis: "A few items are starting to wait — quick triage will keep debt low." },
      overloaded: { accent: "#f97316", soft: "rgba(249, 115, 22, 0.14)", label: "Overloaded", diagnosis: "Backlog is building up and contributors are waiting longer than expected." },
      critical: { accent: "#ef4444", soft: "rgba(239, 68, 68, 0.14)", label: "Critical", diagnosis: "Significant attention debt — prioritize the top actions to regain flow." },
    };
    const AGE_BUCKETS = [
      { id: "fresh", label: "< 14d", test: (d) => d < 14 },
      { id: "month", label: "14–30d", test: (d) => d >= 14 && d < 30 },
      { id: "half", label: "1–6m", test: (d) => d >= 30 && d < 180 },
      { id: "year", label: "6–12m", test: (d) => d >= 180 && d < 365 },
      { id: "ancient", label: "1y+", test: (d) => d >= 365 },
    ];

    const STORAGE_KEY = "adradar:" + INITIAL.report.repository;
    const savedPrefs = loadPrefs();
    let liveConfig = clone(INITIAL.config);
    let currentReport = INITIAL.report;
    const triaged = new Set(savedPrefs.triaged || []);
    const ui = {
      type: "all",
      kind: "all",
      severity: "all",
      label: "",
      author: "",
      ageBucket: "",
      query: "",
      sort: "points",
      density: savedPrefs.density || "comfortable",
      hideTriaged: false,
    };

    function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
    function loadPrefs() {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
    }
    function savePrefs() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          theme: document.documentElement.dataset.theme,
          bgStyle: document.documentElement.dataset.bgStyle,
          density: ui.density,
          triaged: Array.from(triaged),
          widgets: getWidgetPrefs(),
        }));
      } catch {}
    }
    function getWidgetPrefs() {
      const out = {};
      document.querySelectorAll("[data-widget]").forEach((cb) => { out[cb.dataset.widget] = cb.checked; });
      return out;
    }

    function esc(text) {
      return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }
    function safeUrl(url) { return /^https:\\/\\/[^\\s"'<>]+$/.test(String(url || "")) ? url : ""; }
    function formatDuration(days) {
      if (days < 30) return days + "d";
      if (days < 365) {
        const m = Math.floor(days / 30), r = days % 30;
        return r >= 5 ? m + "mo " + r + "d" : m + "mo";
      }
      const y = Math.floor(days / 365), m = Math.floor((days % 365) / 30);
      return m > 0 ? y + "y " + m + "mo" : y + "y";
    }
    function elapsedDays(iso, nowMs) {
      return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / DAY_MS));
    }
    function severityFor(days, threshold) {
      if (days >= threshold * 4) return "critical";
      if (days >= threshold * 2) return "high";
      return "medium";
    }
    function gradeFor(score) {
      if (score >= 80) return "critical";
      if (score >= 50) return "overloaded";
      if (score >= 20) return "watch";
      return "healthy";
    }
    function median(nums) {
      if (!nums.length) return 0;
      const s = [...nums].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
    }

    function computeLiveReport(cfg) {
      const ignoredLabels = new Set((cfg.ignoreLabels || []).map((l) => l.toLowerCase()));
      const ignoredAuthors = new Set((cfg.ignoreAuthors || []).map((a) => a.toLowerCase()));
      const isIgnored = (item) =>
        (item.labels || []).some((l) => ignoredLabels.has(l.toLowerCase())) ||
        ignoredAuthors.has((item.author || "").toLowerCase());

      let findings = [];
      const nowMs = new Date(INITIAL.report.generatedAt).getTime();

      if (INITIAL.snapshot) {
        for (const issue of INITIAL.snapshot.issues) {
          if (isIgnored(issue)) continue;
          const age = elapsedDays(issue.createdAt, nowMs);
          const inactive = elapsedDays(issue.updatedAt, nowMs);
          const unanswered = issue.maintainerReplied !== undefined ? !issue.maintainerReplied : issue.comments === 0;
          if (unanswered && age >= cfg.unansweredIssueDays) {
            const sev = severityFor(age, cfg.unansweredIssueDays);
            findings.push({ kind: "unanswered_issue", severity: sev, points: POINTS.unanswered_issue[sev], number: issue.number, title: issue.title, url: issue.url, author: issue.author, labels: issue.labels, ageDays: age, inactiveDays: inactive, reason: "Open for " + age + " days without a response." });
          } else if (inactive >= cfg.staleIssueDays) {
            const sev = severityFor(inactive, cfg.staleIssueDays);
            findings.push({ kind: "stale_issue", severity: sev, points: POINTS.stale_issue[sev], number: issue.number, title: issue.title, url: issue.url, author: issue.author, labels: issue.labels, ageDays: age, inactiveDays: inactive, reason: "No activity for " + inactive + " days." });
          }
        }
        for (const pr of INITIAL.snapshot.pullRequests) {
          if ((cfg.ignoreDraftPullRequests && pr.draft) || isIgnored(pr)) continue;
          const age = elapsedDays(pr.createdAt, nowMs);
          const inactive = elapsedDays(pr.updatedAt, nowMs);
          const targets = (pr.requestedReviewers || []).length + (pr.requestedTeams || []).length;
          if (pr.reviewDecision === "APPROVED" && inactive >= cfg.approvedPullRequestDays) {
            const sev = severityFor(inactive, cfg.approvedPullRequestDays);
            findings.push({ kind: "approved_unmerged_pr", severity: sev, points: POINTS.approved_unmerged_pr[sev], number: pr.number, title: pr.title, url: pr.url, author: pr.author, labels: pr.labels, ageDays: age, inactiveDays: inactive, reason: "Approved PR waiting to merge for " + inactive + " days." });
          } else {
            const waitingOnAuthor = pr.reviewDecision === "CHANGES_REQUESTED" && targets === 0;
            const waitingDays = targets > 0 ? inactive : age;
            const waiting = !waitingOnAuthor && ((targets > 0 && inactive >= cfg.reviewWaitDays) || (!pr.reviewed && age >= cfg.reviewWaitDays));
            if (waiting) {
              const sev = severityFor(waitingDays, cfg.reviewWaitDays);
              findings.push({ kind: "waiting_for_review", severity: sev, points: POINTS.waiting_for_review[sev], number: pr.number, title: pr.title, url: pr.url, author: pr.author, labels: pr.labels, ageDays: age, inactiveDays: inactive, reason: "Waiting for review for " + waitingDays + " days." });
            } else if (inactive >= cfg.stalePullRequestDays) {
              const sev = severityFor(inactive, cfg.stalePullRequestDays);
              findings.push({ kind: "stale_pull_request", severity: sev, points: POINTS.stale_pull_request[sev], number: pr.number, title: pr.title, url: pr.url, author: pr.author, labels: pr.labels, ageDays: age, inactiveDays: inactive, reason: "No PR activity for " + inactive + " days." });
            }
          }
        }
      } else {
        findings = INITIAL.report.findings.filter((f) => !isIgnored(f)).map((f) => {
          const threshold =
            f.kind === "unanswered_issue" ? cfg.unansweredIssueDays
            : f.kind === "stale_issue" ? cfg.staleIssueDays
            : f.kind === "waiting_for_review" ? cfg.reviewWaitDays
            : f.kind === "approved_unmerged_pr" ? cfg.approvedPullRequestDays
            : cfg.stalePullRequestDays;
          const basis = f.kind === "unanswered_issue" ? f.ageDays : f.inactiveDays;
          if (basis < threshold) return null;
          const sev = severityFor(basis, threshold);
          return { ...f, severity: sev, points: POINTS[f.kind][sev] };
        }).filter(Boolean);
      }

      findings.sort((a, b) => b.points - a.points || b.inactiveDays - a.inactiveDays);
      const totalPoints = findings.reduce((s, f) => s + f.points, 0);
      const score = Math.min(100, totalPoints);
      const byKind = { unanswered_issue: 0, stale_issue: 0, waiting_for_review: 0, approved_unmerged_pr: 0, stale_pull_request: 0 };
      for (const f of findings) byKind[f.kind] += 1;

      return {
        ...INITIAL.report,
        score,
        grade: gradeFor(score),
        summary: {
          ...INITIAL.report.summary,
          findings: findings.length,
          totalPoints,
          medianInactiveDays: median(findings.map((f) => f.inactiveDays)),
          byKind,
        },
        findings,
      };
    }

    function isConfigModified() {
      return JSON.stringify(liveConfig) !== JSON.stringify(INITIAL.config);
    }

    function renderAll() {
      currentReport = isConfigModified() ? computeLiveReport(liveConfig) : INITIAL.report;
      const r = currentReport;
      const grade = GRADE_META[r.grade];
      document.documentElement.style.setProperty("--accent", grade.accent);
      document.documentElement.style.setProperty("--accent-soft", grade.soft);
      document.getElementById("sim-indicator").classList.toggle("hidden", !isConfigModified());

      // Truncated notice
      const banner = document.getElementById("truncated-banner");
      if (r.summary.truncated) {
        banner.innerHTML = "<strong>Partial scan:</strong> GitHub returned more open items than the scan limit (" + r.summary.issuesScanned + " issues, " + r.summary.pullRequestsScanned + " PRs). Raise <code>maxItemsPerType</code> to scan more.";
        banner.classList.remove("hidden");
      } else {
        banner.classList.add("hidden");
      }

      // Score Gauge & Triage Projection
      const circ = 2 * Math.PI * 50;
      const ring = document.getElementById("gauge-ring");
      ring.style.strokeDasharray = circ.toFixed(2);
      ring.style.strokeDashoffset = (circ * (1 - r.score / 100)).toFixed(2);
      document.getElementById("score-value").textContent = String(r.score);
      document.getElementById("grade-label").textContent = grade.label;
      document.getElementById("diagnosis-text").textContent = grade.diagnosis;

      const totalScanned = r.summary.issuesScanned + r.summary.pullRequestsScanned;
      const ratio = totalScanned > 0 ? Math.round((r.summary.findings / totalScanned) * 100) : 0;
      document.getElementById("stat-uncapped").textContent = r.summary.totalPoints.toLocaleString() + " pts";
      document.getElementById("stat-ratio").textContent = ratio + "% of open";

      // Trend + Simulator Delta + Triage Projection pills
      const metaPills = [];
      if (isConfigModified()) {
        const diff = r.score - INITIAL.report.score;
        const ptsDiff = r.summary.totalPoints - INITIAL.report.summary.totalPoints;
        metaPills.push('<span class="trend-badge ' + (ptsDiff <= 0 ? "trend-good" : "trend-bad") + '">Sim: ' + (diff > 0 ? "+" : "") + diff + ' score (' + (ptsDiff > 0 ? "+" : "") + ptsDiff + ' pts)</span>');
      } else if (r.trend) {
        metaPills.push('<span class="trend-badge ' + (r.trend.scoreDelta <= 0 ? "trend-good" : "trend-bad") + '">' + (r.trend.scoreDelta > 0 ? "+" : "") + r.trend.scoreDelta + ' vs prev · ' + r.trend.newFindings + ' new · ' + r.trend.resolvedFindings + ' resolved</span>');
      }

      const triagedInReport = r.findings.filter((f) => triaged.has(f.number));
      const triageProg = document.getElementById("triage-progress");
      if (triagedInReport.length > 0) {
        const remainingPts = r.findings.filter((f) => !triaged.has(f.number)).reduce((s, f) => s + f.points, 0);
        const projected = Math.min(100, remainingPts);
        triageProg.textContent = triagedInReport.length + "/" + r.findings.length + " triaged";
        metaPills.push('<span class="trend-badge trend-good">After triage: ' + projected + '/100 (' + remainingPts + ' pts)</span>');
      } else {
        triageProg.textContent = "";
      }
      document.getElementById("score-meta-pills").innerHTML = metaPills.join("");

      // Recommended Actions
      const actionOrder = ["waiting_for_review", "approved_unmerged_pr", "unanswered_issue", "stale_pull_request", "stale_issue"];
      const actions = actionOrder.map((kind) => {
        const list = r.findings.filter((f) => f.kind === kind);
        return { kind, count: list.length, points: list.reduce((s, f) => s + f.points, 0), meta: KIND_META[kind] };
      }).filter((a) => a.count > 0).sort((a, b) => b.points - a.points);

      document.getElementById("action-list").innerHTML = actions.length === 0
        ? '<div class="action-empty">No pending actions — everything is healthy!</div>'
        : actions.map((a) =>
            '<button class="action-row ' + (ui.kind === a.kind ? "active" : "") + '" type="button" data-action-kind="' + a.kind + '">' +
              '<span class="action-dot" style="background:' + a.meta.color + '"></span>' +
              '<span class="action-body"><span class="action-title">' + esc(a.meta.action) + '</span><span class="action-sub">' + a.count + (a.count === 1 ? " item" : " items") + ' · ' + esc(a.meta.short) + '</span></span>' +
              '<span class="action-impact">-' + a.points + ' pts</span>' +
              '<span class="action-arrow">›</span>' +
            '</button>'
          ).join("");

      // Stacked Signal Bar
      const totalPts = Math.max(1, r.summary.totalPoints);
      document.getElementById("stacked-bar").innerHTML = actions.map((a) => {
        const pct = Math.max(3, Math.round((a.points / totalPts) * 100));
        return '<div class="stacked-seg" data-action-kind="' + a.kind + '" style="width:' + pct + '%;background:' + a.meta.color + '" title="' + esc(a.meta.label) + ': ' + a.count + ' items (' + a.points + ' pts)"></div>';
      }).join("");

      // Clickable Aging Histogram
      const bucketCounts = AGE_BUCKETS.map((b) => ({ ...b, count: r.findings.filter((f) => b.test(f.inactiveDays)).length }));
      const maxB = Math.max(1, ...bucketCounts.map((b) => b.count));
      document.getElementById("histogram").innerHTML = bucketCounts.map((b) => {
        const pct = b.count === 0 ? 4 : Math.max(12, Math.round((b.count / maxB) * 100));
        return '<button class="hist-btn ' + (ui.ageBucket === b.id ? "active" : "") + '" type="button" data-age-bucket="' + b.id + '" title="Filter: ' + b.label + ' (' + b.count + ')">' +
          '<span class="hist-count">' + b.count + '</span>' +
          '<div class="hist-track"><div class="hist-bar ' + (b.count === 0 ? "hist-zero" : "") + '" style="height:' + pct + '%"></div></div>' +
          '<span class="hist-label">' + b.label + '</span>' +
        '</button>';
      }).join("");

      // Top Labels
      const labelMap = new Map();
      for (const f of r.findings) for (const l of f.labels) labelMap.set(l, (labelMap.get(l) || 0) + 1);
      const topLabels = Array.from(labelMap.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12);
      document.getElementById("label-cloud").innerHTML = topLabels.length === 0
        ? '<span class="muted-note">No labels on current findings.</span>'
        : topLabels.map(([l, c]) =>
            '<button class="label-filter ' + (ui.label === l.toLowerCase() ? "active" : "") + '" type="button" data-filter-label="' + esc(l.toLowerCase()) + '">' + esc(l) + ' <span class="label-count">' + c + '</span></button>'
          ).join("");

      // Contributors Waiting Most
      const authorMap = new Map();
      for (const f of r.findings) {
        const cur = authorMap.get(f.author) || { count: 0, points: 0 };
        cur.count += 1; cur.points += f.points;
        authorMap.set(f.author, cur);
      }
      const topAuthors = Array.from(authorMap.entries()).sort((a, b) => b[1].count - a[1].count || b[1].points - a[1].points).slice(0, 5);
      const maxA = Math.max(1, ...topAuthors.map((a) => a[1].count));
      document.getElementById("contrib-list").innerHTML = topAuthors.length === 0
        ? '<span class="muted-note">No waiting contributors.</span>'
        : topAuthors.map(([author, stats]) =>
            '<button class="contrib-row ' + (ui.author === author.toLowerCase() ? "active" : "") + '" type="button" data-filter-author="' + esc(author.toLowerCase()) + '">' +
              '<span class="contrib-name">@' + esc(author) + '</span>' +
              '<span class="contrib-track"><span class="contrib-fill" style="width:' + Math.round((stats.count / maxA) * 100) + '%"></span></span>' +
              '<span class="contrib-val">' + stats.count + (stats.count === 1 ? " item" : " items") + ' · ' + stats.points + ' pts</span>' +
            '</button>'
          ).join("");

      // KPIs
      const prCount = r.findings.filter((f) => KIND_META[f.kind].type === "pr").length;
      const issueCount = r.findings.length - prCount;
      const oldest = r.findings.reduce((best, f) => (!best || f.inactiveDays > best.inactiveDays ? f : best), null);
      document.getElementById("kpi-findings").textContent = String(r.summary.findings);
      document.getElementById("kpi-findings-sub").textContent = prCount + " PRs · " + issueCount + " issues";
      document.getElementById("kpi-median").textContent = formatDuration(r.summary.medianInactiveDays);
      document.getElementById("kpi-median-sub").textContent = r.summary.medianInactiveDays.toLocaleString() + " days";
      document.getElementById("kpi-oldest").textContent = oldest ? formatDuration(oldest.inactiveDays) : "—";
      document.getElementById("kpi-oldest-sub").textContent = oldest ? "#" + oldest.number + " · " + oldest.inactiveDays.toLocaleString() + "d quiet" : "No findings";
      document.getElementById("kpi-scanned").textContent = String(totalScanned);
      document.getElementById("kpi-scanned-sub").textContent = r.summary.issuesScanned + " issues · " + r.summary.pullRequestsScanned + " PRs" + (r.summary.truncated ? " (partial)" : "");

      document.getElementById("tab-all").textContent = "All (" + r.findings.length + ")";
      document.getElementById("tab-pr").textContent = "PRs (" + prCount + ")";
      document.getElementById("tab-issue").textContent = "Issues (" + issueCount + ")";

      renderQueue();
    }

    function renderQueue() {
      const q = ui.query.trim().toLowerCase();
      const bucket = AGE_BUCKETS.find((b) => b.id === ui.ageBucket);
      let list = currentReport.findings.filter((f) => {
        const meta = KIND_META[f.kind];
        if (ui.type !== "all" && meta.type !== ui.type) return false;
        if (ui.kind !== "all" && f.kind !== ui.kind) return false;
        if (ui.severity !== "all" && f.severity !== ui.severity) return false;
        if (ui.label && !f.labels.some((l) => l.toLowerCase() === ui.label)) return false;
        if (ui.author && f.author.toLowerCase() !== ui.author) return false;
        if (bucket && !bucket.test(f.inactiveDays)) return false;
        if (ui.hideTriaged && triaged.has(f.number)) return false;
        if (q) {
          const hay = ("#" + f.number + " " + f.title + " @" + f.author + " " + f.labels.join(" ") + " " + meta.label).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      list = [...list].sort((a, b) => {
        if (ui.sort === "inactive") return b.inactiveDays - a.inactiveDays;
        if (ui.sort === "oldest") return b.ageDays - a.ageDays;
        if (ui.sort === "newest") return a.ageDays - b.ageDays;
        return b.points - a.points || b.inactiveDays - a.inactiveDays;
      });

      // Active chips bar
      const chips = ['<span>Showing <strong>' + list.length + '</strong> of ' + currentReport.findings.length + '</span>'];
      if (ui.kind !== "all") chips.push('<button class="filter-chip" data-clear="kind">' + esc(KIND_META[ui.kind].short) + ' ×</button>');
      if (ui.label) chips.push('<button class="filter-chip" data-clear="label">label:' + esc(ui.label) + ' ×</button>');
      if (ui.author) chips.push('<button class="filter-chip" data-clear="author">@' + esc(ui.author) + ' ×</button>');
      if (bucket) chips.push('<button class="filter-chip" data-clear="ageBucket">age:' + bucket.label + ' ×</button>');
      document.getElementById("active-chips").innerHTML = chips.join("");

      const hasFilters = ui.type !== "all" || ui.kind !== "all" || ui.severity !== "all" || Boolean(ui.label || ui.author || ui.ageBucket || q || ui.hideTriaged);
      document.getElementById("clear-filters").classList.toggle("hidden", !hasFilters);

      const listEl = document.getElementById("findings-list");
      listEl.classList.toggle("compact", ui.density === "compact");

      if (list.length === 0) {
        listEl.innerHTML = '<div class="empty-state">' + (currentReport.findings.length === 0 ? "No attention debt findings. Your maintainers are on top of everything!" : "No findings match the current filters.") + '</div>';
        return;
      }

      listEl.innerHTML = list.map((f) => {
        const meta = KIND_META[f.kind];
        const url = safeUrl(f.url);
        const isChecked = triaged.has(f.number);
        const title = url
          ? '<a class="item-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(f.title) + '</a>'
          : '<span class="item-link">' + esc(f.title) + '</span>';
        const labels = f.labels.slice(0, 5).map((l) =>
          '<button class="chip" type="button" data-filter-label="' + esc(l.toLowerCase()) + '">' + esc(l) + '</button>'
        ).join("");
        const ext = url
          ? '<a class="ext-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="Open on GitHub">↗</a>'
          : "";

        return '<article class="finding-item ' + (isChecked ? "triaged" : "") + '" data-severity="' + f.severity + '">' +
          '<button class="triage-check ' + (isChecked ? "checked" : "") + '" type="button" data-triage="' + f.number + '" title="Mark as triaged">' + (isChecked ? "✓" : "") + '</button>' +
          '<div class="finding-main">' +
            '<div class="finding-title-row"><span class="item-num">#' + f.number + '</span>' + title + '<span class="type-tag">' + (meta.type === "pr" ? "PR" : "Issue") + '</span></div>' +
            '<div class="finding-meta"><button class="author-btn" type="button" data-filter-author="' + esc(f.author.toLowerCase()) + '">@' + esc(f.author) + '</button><span>· opened ' + formatDuration(f.ageDays) + ' ago</span>' + labels + '</div>' +
          '</div>' +
          '<div class="finding-metrics">' +
            '<span class="signal-pill"><span class="signal-dot" style="background:' + meta.color + '"></span>' + esc(meta.short) + '</span>' +
            '<span class="sev-badge sev-' + f.severity + '">' + f.severity + '</span>' +
            '<div class="age-col"><div class="age-primary">' + formatDuration(f.inactiveDays) + '</div><div class="age-sub">' + f.inactiveDays.toLocaleString() + 'd quiet</div></div>' +
            '<span class="pts-pill">+' + f.points + ' pts</span>' +
            ext +
          '</div>' +
        '</article>';
      }).join("");
    }

    // Wire Drawer Controls
    const sliderKeys = ["unansweredIssueDays", "staleIssueDays", "reviewWaitDays", "approvedPullRequestDays", "stalePullRequestDays"];
    function syncDrawerInputs() {
      for (const key of sliderKeys) {
        const el = document.getElementById("cfg-" + key);
        el.value = String(liveConfig[key]);
        document.getElementById("val-" + key).textContent = liveConfig[key] + " days";
      }
      document.getElementById("cfg-ignoreDraftPullRequests").checked = Boolean(liveConfig.ignoreDraftPullRequests);
      document.getElementById("cfg-ignoreLabels").value = (liveConfig.ignoreLabels || []).join(", ");
      document.getElementById("cfg-ignoreAuthors").value = (liveConfig.ignoreAuthors || []).join(", ");
    }

    for (const key of sliderKeys) {
      document.getElementById("cfg-" + key).addEventListener("input", (e) => {
        liveConfig[key] = Number(e.target.value);
        document.getElementById("val-" + key).textContent = liveConfig[key] + " days";
        renderAll();
      });
    }
    document.getElementById("cfg-ignoreDraftPullRequests").addEventListener("change", (e) => {
      liveConfig.ignoreDraftPullRequests = e.target.checked;
      renderAll();
    });
    document.getElementById("cfg-ignoreLabels").addEventListener("input", (e) => {
      liveConfig.ignoreLabels = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
      renderAll();
    });
    document.getElementById("cfg-ignoreAuthors").addEventListener("input", (e) => {
      liveConfig.ignoreAuthors = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
      renderAll();
    });

    // Widget visibility toggles
    function applyWidgetVisibility(prefs) {
      document.querySelectorAll("[data-widget]").forEach((cb) => {
        const id = cb.dataset.widget;
        if (prefs && id in prefs) cb.checked = Boolean(prefs[id]);
        document.getElementById(id).classList.toggle("hidden", !cb.checked);
      });
    }
    document.querySelectorAll("[data-widget]").forEach((cb) => {
      cb.addEventListener("change", () => {
        document.getElementById(cb.dataset.widget).classList.toggle("hidden", !cb.checked);
        savePrefs();
      });
    });

    // Event delegation for dynamic elements
    document.addEventListener("click", (e) => {
      const actionBtn = e.target.closest("[data-action-kind]");
      if (actionBtn) {
        const kind = actionBtn.dataset.actionKind;
        ui.kind = ui.kind === kind ? "all" : kind;
        renderAll();
        if (ui.kind !== "all") document.getElementById("workbench").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const ageBtn = e.target.closest("[data-age-bucket]");
      if (ageBtn) {
        const id = ageBtn.dataset.ageBucket;
        ui.ageBucket = ui.ageBucket === id ? "" : id;
        renderAll();
        return;
      }
      const labelBtn = e.target.closest("[data-filter-label]");
      if (labelBtn) {
        const l = labelBtn.dataset.filterLabel;
        ui.label = ui.label === l ? "" : l;
        renderAll();
        return;
      }
      const authorBtn = e.target.closest("[data-filter-author]");
      if (authorBtn) {
        const a = authorBtn.dataset.filterAuthor;
        ui.author = ui.author === a ? "" : a;
        renderAll();
        return;
      }
      const triageBtn = e.target.closest("[data-triage]");
      if (triageBtn) {
        const num = Number(triageBtn.dataset.triage);
        if (triaged.has(num)) triaged.delete(num); else triaged.add(num);
        savePrefs();
        renderAll();
        return;
      }
      const clearChip = e.target.closest("[data-clear]");
      if (clearChip) {
        const k = clearChip.dataset.clear;
        ui[k] = k === "kind" ? "all" : "";
        renderAll();
      }
    });

    // Static toolbar listeners
    document.getElementById("search").addEventListener("input", (e) => { ui.query = e.target.value; renderQueue(); });
    document.getElementById("sort-select").addEventListener("change", (e) => { ui.sort = e.target.value; renderQueue(); });
    document.getElementById("hide-triaged").addEventListener("change", (e) => { ui.hideTriaged = e.target.checked; renderQueue(); });

    document.querySelectorAll("#type-tabs .seg-btn").forEach((b) => b.addEventListener("click", () => {
      ui.type = b.dataset.type;
      document.querySelectorAll("#type-tabs .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      renderQueue();
    }));
    document.querySelectorAll("#severity-pills .seg-btn").forEach((b) => b.addEventListener("click", () => {
      ui.severity = b.dataset.severity;
      document.querySelectorAll("#severity-pills .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      renderQueue();
    }));
    document.querySelectorAll("#density-tabs .seg-btn").forEach((b) => b.addEventListener("click", () => {
      ui.density = b.dataset.density;
      document.querySelectorAll("#density-tabs .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      savePrefs();
      renderQueue();
    }));

    document.getElementById("clear-filters").addEventListener("click", () => {
      ui.type = "all"; ui.kind = "all"; ui.severity = "all"; ui.label = ""; ui.author = ""; ui.ageBucket = ""; ui.query = ""; ui.hideTriaged = false;
      document.getElementById("search").value = "";
      document.getElementById("hide-triaged").checked = false;
      document.querySelectorAll("#type-tabs .seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.type === "all"));
      document.querySelectorAll("#severity-pills .seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.severity === "all"));
      renderAll();
    });

    // Drawer open/close + body scroll lock + Escape key + tabs
    const drawer = document.getElementById("drawer");
    const backdrop = document.getElementById("drawer-backdrop");
    function setDrawer(open, tab) {
      drawer.classList.toggle("open", open);
      backdrop.classList.toggle("open", open);
      document.body.classList.toggle("drawer-open", open);
      if (tab) setDrawerTab(tab);
    }
    function setDrawerTab(tab) {
      document.querySelectorAll("[data-drawer-tab]").forEach((btn) =>
        btn.classList.toggle("active", btn.dataset.drawerTab === tab),
      );
      document.getElementById("panel-rules").classList.toggle("hidden", tab !== "rules");
      document.getElementById("panel-appearance").classList.toggle("hidden", tab !== "appearance");
    }
    document.querySelectorAll("[data-drawer-tab]").forEach((btn) =>
      btn.addEventListener("click", () => setDrawerTab(btn.dataset.drawerTab)),
    );
    document.getElementById("open-drawer").addEventListener("click", () => setDrawer(true));
    document.getElementById("close-drawer").addEventListener("click", () => setDrawer(false));
    backdrop.addEventListener("click", () => setDrawer(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("open")) setDrawer(false);
    });

    // Config export & reset
    function exportConfigText() {
      return JSON.stringify({ $schema: "./radar.config.schema.json", ...liveConfig }, null, 2) + "\\n";
    }
    document.getElementById("copy-config").addEventListener("click", async (e) => {
      try {
        await navigator.clipboard.writeText(exportConfigText());
        e.currentTarget.textContent = "Copied!";
        setTimeout(() => (e.currentTarget.textContent = "Copy radar.config.json"), 1800);
      } catch {}
    });
    document.getElementById("download-config").addEventListener("click", () => {
      downloadBlob(exportConfigText(), "radar.config.json", "application/json");
    });
    document.getElementById("reset-config").addEventListener("click", () => {
      liveConfig = clone(INITIAL.config);
      syncDrawerInputs();
      renderAll();
    });

    // Themes & Background Styles
    const VALID_THEMES = ["antigravity", "vscode", "midnight", "tokyo", "catppuccin", "light"];
    const VALID_BGS = ["ambient", "dots", "grid", "solid"];
    const THEME_LABELS = { antigravity: "Antigravity", vscode: "VS Code", midnight: "Midnight", tokyo: "Tokyo Night", catppuccin: "Catppuccin", light: "Daylight" };
    const themeBtn = document.getElementById("theme-toggle");

    function setTheme(theme) {
      const safe = VALID_THEMES.includes(theme) ? theme : "antigravity";
      document.documentElement.dataset.theme = safe;
      themeBtn.textContent = "Theme: " + THEME_LABELS[safe];
      document.querySelectorAll("[data-set-theme]").forEach((b) =>
        b.classList.toggle("active", b.dataset.setTheme === safe),
      );
    }
    function setBgStyle(style) {
      const safe = VALID_BGS.includes(style) ? style : "ambient";
      document.documentElement.dataset.bgStyle = safe;
      document.querySelectorAll("[data-set-bg]").forEach((b) =>
        b.classList.toggle("active", b.dataset.setBg === safe),
      );
    }

    setTheme(savedPrefs.theme || "antigravity");
    setBgStyle(savedPrefs.bgStyle || "ambient");

    themeBtn.addEventListener("click", () => setDrawer(true, "appearance"));
    document.querySelectorAll("[data-set-theme]").forEach((btn) =>
      btn.addEventListener("click", () => { setTheme(btn.dataset.setTheme); savePrefs(); }),
    );
    document.querySelectorAll("[data-set-bg]").forEach((btn) =>
      btn.addEventListener("click", () => { setBgStyle(btn.dataset.setBg); savePrefs(); }),
    );

    document.getElementById("copy-md").addEventListener("click", async (e) => {
      try {
        await navigator.clipboard.writeText(INITIAL.markdown);
        e.currentTarget.textContent = "Copied!";
        setTimeout(() => (e.currentTarget.textContent = "Copy Markdown"), 1800);
      } catch {}
    });
    document.getElementById("download-json").addEventListener("click", () => {
      downloadBlob(JSON.stringify(currentReport, null, 2), "attention-debt-" + currentReport.repository.replace("/", "-") + ".json", "application/json");
    });
    function downloadBlob(text, filename, type) {
      const blob = new Blob([text], { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    }

    // Format scan timestamp
    const timeEl = document.getElementById("scan-time");
    const parsedTime = new Date(INITIAL.report.generatedAt);
    if (!Number.isNaN(parsedTime.getTime())) {
      timeEl.textContent = "Scanned " + new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsedTime);
    }

    // Initialize
    document.querySelectorAll("#density-tabs .seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.density === ui.density));
    applyWidgetVisibility(savedPrefs.widgets);
    syncDrawerInputs();
    renderAll();
  </script>
</body>
</html>
`;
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

function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

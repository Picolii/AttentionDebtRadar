import { spawn } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { AnalyzeAttentionDebt } from "../application/analyze-attention-debt.js";
import { compareReports } from "../application/compare-reports.js";
import type { Clock, GitHubGateway } from "../application/ports.js";
import { renderShieldsBadge } from "../application/render-badge.js";
import { renderHtmlDashboard } from "../application/render-html-dashboard.js";
import { renderMarkdownSummary } from "../application/render-markdown-summary.js";
import {
  createConfigFile,
  DEFAULT_CONFIG_PATH,
  loadConfig,
} from "../config/config-file.js";
import { detectGitHubRepository } from "../config/git-remote.js";
import { normalizeConfig, parseRepository } from "../config/normalize-config.js";
import type { RadarConfig } from "../domain/config.js";
import type { AttentionDebtReport, RadarGrade } from "../domain/report.js";
import { GraphQLGitHubClient } from "../infrastructure/graphql-github-client.js";
import { JsonReportWriter } from "../infrastructure/json-report-writer.js";
import { RestGitHubClient } from "../infrastructure/rest-github-client.js";
import { SystemClock } from "../infrastructure/system-clock.js";

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_THRESHOLD_REACHED = 2;

const GRADE_ORDER: RadarGrade[] = ["healthy", "watch", "overloaded", "critical"];
const FAIL_ON_GRADES = GRADE_ORDER.slice(1);
const API_MODES = ["rest", "graphql"] as const;
type ApiMode = (typeof API_MODES)[number];

const HELP = `Attention Debt Radar

Usage:
  adradar init --repo <owner/name> [--config <path>]
  adradar scan [--repo <owner/name>] [--config <path>] [--output <path>]
               [--summary <path>] [--html <path>] [--badge <path>]
               [--previous <path>] [--api rest|graphql] [--fail-on <grade>]
  adradar help
  adradar --version

Scan options:
  -r, --repo <owner/name> Scan a repository directly without a config file
      --remote <name>     Auto-detect repo from a git remote (e.g. origin, upstream)
  -c, --config <path>     Config file (default: ${DEFAULT_CONFIG_PATH})
  -o, --output <path>     Where to write the JSON report
  -s, --summary <path>    Also write a Markdown summary (appends to $GITHUB_STEP_SUMMARY)
      --html <path>       Write a standalone interactive HTML dashboard
      --open              Open the generated HTML dashboard in the default browser
      --badge <path>      Write a Shields.io endpoint badge JSON file
      --previous <path>   Compare against a previous JSON report to compute trend deltas
      --api <mode>        GitHub API client: rest (default) or graphql (requires token)
      --fail-on <grade>   Exit with code ${EXIT_THRESHOLD_REACHED} when the grade is at least
                          ${FAIL_ON_GRADES.join(", ")}

Environment:
  GITHUB_TOKEN  Optional for public REST scans; required for private repos and --api graphql.
                GH_TOKEN is read when GITHUB_TOKEN is not set.
`;

export interface CliEnvironment {
  env?: Record<string, string | undefined>;
  fetchClient?: typeof fetch;
  clock?: Clock;
  detectRepository?: (remote: string) => Promise<string | undefined>;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}

/** Runs the command line and returns the process exit code. */
export async function runCli(
  argv: string[],
  environment: CliEnvironment = {},
): Promise<number> {
  const stdout = environment.stdout ?? ((line: string) => console.log(line));
  const stderr = environment.stderr ?? ((line: string) => console.error(line));

  try {
    const [command = "help", ...args] = argv;
    if (["help", "--help", "-h"].includes(command)) {
      stdout(HELP);
      return EXIT_OK;
    }
    if (["version", "--version", "-v"].includes(command)) {
      stdout(await readVersion());
      return EXIT_OK;
    }
    if (command === "init") return await initialize(args, stdout);
    if (command === "scan") return await scan(args, environment, stdout);
    throw new Error(`Unknown command: ${command}\n\n${HELP}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr(`Attention Debt Radar error: ${message}`);
    return EXIT_ERROR;
  }
}

async function initialize(
  args: string[],
  stdout: (line: string) => void,
): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      repo: { type: "string", short: "r" },
      config: { type: "string", short: "c", default: DEFAULT_CONFIG_PATH },
    },
    strict: true,
  });
  if (!values.repo) throw new Error("The --repo option is required for init.");
  await createConfigFile(values.config, values.repo);
  stdout(`Created ${values.config}`);
  return EXIT_OK;
}

async function scan(
  args: string[],
  environment: CliEnvironment,
  stdout: (line: string) => void,
): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      repo: { type: "string", short: "r" },
      remote: { type: "string" },
      config: { type: "string", short: "c" },
      output: { type: "string", short: "o" },
      summary: { type: "string", short: "s" },
      html: { type: "string" },
      open: { type: "boolean", default: false },
      badge: { type: "string" },
      previous: { type: "string" },
      api: { type: "string", default: "rest" },
      "fail-on": { type: "string" },
    },
    strict: true,
  });

  // Validate before the scan so a typo does not cost a round of API requests.
  const failOn = parseFailOn(values["fail-on"]);
  const apiMode = parseApiMode(values.api);
  const detectRepo =
    environment.detectRepository ??
    ((remote: string) => detectGitHubRepository(process.cwd(), remote));
  const config = await resolveConfig(
    values.config,
    values.repo,
    values.remote,
    detectRepo,
  );
  if (values.output) config.output = values.output;
  const repository = parseRepository(config.repository);

  const env = environment.env ?? process.env;
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  const github = createGitHubClient(apiMode, token, environment.fetchClient);

  const previousReport = await loadPreviousReport(
    values.previous ?? config.output,
    repository.fullName,
    values.previous !== undefined,
  );

  const writer = new JsonReportWriter();
  const analyzer = new AnalyzeAttentionDebt(environment.clock ?? new SystemClock());
  const snapshot = await github.getRepositorySnapshot(
    repository.owner,
    repository.name,
    config.maxItemsPerType,
  );
  const report = analyzer.execute(snapshot, config, repository);
  if (previousReport) {
    report.trend = compareReports(previousReport, report);
  }
  await writer.write(config.output, report);

  const trendText = report.trend
    ? ` (${formatSigned(report.trend.scoreDelta)} vs. previous)`
    : "";
  stdout(
    `${report.repository}: score ${report.score}/100 (${report.grade})${trendText}, ${report.summary.findings} finding(s).`,
  );
  if (report.summary.truncated) {
    stdout("The scan limit was reached, so the report is partial. Raise maxItemsPerType to scan more.");
  }
  stdout(`Report written to ${config.output}`);

  if (values.summary) {
    await mkdir(dirname(values.summary), { recursive: true });
    const markdown = renderMarkdownSummary(report);
    if (env.GITHUB_STEP_SUMMARY && values.summary === env.GITHUB_STEP_SUMMARY) {
      await appendFile(values.summary, `${markdown}\n`, "utf8");
    } else {
      await writeFile(values.summary, markdown, "utf8");
    }
    stdout(`Summary written to ${values.summary}`);
  }

  if (values.badge) {
    await mkdir(dirname(values.badge), { recursive: true });
    await writeFile(
      values.badge,
      `${JSON.stringify(renderShieldsBadge(report), null, 2)}\n`,
      "utf8",
    );
    stdout(`Badge written to ${values.badge}`);
  }

  const htmlPath = values.html ?? (values.open ? "attention-debt-dashboard.html" : undefined);
  if (htmlPath) {
    await mkdir(dirname(htmlPath), { recursive: true });
    await writeFile(htmlPath, renderHtmlDashboard(report, { config, snapshot }), "utf8");
    stdout(`Dashboard written to ${htmlPath}`);
    if (values.open) {
      openInBrowser(resolve(htmlPath));
    }
  }

  if (failOn && GRADE_ORDER.indexOf(report.grade) >= GRADE_ORDER.indexOf(failOn)) {
    stdout(`Grade "${report.grade}" reached the --fail-on threshold "${failOn}".`);
    return EXIT_THRESHOLD_REACHED;
  }
  return EXIT_OK;
}

async function resolveConfig(
  configPath: string | undefined,
  repoOverride: string | undefined,
  remoteName: string | undefined,
  detectRepository: (remote: string) => Promise<string | undefined>,
): Promise<RadarConfig> {
  if (repoOverride && !configPath) {
    return normalizeConfig({ repository: repoOverride });
  }
  if (remoteName && !configPath && !repoOverride) {
    const detected = await detectRepository(remoteName);
    if (!detected) {
      throw new Error(
        `Could not detect a GitHub repository from git remote "${remoteName}". Pass --repo <owner/name> instead.`,
      );
    }
    return normalizeConfig({ repository: detected });
  }
  try {
    const loaded = await loadConfig(configPath ?? DEFAULT_CONFIG_PATH);
    if (repoOverride) {
      loaded.repository = parseRepository(repoOverride).fullName;
    }
    return loaded;
  } catch (error) {
    if (!configPath && !repoOverride) {
      const detected = await detectRepository("origin");
      if (detected) return normalizeConfig({ repository: detected });
    }
    throw error;
  }
}

function createGitHubClient(
  mode: ApiMode,
  token: string | undefined,
  fetchClient?: typeof fetch,
): GitHubGateway {
  if (mode === "graphql") {
    if (!token) {
      throw new Error("The --api graphql option requires GITHUB_TOKEN or GH_TOKEN.");
    }
    return new GraphQLGitHubClient({
      token,
      ...(fetchClient ? { fetchClient } : {}),
    });
  }
  return new RestGitHubClient({
    ...(token ? { token } : {}),
    ...(fetchClient ? { fetchClient } : {}),
  });
}

async function loadPreviousReport(
  path: string,
  repository: string,
  explicit: boolean,
): Promise<AttentionDebtReport | undefined> {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<AttentionDebtReport>;
    if (
      parsed.schemaVersion === 1 &&
      typeof parsed.score === "number" &&
      typeof parsed.generatedAt === "string" &&
      parsed.repository?.toLowerCase() === repository.toLowerCase() &&
      Array.isArray(parsed.findings) &&
      typeof parsed.summary?.totalPoints === "number" &&
      typeof parsed.summary?.findings === "number"
    ) {
      return parsed as AttentionDebtReport;
    }
    if (explicit) {
      throw new Error(`Previous report at ${path} does not match repository ${repository}.`);
    }
    return undefined;
  } catch (error) {
    if (explicit) throw error;
    return undefined;
  }
}

function parseFailOn(value: string | undefined): RadarGrade | undefined {
  if (value === undefined) return undefined;
  const grade = FAIL_ON_GRADES.find((candidate) => candidate === value);
  if (!grade) {
    throw new Error(`The --fail-on option must be one of: ${FAIL_ON_GRADES.join(", ")}.`);
  }
  return grade;
}

function parseApiMode(value: string | undefined): ApiMode {
  const mode = API_MODES.find((candidate) => candidate === value);
  if (!mode) {
    throw new Error(`The --api option must be one of: ${API_MODES.join(", ")}.`);
  }
  return mode;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function openInBrowser(filePath: string): void {
  const command =
    process.platform === "win32"
      ? { bin: "cmd", args: ["/c", "start", "", filePath] }
      : process.platform === "darwin"
        ? { bin: "open", args: [filePath] }
        : { bin: "xdg-open", args: [filePath] };
  const child = spawn(command.bin, command.args, { detached: true, stdio: "ignore" });
  child.unref();
}

async function readVersion(): Promise<string> {
  const manifest = await readFile(new URL("../../package.json", import.meta.url), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}

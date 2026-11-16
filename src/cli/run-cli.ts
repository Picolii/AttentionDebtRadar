import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { AnalyzeAttentionDebt } from "../application/analyze-attention-debt.js";
import type { Clock } from "../application/ports.js";
import { renderMarkdownSummary } from "../application/render-markdown-summary.js";
import { ScanRepository } from "../application/scan-repository.js";
import {
  createConfigFile,
  DEFAULT_CONFIG_PATH,
  loadConfig,
} from "../config/config-file.js";
import { parseRepository } from "../config/normalize-config.js";
import type { RadarGrade } from "../domain/report.js";
import { JsonReportWriter } from "../infrastructure/json-report-writer.js";
import { RestGitHubClient } from "../infrastructure/rest-github-client.js";
import { SystemClock } from "../infrastructure/system-clock.js";

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_THRESHOLD_REACHED = 2;

const GRADE_ORDER: RadarGrade[] = ["healthy", "watch", "overloaded", "critical"];
const FAIL_ON_GRADES = GRADE_ORDER.slice(1);

const HELP = `Attention Debt Radar

Usage:
  adradar init --repo <owner/name> [--config <path>]
  adradar scan [--config <path>] [--output <path>] [--summary <path>]
               [--fail-on <grade>]
  adradar help
  adradar --version

Scan options:
  -c, --config <path>   Config file (default: ${DEFAULT_CONFIG_PATH})
  -o, --output <path>   Where to write the JSON report
  -s, --summary <path>  Also write a Markdown summary, for example to
                        "$GITHUB_STEP_SUMMARY"
      --fail-on <grade> Exit with code ${EXIT_THRESHOLD_REACHED} when the grade is at least
                        ${FAIL_ON_GRADES.join(", ")}

Environment:
  GITHUB_TOKEN  Optional for private repositories and higher rate limits.
                GH_TOKEN is read when GITHUB_TOKEN is not set.
`;

export interface CliEnvironment {
  env?: Record<string, string | undefined>;
  fetchClient?: typeof fetch;
  clock?: Clock;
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
      config: { type: "string", short: "c", default: DEFAULT_CONFIG_PATH },
      output: { type: "string", short: "o" },
      summary: { type: "string", short: "s" },
      "fail-on": { type: "string" },
    },
    strict: true,
  });
  // Validate before the scan so a typo does not cost a round of API requests.
  const failOn = parseFailOn(values["fail-on"]);
  const config = await loadConfig(values.config);
  if (values.output) config.output = values.output;
  const repository = parseRepository(config.repository);

  const env = environment.env ?? process.env;
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  const scanner = new ScanRepository(
    new RestGitHubClient({
      ...(token ? { token } : {}),
      ...(environment.fetchClient ? { fetchClient: environment.fetchClient } : {}),
    }),
    new AnalyzeAttentionDebt(environment.clock ?? new SystemClock()),
    new JsonReportWriter(),
  );
  const report = await scanner.execute(config, repository);

  stdout(
    `${report.repository}: score ${report.score}/100 (${report.grade}), ${report.summary.findings} finding(s).`,
  );
  if (report.summary.truncated) {
    stdout("The scan limit was reached, so the report is partial. Raise maxItemsPerType to scan more.");
  }
  stdout(`Report written to ${config.output}`);

  if (values.summary) {
    await mkdir(dirname(values.summary), { recursive: true });
    await writeFile(values.summary, renderMarkdownSummary(report), "utf8");
    stdout(`Summary written to ${values.summary}`);
  }

  if (failOn && GRADE_ORDER.indexOf(report.grade) >= GRADE_ORDER.indexOf(failOn)) {
    stdout(`Grade "${report.grade}" reached the --fail-on threshold "${failOn}".`);
    return EXIT_THRESHOLD_REACHED;
  }
  return EXIT_OK;
}

function parseFailOn(value: string | undefined): RadarGrade | undefined {
  if (value === undefined) return undefined;
  const grade = FAIL_ON_GRADES.find((candidate) => candidate === value);
  if (!grade) {
    throw new Error(`The --fail-on option must be one of: ${FAIL_ON_GRADES.join(", ")}.`);
  }
  return grade;
}

async function readVersion(): Promise<string> {
  const manifest = await readFile(new URL("../../package.json", import.meta.url), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}

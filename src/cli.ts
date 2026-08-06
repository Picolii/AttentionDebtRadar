#!/usr/bin/env node

import { parseArgs } from "node:util";
import { AnalyzeAttentionDebt } from "./application/analyze-attention-debt.js";
import { ScanRepository } from "./application/scan-repository.js";
import {
  createConfigFile,
  DEFAULT_CONFIG_PATH,
  loadConfig,
} from "./config/config-file.js";
import { parseRepository } from "./config/normalize-config.js";
import { JsonReportWriter } from "./infrastructure/json-report-writer.js";
import { RestGitHubClient } from "./infrastructure/rest-github-client.js";
import { SystemClock } from "./infrastructure/system-clock.js";

const HELP = `Attention Debt Radar

Usage:
  adradar init --repo <owner/name> [--config <path>]
  adradar scan [--config <path>] [--output <path>]
  adradar help

Environment:
  GITHUB_TOKEN  Optional for private repositories and higher rate limits
`;

async function main(): Promise<void> {
  const [command = "help", ...args] = process.argv.slice(2);
  if (["help", "--help", "-h"].includes(command)) {
    console.log(HELP);
    return;
  }
  if (command === "init") {
    await initialize(args);
    return;
  }
  if (command === "scan") {
    await scan(args);
    return;
  }
  throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}

async function initialize(args: string[]): Promise<void> {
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
  console.log(`Created ${values.config}`);
}

async function scan(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      config: { type: "string", short: "c", default: DEFAULT_CONFIG_PATH },
      output: { type: "string", short: "o" },
    },
    strict: true,
  });
  const config = await loadConfig(values.config);
  if (values.output) config.output = values.output;
  const repository = parseRepository(config.repository);
  const token = process.env.GITHUB_TOKEN;
  const scanner = new ScanRepository(
    new RestGitHubClient(token ? { token } : {}),
    new AnalyzeAttentionDebt(new SystemClock()),
    new JsonReportWriter(),
  );
  const report = await scanner.execute(config, repository);
  console.log(
    `${report.repository}: score ${report.score}/100 (${report.grade}), ${report.summary.findings} finding(s).`,
  );
  console.log(`Report written to ${config.output}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Attention Debt Radar error: ${message}`);
  process.exitCode = 1;
});

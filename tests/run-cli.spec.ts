import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli, type CliEnvironment } from "../src/cli/run-cli.js";
import type { AttentionDebtReport } from "../src/domain/report.js";

const NOW = new Date("2026-08-05T12:00:00.000Z");

describe("runCli", () => {
  let directory: string;
  let configPath: string;
  let outputPath: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "adradar-"));
    configPath = join(directory, "radar.config.json");
    outputPath = join(directory, "out", "report.json");
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("prints the help when no command is given", async () => {
    const cli = harness();

    expect(await runCli([], cli.environment)).toBe(0);
    expect(cli.out.join("\n")).toContain("adradar scan");
  });

  it("prints the package version", async () => {
    const cli = harness();

    expect(await runCli(["--version"], cli.environment)).toBe(0);
    expect(cli.out).toEqual([expect.stringMatching(/^\d+\.\d+\.\d+/)]);
  });

  it("reports unknown commands and options as errors", async () => {
    const cli = harness();

    expect(await runCli(["launch"], cli.environment)).toBe(1);
    expect(await runCli(["scan", "--nope"], cli.environment)).toBe(1);
    expect(cli.err[0]).toContain("Unknown command: launch");
    expect(cli.err[1]).toContain("--nope");
  });

  it("creates a config file once and refuses to overwrite it", async () => {
    const cli = harness();
    const args = ["init", "--repo", "acme/api", "--config", configPath];

    expect(await runCli(args, cli.environment)).toBe(0);
    expect(JSON.parse(await readFile(configPath, "utf8"))).toMatchObject({
      repository: "acme/api",
      staleIssueDays: 30,
    });
    expect(await runCli(args, cli.environment)).toBe(1);
    expect(cli.err[0]).toContain("Config file already exists");
  });

  it("scans, writes the report and the summary, and exits with 0", async () => {
    await writeConfig();
    const summaryPath = join(directory, "summary.md");
    const cli = harness();

    const code = await runCli(
      ["scan", "-c", configPath, "-o", outputPath, "--summary", summaryPath],
      cli.environment,
    );

    expect(code).toBe(0);
    const report = JSON.parse(await readFile(outputPath, "utf8")) as AttentionDebtReport;
    expect(report).toMatchObject({ repository: "acme/api", score: 20, grade: "watch" });
    expect(await readFile(summaryPath, "utf8")).toContain("**Score:** 20/100 (watch)");
    expect(cli.out[0]).toBe("acme/api: score 20/100 (watch), 1 finding(s).");
  });

  it("exits with 2 when the grade reaches the --fail-on threshold", async () => {
    await writeConfig();
    const cli = harness();
    const args = ["scan", "-c", configPath, "-o", outputPath];

    expect(await runCli([...args, "--fail-on", "watch"], cli.environment)).toBe(2);
    expect(await runCli([...args, "--fail-on", "overloaded"], cli.environment)).toBe(0);
  });

  it("rejects an invalid --fail-on grade before calling the API", async () => {
    await writeConfig();
    const cli = harness();

    const code = await runCli(
      ["scan", "-c", configPath, "--fail-on", "terrible"],
      cli.environment,
    );

    expect(code).toBe(1);
    expect(cli.err[0]).toContain("must be one of: watch, overloaded, critical");
    expect(cli.environment.fetchClient).not.toHaveBeenCalled();
  });

  it.each([
    [{ GITHUB_TOKEN: "primary", GH_TOKEN: "fallback" }, "Bearer primary"],
    [{ GH_TOKEN: "fallback" }, "Bearer fallback"],
    [{ GITHUB_TOKEN: "" }, undefined],
  ])("authenticates from the environment %j", async (env, authorization) => {
    await writeConfig();
    const cli = harness(env);

    await runCli(["scan", "-c", configPath, "-o", outputPath], cli.environment);

    expect(cli.authorizations).toEqual([authorization, authorization]);
  });

  it("explains a missing config file", async () => {
    const cli = harness();

    expect(await runCli(["scan", "-c", configPath], cli.environment)).toBe(1);
    expect(cli.err[0]).toContain("Config file not found");
  });

  it("scans directly with --repo without a config file and writes badge and html outputs", async () => {
    const badgePath = join(directory, "badge.json");
    const htmlPath = join(directory, "dashboard.html");
    const cli = harness();

    const code = await runCli(
      ["scan", "--repo", "acme/api", "-o", outputPath, "--badge", badgePath, "--html", htmlPath],
      cli.environment,
    );

    expect(code).toBe(0);
    expect(JSON.parse(await readFile(badgePath, "utf8"))).toEqual({
      schemaVersion: 1,
      label: "attention debt",
      message: "20/100 (watch)",
      color: "yellow",
    });
    expect(await readFile(htmlPath, "utf8")).toContain("Attention Debt Radar — acme/api");
  });

  it("appends instead of overwriting when --summary targets GITHUB_STEP_SUMMARY", async () => {
    await writeConfig();
    const summaryPath = join(directory, "step-summary.md");
    await writeFile(summaryPath, "# Existing Step\n\n", "utf8");
    const cli = harness({ GITHUB_STEP_SUMMARY: summaryPath });

    const code = await runCli(
      ["scan", "-c", configPath, "-o", outputPath, "--summary", summaryPath],
      cli.environment,
    );

    expect(code).toBe(0);
    const content = await readFile(summaryPath, "utf8");
    expect(content).toContain("# Existing Step");
    expect(content).toContain("## Attention Debt Radar: acme/api");
  });

  it("requires a token when --api graphql is selected", async () => {
    const cli = harness();

    const code = await runCli(
      ["scan", "--repo", "acme/api", "--api", "graphql"],
      cli.environment,
    );

    expect(code).toBe(1);
    expect(cli.err[0]).toContain("requires GITHUB_TOKEN or GH_TOKEN");
  });

  it("auto-detects the repository from a git remote with --remote", async () => {
    const cli = harness();
    cli.environment.detectRepository = async (remote) =>
      remote === "upstream" ? "fancyapps/ui" : undefined;

    const code = await runCli(
      ["scan", "--remote", "upstream", "-o", outputPath],
      cli.environment,
    );

    expect(code).toBe(0);
    const report = JSON.parse(await readFile(outputPath, "utf8")) as AttentionDebtReport;
    expect(report.repository).toBe("fancyapps/ui");
  });

  async function writeConfig(): Promise<void> {
    await writeFile(configPath, JSON.stringify({ repository: "acme/api" }), "utf8");
  }
});

function harness(env: Record<string, string | undefined> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const authorizations: Array<string | undefined> = [];
  const fetchClient = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    authorizations.push((init?.headers as Record<string, string>).Authorization);
    if (String(input).includes("/pulls?")) return Response.json([]);
    return Response.json([
      {
        number: 1,
        title: "Old unanswered issue",
        html_url: "https://github.com/acme/api/issues/1",
        user: { login: "alice" },
        labels: [],
        comments: 0,
        created_at: "2026-06-01T12:00:00Z",
        updated_at: "2026-06-01T12:00:00Z",
      },
    ]);
  }) as unknown as typeof fetch;
  const environment: CliEnvironment = {
    env,
    fetchClient,
    clock: { now: () => NOW },
    stdout: (line) => out.push(line),
    stderr: (line) => err.push(line),
  };
  return { environment, out, err, authorizations };
}

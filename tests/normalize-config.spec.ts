import { describe, expect, it } from "vitest";
import { normalizeConfig, parseRepository } from "../src/config/normalize-config.js";

describe("radar config", () => {
  it("applies maintainer-friendly defaults", () => {
    expect(normalizeConfig({ repository: "octocat/Hello-World" })).toEqual({
      repository: "octocat/Hello-World",
      output: "attention-debt-report.json",
      unansweredIssueDays: 7,
      staleIssueDays: 30,
      reviewWaitDays: 3,
      approvedPullRequestDays: 3,
      stalePullRequestDays: 14,
      maxItemsPerType: 500,
      ignoreDraftPullRequests: true,
      ignoreLabels: ["no-radar", "wontfix"],
      ignoreAuthors: [],
    });
  });

  it.each([
    "octocat",
    "octocat/",
    "octocat/Hello-World/extra",
    "octo cat/Hello-World",
    "octocat/Hello World",
    "-octocat/Hello-World",
    "octocat/..",
    "octocat/Hello-World?tab=issues",
  ])("rejects the malformed repository name %j", (value) => {
    expect(() => parseRepository(value)).toThrow("owner/name");
  });

  it.each([
    "octocat/Hello-World",
    "  octocat/Hello-World  ",
    "https://github.com/octocat/Hello-World",
    "https://github.com/octocat/Hello-World/",
    "https://github.com/octocat/Hello-World.git",
  ])("reads the repository from %j", (value) => {
    expect(parseRepository(value)).toEqual({
      owner: "octocat",
      name: "Hello-World",
      fullName: "octocat/Hello-World",
    });
  });

  it("keeps dots that belong to the repository name", () => {
    expect(parseRepository("octocat/octocat.github.io").name).toBe("octocat.github.io");
  });

  it("rejects unknown fields so typos do not silently fall back to defaults", () => {
    const input = { repository: "octocat/Hello-World", staleIssueDay: 10 };

    expect(() => normalizeConfig(input)).toThrow(
      'Unknown config field(s): "staleIssueDay".',
    );
  });

  it("accepts a $schema field", () => {
    const input = { repository: "octocat/Hello-World", $schema: "./radar.schema.json" };

    expect(normalizeConfig(input)).not.toHaveProperty("$schema");
  });

  it.each([0, -1, 1.5, "7", null])("rejects %j as a day threshold", (value) => {
    const input = { repository: "octocat/Hello-World", staleIssueDays: value };

    expect(() => normalizeConfig(input as never)).toThrow(
      'Config field "staleIssueDays" must be a positive integer.',
    );
  });
});

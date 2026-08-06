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
      stalePullRequestDays: 14,
      maxItemsPerType: 500,
      ignoreDraftPullRequests: true,
      ignoreLabels: ["no-radar", "wontfix"],
    });
  });

  it("rejects malformed repository names", () => {
    expect(() => parseRepository("octocat")).toThrow("owner/name");
  });
});

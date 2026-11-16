import { describe, expect, it, vi } from "vitest";
import { RestGitHubClient } from "../src/infrastructure/rest-github-client.js";

describe("RestGitHubClient", () => {
  it("loads issues and pull requests without counting PRs as issues", async () => {
    const fetchClient = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/issues?")) {
        return Response.json([
          {
            number: 1,
            title: "Issue",
            html_url: "https://github.com/acme/api/issues/1",
            user: { login: "alice" },
            labels: [{ name: "bug" }],
            comments: 0,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
          {
            number: 2,
            title: "PR returned by issues endpoint",
            html_url: "https://github.com/acme/api/pull/2",
            user: { login: "bob" },
            labels: [],
            comments: 0,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
            pull_request: {},
          },
        ]);
      }

      return Response.json([
        {
          number: 2,
          title: "Pull request",
          html_url: "https://github.com/acme/api/pull/2",
          user: { login: "bob" },
          labels: ["dependencies"],
          draft: false,
          requested_reviewers: [{ login: "maintainer" }],
          requested_teams: [],
          review_comments: 0,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
      ]);
    }) as unknown as typeof fetch;
    const client = new RestGitHubClient({ fetchClient, token: "test-token" });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(snapshot.issues).toHaveLength(1);
    expect(snapshot.pullRequests[0]).toMatchObject({
      number: 2,
      requestedReviewers: ["maintainer"],
      labels: ["dependencies"],
    });
    expect(fetchClient).toHaveBeenCalledTimes(2);
  });

  it("returns the GitHub error message", async () => {
    const fetchClient = vi.fn(async () =>
      Response.json({ message: "Not Found" }, { status: 404 }),
    ) as unknown as typeof fetch;
    const client = new RestGitHubClient({ fetchClient });

    await expect(client.getRepositorySnapshot("acme", "missing", 500)).rejects.toThrow(
      "GitHub API request failed (404): Not Found",
    );
  });

  it("follows cursor pagination from the Link header", async () => {
    const fetchClient = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/pulls?")) return Response.json([]);
      if (url.includes("after=next-cursor")) {
        return Response.json([issueResponse(2)]);
      }

      return Response.json([issueResponse(1)], {
        headers: {
          Link: '<https://api.github.com/repos/acme/api/issues?state=open&after=next-cursor&per_page=100>; rel="next"',
        },
      });
    }) as unknown as typeof fetch;
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(snapshot.issues.map((issue) => issue.number)).toEqual([1, 2]);
    expect(fetchClient).toHaveBeenCalledTimes(3);
  });

  it("does not let pull requests use up the issue limit", async () => {
    const fetchClient = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/pulls?")) return Response.json([]);
      if (url.includes("page=2")) {
        return Response.json([issueResponse(3), issueResponse(4), issueResponse(5)]);
      }

      return Response.json(
        [
          { ...issueResponse(1), pull_request: {} },
          { ...issueResponse(2), pull_request: {} },
        ],
        {
          headers: {
            Link: '<https://api.github.com/repos/acme/api/issues?state=open&page=2>; rel="next"',
          },
        },
      );
    }) as unknown as typeof fetch;
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 2);

    expect(snapshot.issues.map((issue) => issue.number)).toEqual([3, 4]);
    expect(snapshot.truncatedIssues).toBe(true);
  });
});

function issueResponse(number: number) {
  return {
    number,
    title: `Issue ${number}`,
    html_url: `https://github.com/acme/api/issues/${number}`,
    user: { login: "alice" },
    labels: [],
    comments: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

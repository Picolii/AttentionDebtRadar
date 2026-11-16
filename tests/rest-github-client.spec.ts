import { describe, expect, it, vi } from "vitest";
import { RestGitHubClient } from "../src/infrastructure/rest-github-client.js";

type Route = (url: string) => Response | undefined;

function fakeFetch(...routes: Route[]) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    for (const route of routes) {
      const response = route(url);
      if (response) return response;
    }
    throw new Error(`Unexpected request: ${url}`);
  }) as unknown as typeof fetch;
}

function on(fragment: string, respond: (url: string) => Response): Route {
  return (url) => (url.includes(fragment) ? respond(url) : undefined);
}

const noPullRequests = on("/pulls?", () => Response.json([]));

describe("RestGitHubClient", () => {
  it("loads issues and pull requests without counting PRs as issues", async () => {
    const fetchClient = fakeFetch(
      on("/search/issues?", () => Response.json({ total_count: 0, items: [] })),
      on("/issues?", () =>
        Response.json([
          { ...issueResponse(1), labels: [{ name: "bug" }] },
          { ...issueResponse(2), pull_request: {} },
        ]),
      ),
      on("/pulls?", () =>
        Response.json([
          {
            ...pullRequestResponse(2),
            labels: ["dependencies"],
            requested_reviewers: [{ login: "maintainer" }],
          },
        ]),
      ),
    );
    const client = new RestGitHubClient({ fetchClient, token: "test-token" });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(snapshot.issues).toHaveLength(1);
    expect(snapshot.issues[0]).toMatchObject({ number: 1, labels: ["bug"] });
    expect(snapshot.pullRequests[0]).toMatchObject({
      number: 2,
      requestedReviewers: ["maintainer"],
      labels: ["dependencies"],
    });
    expect(fetchClient).toHaveBeenCalledTimes(3);
  });

  it("marks only the pull requests found by the review search as unreviewed", async () => {
    const searchUrls: string[] = [];
    const fetchClient = fakeFetch(
      on("/search/issues?", (url) => {
        searchUrls.push(url);
        return Response.json({ total_count: 1, items: [{ number: 7 }] });
      }),
      on("/issues?", () => Response.json([])),
      on("/pulls?", () =>
        Response.json([pullRequestResponse(7), pullRequestResponse(8)]),
      ),
    );
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(
      snapshot.pullRequests.map(({ number, reviewed }) => ({ number, reviewed })),
    ).toEqual([
      { number: 7, reviewed: false },
      { number: 8, reviewed: true },
    ]);
    expect(decodeURIComponent(searchUrls[0] ?? "")).toContain(
      "q=repo:acme/api is:pr is:open review:none",
    );
  });

  it("skips the review search when there are no open pull requests", async () => {
    const fetchClient = fakeFetch(
      on("/issues?", () => Response.json([])),
      noPullRequests,
    );
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(snapshot.pullRequests).toEqual([]);
    expect(fetchClient).toHaveBeenCalledTimes(2);
  });

  it("returns the GitHub error message", async () => {
    const fetchClient = fakeFetch(() =>
      Response.json({ message: "Not Found" }, { status: 404 }),
    );
    const client = new RestGitHubClient({ fetchClient });

    await expect(client.getRepositorySnapshot("acme", "missing", 500)).rejects.toThrow(
      "GitHub API request failed (404): Not Found",
    );
  });

  it("explains a primary rate limit and suggests a token", async () => {
    const fetchClient = fakeFetch(() =>
      Response.json(
        { message: "API rate limit exceeded for 203.0.113.7." },
        {
          status: 403,
          headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1785931200" },
        },
      ),
    );
    const client = new RestGitHubClient({ fetchClient });

    await expect(client.getRepositorySnapshot("acme", "api", 500)).rejects.toThrow(
      "GitHub API rate limit exceeded (403). The limit resets at 2026-08-05T12:00:00.000Z. Set GITHUB_TOKEN to raise the limit.",
    );
  });

  it("reports the retry delay of a secondary rate limit", async () => {
    const fetchClient = fakeFetch(() =>
      Response.json({ message: "Slow down" }, { status: 429, headers: { "retry-after": "30" } }),
    );
    const client = new RestGitHubClient({ fetchClient, token: "test-token" });

    await expect(client.getRepositorySnapshot("acme", "api", 500)).rejects.toThrow(
      /^GitHub API rate limit exceeded \(429\)\. Retry in 30 seconds\.$/,
    );
  });

  it("keeps a plain permission error distinct from a rate limit", async () => {
    const fetchClient = fakeFetch(() =>
      Response.json(
        { message: "Resource not accessible by integration" },
        { status: 403, headers: { "x-ratelimit-remaining": "4999" } },
      ),
    );
    const client = new RestGitHubClient({ fetchClient, token: "test-token" });

    await expect(client.getRepositorySnapshot("acme", "api", 500)).rejects.toThrow(
      "GitHub API request failed (403): Resource not accessible by integration",
    );
  });

  it("follows cursor pagination from the Link header", async () => {
    const fetchClient = fakeFetch(
      noPullRequests,
      on("after=next-cursor", () => Response.json([issueResponse(2)])),
      on("/issues?", () =>
        Response.json([issueResponse(1)], {
          headers: {
            Link: '<https://api.github.com/repos/acme/api/issues?state=open&after=next-cursor&per_page=100>; rel="next"',
          },
        }),
      ),
    );
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 500);

    expect(snapshot.issues.map((issue) => issue.number)).toEqual([1, 2]);
    expect(fetchClient).toHaveBeenCalledTimes(3);
  });

  it("does not let pull requests use up the issue limit", async () => {
    const fetchClient = fakeFetch(
      noPullRequests,
      on("page=2", () =>
        Response.json([issueResponse(3), issueResponse(4), issueResponse(5)]),
      ),
      on("/issues?", () =>
        Response.json(
          [
            { ...issueResponse(1), pull_request: {} },
            { ...issueResponse(2), pull_request: {} },
          ],
          {
            headers: {
              Link: '<https://api.github.com/repos/acme/api/issues?state=open&page=2>; rel="next"',
            },
          },
        ),
      ),
    );
    const client = new RestGitHubClient({ fetchClient });

    const snapshot = await client.getRepositorySnapshot("acme", "api", 2);

    expect(snapshot.issues.map((issue) => issue.number)).toEqual([3, 4]);
    expect(snapshot.truncatedIssues).toBe(true);
  });

  it("refuses to follow pagination to another origin", async () => {
    const fetchClient = fakeFetch(
      noPullRequests,
      on("/issues?", () =>
        Response.json([issueResponse(1)], {
          headers: { Link: '<https://evil.example/steal>; rel="next"' },
        }),
      ),
    );
    const client = new RestGitHubClient({ fetchClient, token: "test-token" });

    await expect(client.getRepositorySnapshot("acme", "api", 500)).rejects.toThrow(
      "unexpected origin",
    );
  });
});

function issueResponse(number: number) {
  return {
    number,
    title: `Issue ${number}`,
    html_url: `https://github.com/acme/api/issues/${number}`,
    user: { login: "alice" },
    labels: [] as Array<string | { name: string }>,
    comments: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function pullRequestResponse(number: number) {
  return {
    number,
    title: `Pull request ${number}`,
    html_url: `https://github.com/acme/api/pull/${number}`,
    user: { login: "bob" },
    labels: [] as string[],
    draft: false,
    requested_reviewers: [] as Array<{ login: string }>,
    requested_teams: [] as Array<{ slug: string }>,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
  };
}

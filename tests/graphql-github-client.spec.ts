import { describe, expect, it, vi } from "vitest";
import { GraphQLGitHubClient } from "../src/infrastructure/graphql-github-client.js";

describe("GraphQLGitHubClient", () => {
  it("loads issues with maintainerReplied and PRs with reviewDecision", async () => {
    const fetchClient = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { query: string };
      if (body.query.includes("issues(")) {
        return Response.json({
          data: {
            repository: {
              issues: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    number: 1,
                    title: "Needs maintainer",
                    url: "https://github.com/acme/api/issues/1",
                    author: { login: "alice" },
                    labels: { nodes: [{ name: "bug" }] },
                    comments: {
                      totalCount: 2,
                      nodes: [
                        { authorAssociation: "NONE" },
                        { authorAssociation: "FIRST_TIME_CONTRIBUTOR" },
                      ],
                    },
                    createdAt: "2026-07-01T00:00:00Z",
                    updatedAt: "2026-07-20T00:00:00Z",
                  },
                  {
                    number: 2,
                    title: "Answered by maintainer",
                    url: "https://github.com/acme/api/issues/2",
                    author: { login: "bob" },
                    labels: { nodes: [] },
                    comments: {
                      totalCount: 1,
                      nodes: [{ authorAssociation: "MEMBER" }],
                    },
                    createdAt: "2026-07-01T00:00:00Z",
                    updatedAt: "2026-07-20T00:00:00Z",
                  },
                ],
              },
            },
          },
        });
      }

      return Response.json({
        data: {
          repository: {
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  number: 10,
                  title: "Approved PR",
                  url: "https://github.com/acme/api/pull/10",
                  author: { login: "carol" },
                  labels: { nodes: [{ name: "ready" }] },
                  isDraft: false,
                  reviewDecision: "APPROVED",
                  reviews: { totalCount: 1 },
                  reviewRequests: {
                    nodes: [
                      { requestedReviewer: { __typename: "User", login: "dave" } },
                      { requestedReviewer: { __typename: "Team", slug: "core" } },
                    ],
                  },
                  createdAt: "2026-07-10T00:00:00Z",
                  updatedAt: "2026-07-15T00:00:00Z",
                },
              ],
            },
          },
        },
      });
    }) as unknown as typeof fetch;

    const client = new GraphQLGitHubClient({ token: "secret", fetchClient });
    const snapshot = await client.getRepositorySnapshot("acme", "api", 100);

    expect(snapshot.issues).toHaveLength(2);
    expect(snapshot.issues[0]).toMatchObject({
      number: 1,
      comments: 2,
      maintainerReplied: false,
    });
    expect(snapshot.issues[1]).toMatchObject({
      number: 2,
      comments: 1,
      maintainerReplied: true,
    });
    expect(snapshot.pullRequests[0]).toMatchObject({
      number: 10,
      reviewed: true,
      reviewDecision: "APPROVED",
      requestedReviewers: ["dave"],
      requestedTeams: ["core"],
    });
  });

  it("surfaces GraphQL errors clearly", async () => {
    const fetchClient = vi.fn(async () =>
      Response.json({ errors: [{ message: "Bad credentials" }] }),
    ) as unknown as typeof fetch;

    const client = new GraphQLGitHubClient({ token: "bad", fetchClient });

    await expect(client.getRepositorySnapshot("acme", "api", 100)).rejects.toThrow(
      "GitHub GraphQL error: Bad credentials",
    );
  });
});

import type { GitHubGateway } from "../application/ports.js";
import type {
  GitHubIssue,
  GitHubPullRequest,
  PullRequestReviewDecision,
  RepositorySnapshot,
} from "../domain/github.js";

const DEFAULT_API_URL = "https://api.github.com";
const PAGE_SIZE = 100;
const MAINTAINER_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

type FetchClient = typeof fetch;

export interface GraphQLGitHubClientOptions {
  token: string;
  apiUrl?: string;
  fetchClient?: FetchClient;
}

const ISSUES_QUERY = `
query($owner: String!, $name: String!, $first: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(
      states: OPEN
      first: $first
      after: $after
      orderBy: { field: UPDATED_AT, direction: ASC }
    ) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        author { login }
        labels(first: 25) { nodes { name } }
        comments(first: 50) {
          totalCount
          nodes { authorAssociation }
        }
        createdAt
        updatedAt
      }
    }
  }
}
`;

const PULL_REQUESTS_QUERY = `
query($owner: String!, $name: String!, $first: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(
      states: OPEN
      first: $first
      after: $after
      orderBy: { field: UPDATED_AT, direction: ASC }
    ) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        author { login }
        labels(first: 25) { nodes { name } }
        isDraft
        reviewDecision
        reviews(first: 1) { totalCount }
        reviewRequests(first: 25) {
          nodes {
            requestedReviewer {
              __typename
              ... on User { login }
              ... on Team { slug }
            }
          }
        }
        createdAt
        updatedAt
      }
    }
  }
}
`;

interface GraphQLPageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

interface GraphQLIssueNode {
  number: number;
  title: string;
  url: string;
  author: { login: string } | null;
  labels: { nodes: Array<{ name: string }> };
  comments: {
    totalCount: number;
    nodes: Array<{ authorAssociation: string }>;
  };
  createdAt: string;
  updatedAt: string;
}

interface GraphQLPullRequestNode {
  number: number;
  title: string;
  url: string;
  author: { login: string } | null;
  labels: { nodes: Array<{ name: string }> };
  isDraft: boolean;
  reviewDecision: PullRequestReviewDecision;
  reviews: { totalCount: number };
  reviewRequests: {
    nodes: Array<{
      requestedReviewer:
        | { __typename: "User"; login: string }
        | { __typename: "Team"; slug: string }
        | { __typename: string }
        | null;
    }>;
  };
  createdAt: string;
  updatedAt: string;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

/**
 * GitHub GraphQL v4 gateway. Requires a token, eliminates the 1000-item Search API
 * ceiling, detects maintainer replies via authorAssociation, and reads reviewDecision
 * (APPROVED / CHANGES_REQUESTED / REVIEW_REQUIRED) in a single pass.
 */
export class GraphQLGitHubClient implements GitHubGateway {
  private readonly token: string;
  private readonly endpoint: string;
  private readonly fetchClient: FetchClient;

  public constructor(options: GraphQLGitHubClientOptions) {
    this.token = options.token;
    const base = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/$/, "");
    this.endpoint = base.endsWith("/graphql") ? base : `${base}/graphql`;
    this.fetchClient = options.fetchClient ?? fetch;
  }

  public async getRepositorySnapshot(
    owner: string,
    repository: string,
    maxItemsPerType: number,
  ): Promise<RepositorySnapshot> {
    const [issuePage, pullRequestPage] = await Promise.all([
      this.loadIssues(owner, repository, maxItemsPerType),
      this.loadPullRequests(owner, repository, maxItemsPerType),
    ]);

    return {
      issues: issuePage.items,
      pullRequests: pullRequestPage.items,
      truncatedIssues: issuePage.truncated,
      truncatedPullRequests: pullRequestPage.truncated,
    };
  }

  private async loadIssues(
    owner: string,
    name: string,
    limit: number,
  ): Promise<{ items: GitHubIssue[]; truncated: boolean }> {
    const items: GitHubIssue[] = [];
    let after: string | null = null;
    let hasNextPage = false;

    while (items.length < limit) {
      const remaining = limit - items.length;
      const data: {
        repository: {
          issues: { pageInfo: GraphQLPageInfo; nodes: GraphQLIssueNode[] };
        } | null;
      } = await this.query(ISSUES_QUERY, {
        owner,
        name,
        first: Math.min(PAGE_SIZE, remaining),
        after,
      });

      if (!data.repository) {
        throw new Error(`Repository not found: ${owner}/${name}`);
      }

      const connection = data.repository.issues;
      items.push(...connection.nodes.map(mapGraphQLIssue));
      hasNextPage = connection.pageInfo.hasNextPage;
      after = connection.pageInfo.endCursor;
      if (!hasNextPage || !after) break;
    }

    return {
      items: items.slice(0, limit),
      truncated: hasNextPage,
    };
  }

  private async loadPullRequests(
    owner: string,
    name: string,
    limit: number,
  ): Promise<{ items: GitHubPullRequest[]; truncated: boolean }> {
    const items: GitHubPullRequest[] = [];
    let after: string | null = null;
    let hasNextPage = false;

    while (items.length < limit) {
      const remaining = limit - items.length;
      const data: {
        repository: {
          pullRequests: {
            pageInfo: GraphQLPageInfo;
            nodes: GraphQLPullRequestNode[];
          };
        } | null;
      } = await this.query(PULL_REQUESTS_QUERY, {
        owner,
        name,
        first: Math.min(PAGE_SIZE, remaining),
        after,
      });

      if (!data.repository) {
        throw new Error(`Repository not found: ${owner}/${name}`);
      }

      const connection = data.repository.pullRequests;
      items.push(...connection.nodes.map(mapGraphQLPullRequest));
      hasNextPage = connection.pageInfo.hasNextPage;
      after = connection.pageInfo.endCursor;
      if (!hasNextPage || !after) break;
    }

    return {
      items: items.slice(0, limit),
      truncated: hasNextPage,
    };
  }

  private async query<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const response = await this.fetchClient(this.endpoint, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        "User-Agent": "attention-debt-radar",
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (response.headers.get("x-ratelimit-remaining") === "0" ||
            response.headers.has("retry-after")))
      ) {
        throw new Error(`GitHub GraphQL rate limit exceeded (${response.status}).`);
      }
      throw new Error(
        `GitHub GraphQL request failed (${response.status}): ${body.message ?? response.statusText}`,
      );
    }

    const payload = (await response.json()) as GraphQLResponse<T>;
    if (payload.errors && payload.errors.length > 0) {
      const messages = payload.errors.map((error) => error.message).join("; ");
      throw new Error(`GitHub GraphQL error: ${messages}`);
    }
    if (!payload.data) {
      throw new Error("GitHub GraphQL response returned no data.");
    }
    return payload.data;
  }
}

function mapGraphQLIssue(node: GraphQLIssueNode): GitHubIssue {
  const hasMaintainerReply = node.comments.nodes.some((comment) =>
    MAINTAINER_ASSOCIATIONS.has(comment.authorAssociation),
  );
  // If there are more comments than fetched and none of the first 50 were maintainers,
  // avoid a false positive by leaving maintainerReplied undefined.
  const maintainerReplied =
    hasMaintainerReply
      ? true
      : node.comments.totalCount <= node.comments.nodes.length
        ? false
        : undefined;

  return {
    number: node.number,
    title: node.title,
    url: node.url,
    author: node.author?.login ?? "ghost",
    labels: node.labels.nodes.map((label) => label.name),
    comments: node.comments.totalCount,
    ...(maintainerReplied !== undefined ? { maintainerReplied } : {}),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
}

function mapGraphQLPullRequest(node: GraphQLPullRequestNode): GitHubPullRequest {
  const requestedReviewers: string[] = [];
  const requestedTeams: string[] = [];

  for (const request of node.reviewRequests.nodes) {
    const reviewer = request.requestedReviewer;
    if (!reviewer) continue;
    if (reviewer.__typename === "User" && "login" in reviewer) {
      requestedReviewers.push(reviewer.login);
    } else if (reviewer.__typename === "Team" && "slug" in reviewer) {
      requestedTeams.push(reviewer.slug);
    }
  }

  return {
    number: node.number,
    title: node.title,
    url: node.url,
    author: node.author?.login ?? "ghost",
    labels: node.labels.nodes.map((label) => label.name),
    draft: node.isDraft,
    requestedReviewers,
    requestedTeams,
    reviewed: node.reviews.totalCount > 0,
    reviewDecision: node.reviewDecision,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
}

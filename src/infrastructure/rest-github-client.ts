import type { GitHubGateway } from "../application/ports.js";
import type {
  GitHubIssue,
  GitHubPullRequest,
  RepositorySnapshot,
} from "../domain/github.js";

const DEFAULT_API_URL = "https://api.github.com";
const API_VERSION = "2026-03-10";
const PAGE_SIZE = 100;

type FetchClient = typeof fetch;

export interface RestGitHubClientOptions {
  token?: string;
  apiUrl?: string;
  fetchClient?: FetchClient;
}

interface GitHubApiError {
  message?: string;
}

interface LabelResponse {
  name: string;
}

interface IssueResponse {
  number: number;
  title: string;
  html_url: string;
  user: { login: string } | null;
  labels: Array<LabelResponse | string>;
  comments: number;
  created_at: string;
  updated_at: string;
  pull_request?: unknown;
}

interface PullRequestResponse {
  number: number;
  title: string;
  html_url: string;
  user: { login: string } | null;
  labels: Array<LabelResponse | string>;
  draft: boolean | null;
  requested_reviewers?: Array<{ login: string }>;
  requested_teams?: Array<{ slug: string }>;
  review_comments?: number;
  created_at: string;
  updated_at: string;
}

export class RestGitHubClient implements GitHubGateway {
  private readonly token: string | undefined;
  private readonly apiUrl: string;
  private readonly fetchClient: FetchClient;

  public constructor(options: RestGitHubClientOptions = {}) {
    this.token = options.token;
    this.apiUrl = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/$/, "");
    this.fetchClient = options.fetchClient ?? fetch;
  }

  public async getRepositorySnapshot(
    owner: string,
    repository: string,
    maxItemsPerType: number,
  ): Promise<RepositorySnapshot> {
    const basePath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;
    const [issuePage, pullRequestPage] = await Promise.all([
      this.paginate<IssueResponse>(
        `${basePath}/issues?state=open&sort=updated&direction=asc`,
        maxItemsPerType,
        // The issues endpoint also returns pull requests; they must not use up the limit.
        (issue) => issue.pull_request === undefined,
      ),
      this.paginate<PullRequestResponse>(
        `${basePath}/pulls?state=open&sort=updated&direction=asc`,
        maxItemsPerType,
      ),
    ]);

    return {
      issues: issuePage.items.map(mapIssue),
      pullRequests: pullRequestPage.items.map(mapPullRequest),
      truncatedIssues: issuePage.truncated,
      truncatedPullRequests: pullRequestPage.truncated,
    };
  }

  private async paginate<T>(
    path: string,
    limit: number,
    keep: (item: T) => boolean = () => true,
  ): Promise<{ items: T[]; truncated: boolean }> {
    const items: T[] = [];
    const separator = path.includes("?") ? "&" : "?";
    let nextUrl: string | null = `${this.apiUrl}${path}${separator}per_page=${PAGE_SIZE}`;

    while (nextUrl && items.length < limit) {
      this.assertSameApiOrigin(nextUrl);
      const page: { items: T[]; nextUrl: string | null } =
        await this.requestPage<T>(nextUrl);
      items.push(...page.items.filter(keep));
      nextUrl = page.nextUrl;
    }

    return {
      items: items.slice(0, limit),
      truncated: nextUrl !== null || items.length > limit,
    };
  }

  private async requestPage<T>(
    url: string,
  ): Promise<{ items: T[]; nextUrl: string | null }> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "attention-debt-radar",
      "X-GitHub-Api-Version": API_VERSION,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    const response = await this.fetchClient(url, { headers });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as GitHubApiError;
      throw new Error(
        `GitHub API request failed (${response.status}): ${body.message ?? response.statusText}`,
      );
    }
    return {
      items: (await response.json()) as T[],
      nextUrl: nextLink(response.headers.get("link")),
    };
  }

  private assertSameApiOrigin(url: string): void {
    if (new URL(url).origin !== new URL(this.apiUrl).origin) {
      throw new Error("GitHub API pagination returned an unexpected origin.");
    }
  }
}

function mapIssue(issue: IssueResponse): GitHubIssue {
  return {
    number: issue.number,
    title: issue.title,
    url: issue.html_url,
    author: issue.user?.login ?? "ghost",
    labels: mapLabels(issue.labels),
    comments: issue.comments,
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
  };
}

function mapPullRequest(pullRequest: PullRequestResponse): GitHubPullRequest {
  return {
    number: pullRequest.number,
    title: pullRequest.title,
    url: pullRequest.html_url,
    author: pullRequest.user?.login ?? "ghost",
    labels: mapLabels(pullRequest.labels),
    draft: pullRequest.draft ?? false,
    requestedReviewers: (pullRequest.requested_reviewers ?? []).map(
      (reviewer) => reviewer.login,
    ),
    requestedTeams: (pullRequest.requested_teams ?? []).map((team) => team.slug),
    reviewComments: pullRequest.review_comments ?? 0,
    createdAt: pullRequest.created_at,
    updatedAt: pullRequest.updated_at,
  };
}

function mapLabels(labels: Array<LabelResponse | string>): string[] {
  return labels.map((label) => (typeof label === "string" ? label : label.name));
}

function nextLink(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/<([^>]+)>;\s*rel="next"/i);
  return match?.[1] ?? null;
}

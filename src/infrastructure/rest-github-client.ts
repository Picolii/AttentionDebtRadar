import type { GitHubGateway } from "../application/ports.js";
import type {
  GitHubIssue,
  GitHubPullRequest,
  RepositorySnapshot,
} from "../domain/github.js";

const DEFAULT_API_URL = "https://api.github.com";
const API_VERSION = "2026-03-10";
const PAGE_SIZE = 100;
const SEARCH_RESULT_LIMIT = 1000;

type FetchClient = typeof fetch;

export interface RestGitHubClientOptions {
  token?: string;
  apiUrl?: string;
  fetchClient?: FetchClient;
}

interface GitHubApiError {
  message?: string;
}

interface SearchResponse {
  items?: Array<{ number: number }>;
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
  created_at: string;
  updated_at: string;
}

interface Page<T> {
  items: T[];
  truncated: boolean;
}

interface PaginateOptions<T> {
  keep?: (item: T) => boolean;
  extract?: (body: unknown) => T[];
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
        { keep: (issue) => issue.pull_request === undefined },
      ),
      this.loadPullRequests(owner, repository, basePath, maxItemsPerType),
    ]);

    return {
      issues: issuePage.items.map(mapIssue),
      pullRequests: pullRequestPage.items,
      truncatedIssues: issuePage.truncated,
      truncatedPullRequests: pullRequestPage.truncated,
    };
  }

  private async loadPullRequests(
    owner: string,
    repository: string,
    basePath: string,
    limit: number,
  ): Promise<Page<GitHubPullRequest>> {
    const page = await this.paginate<PullRequestResponse>(
      `${basePath}/pulls?state=open&sort=updated&direction=asc`,
      limit,
    );
    if (page.items.length === 0) return { items: [], truncated: page.truncated };

    const unreviewed = await this.findUnreviewedPullRequests(owner, repository, limit);
    return {
      items: page.items.map((pullRequest) =>
        mapPullRequest(pullRequest, !unreviewed.has(pullRequest.number)),
      ),
      truncated: page.truncated,
    };
  }

  /**
   * The pull request list does not say whether a pull request was reviewed, and
   * asking for the reviews of each one costs a request per pull request. A single
   * search returns the open pull requests that have no review yet, in the same
   * order as the scan, so it covers every scanned pull request up to the search
   * API's 1000-result ceiling. Beyond that ceiling a pull request counts as
   * reviewed, which keeps it out of the "waiting for review" finding.
   */
  private async findUnreviewedPullRequests(
    owner: string,
    repository: string,
    limit: number,
  ): Promise<Set<number>> {
    const query = encodeURIComponent(
      `repo:${owner}/${repository} is:pr is:open review:none`,
    );
    const page = await this.paginate<{ number: number }>(
      `/search/issues?q=${query}&sort=updated&order=asc`,
      Math.min(limit, SEARCH_RESULT_LIMIT),
      { extract: (body) => (body as SearchResponse).items ?? [] },
    );
    return new Set(page.items.map((item) => item.number));
  }

  private async paginate<T>(
    path: string,
    limit: number,
    options: PaginateOptions<T> = {},
  ): Promise<Page<T>> {
    const keep = options.keep ?? (() => true);
    const extract = options.extract ?? ((body: unknown) => body as T[]);
    const items: T[] = [];
    const separator = path.includes("?") ? "&" : "?";
    let nextUrl: string | null = `${this.apiUrl}${path}${separator}per_page=${PAGE_SIZE}`;

    while (nextUrl && items.length < limit) {
      this.assertSameApiOrigin(nextUrl);
      const page: { body: unknown; nextUrl: string | null } =
        await this.requestPage(nextUrl);
      items.push(...extract(page.body).filter(keep));
      nextUrl = page.nextUrl;
    }

    return {
      items: items.slice(0, limit),
      truncated: nextUrl !== null || items.length > limit,
    };
  }

  private async requestPage(
    url: string,
  ): Promise<{ body: unknown; nextUrl: string | null }> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "attention-debt-radar",
      "X-GitHub-Api-Version": API_VERSION,
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    const response = await this.fetchClient(url, { headers });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as GitHubApiError;
      if (isRateLimited(response)) {
        throw new Error(rateLimitMessage(response, this.token !== undefined));
      }
      throw new Error(
        `GitHub API request failed (${response.status}): ${body.message ?? response.statusText}`,
      );
    }
    return {
      body: (await response.json()) as unknown,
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

function mapPullRequest(
  pullRequest: PullRequestResponse,
  reviewed: boolean,
): GitHubPullRequest {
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
    reviewed,
    createdAt: pullRequest.created_at,
    updatedAt: pullRequest.updated_at,
  };
}

function mapLabels(labels: Array<LabelResponse | string>): string[] {
  return labels.map((label) => (typeof label === "string" ? label : label.name));
}

function isRateLimited(response: Response): boolean {
  if (response.status === 429) return true;
  return (
    response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" ||
      response.headers.has("retry-after"))
  );
}

function rateLimitMessage(response: Response, authenticated: boolean): string {
  const retryAfter = Number(response.headers.get("retry-after"));
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  let when = "";
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    when = ` Retry in ${Math.ceil(retryAfter)} seconds.`;
  } else if (Number.isFinite(reset) && reset > 0) {
    when = ` The limit resets at ${new Date(reset * 1000).toISOString()}.`;
  }
  const hint = authenticated
    ? ""
    : " Set GITHUB_TOKEN to raise the limit.";
  return `GitHub API rate limit exceeded (${response.status}).${when}${hint}`;
}

function nextLink(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/<([^>]+)>;\s*rel="next"/i);
  return match?.[1] ?? null;
}

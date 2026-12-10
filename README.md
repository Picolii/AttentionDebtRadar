# Attention Debt Radar

Attention Debt Radar finds GitHub issues and pull requests that are quietly
waiting for maintainer attention. It produces a small, explainable score and a
JSON report that can feed a dashboard, scheduled workflow, or repository badge.

> Status: early MVP. The npm name is reserved only after the first publication.

## Signals

Each issue or pull request receives at most one primary finding:

| Finding | Default threshold | Points |
| --- | ---: | ---: |
| Issue with no response | 7 days open | 10 / 15 / 20 |
| Inactive issue | 30 days inactive | 6 / 10 / 14 |
| Pull request waiting for review | 3 days | 12 / 18 / 24 |
| Approved pull request unmerged | 3 days inactive | 10 / 15 / 20 |
| Inactive pull request | 14 days inactive | 10 / 15 / 20 |

Severity increases at two and four times the configured threshold. The repository
score is the sum of finding points, capped at 100:

- `0-19`: healthy
- `20-49`: watch
- `50-79`: overloaded
- `80-100`: critical

The sum before the cap is reported as `summary.totalPoints`, which keeps telling
two repositories apart after both reach 100.

A pull request waits for review when it has never received a review, or when a
review was requested and nothing has happened since. A pull request that was
reviewed and then went quiet is reported as inactive instead.

### REST vs. GraphQL

- **REST (default):** works on public repositories without authentication, using `comments === 0` for unanswered issues and a single search query for unreviewed PRs (up to GitHub's 1000-result search ceiling).
- **GraphQL (`--api graphql`, requires `GITHUB_TOKEN`):** detects real maintainer responses via `authorAssociation`, reads `reviewDecision` (`APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`), flags approved-but-unmerged PRs, avoids flagging PRs waiting on the author (`CHANGES_REQUESTED`), and removes the 1000-result search ceiling.

## Quick start

Node.js 20 or newer is required.

```bash
# Zero-config instant scan + interactive HTML dashboard
npx attention-debt-radar scan --repo OWNER/REPOSITORY --html dashboard.html

# Or initialize a persistent config file
npm install --save-dev attention-debt-radar
npx adradar init --repo OWNER/REPOSITORY
npx adradar scan --summary summary.md --badge badge.json --html dashboard.html
```

`init` also accepts a repository URL such as `https://github.com/OWNER/REPOSITORY`.

Public repositories work without authentication. Set `GITHUB_TOKEN` (or
`GH_TOKEN`) for private repositories and higher API limits. Anonymous requests
are limited to 60 per hour, and a scan needs about one request per 100 open
items.

## Configuration

`adradar init` creates `radar.config.json`:

```json
{
  "repository": "octocat/Hello-World",
  "output": "attention-debt-report.json",
  "unansweredIssueDays": 7,
  "staleIssueDays": 30,
  "reviewWaitDays": 3,
  "stalePullRequestDays": 14,
  "maxItemsPerType": 500,
  "ignoreDraftPullRequests": true,
  "ignoreLabels": ["no-radar", "wontfix"],
  "ignoreAuthors": []
}
```

Only `repository` is required. `ignoreAuthors` leaves out items opened by the
listed logins, for example `["dependabot[bot]", "renovate[bot]"]`. Labels and
logins are matched without regard to letter case. An unknown field is an error,
so a misspelled name does not silently fall back to its default.

## Command line

```bash
npx adradar scan --config config/radar.json --output public/radar.json
```

| Option | Purpose |
| --- | --- |
| `-r, --repo <owner/name>` | Scan a repository directly without needing `radar.config.json`. |
| `-c, --config <path>` | Config file. Defaults to `radar.config.json`. |
| `-o, --output <path>` | Where to write the JSON report. Overrides the config. |
| `-s, --summary <path>` | Write a Markdown summary (appends safely when targeting `$GITHUB_STEP_SUMMARY`). |
| `--html <path>` | Generate a standalone interactive HTML dashboard. |
| `--badge <path>` | Generate a Shields.io endpoint badge JSON file. |
| `--previous <path>` | Compare against a previous JSON report to compute trend deltas (also auto-detected from `--output`). |
| `--api <rest\|graphql>` | Choose GitHub API client (`rest` default, `graphql` requires `GITHUB_TOKEN`). |
| `--fail-on <grade>` | Exit with code 2 when the grade is at least `watch`, `overloaded` or `critical`. |

`adradar --version` prints the installed version. Exit code 1 means the scan
itself failed, for example on a bad config or a GitHub API error.

## Report

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-08-05T12:00:00.000Z",
  "repository": "octocat/Hello-World",
  "score": 42,
  "grade": "watch",
  "summary": {
    "issuesScanned": 3,
    "pullRequestsScanned": 3,
    "truncated": false,
    "findings": 4,
    "totalPoints": 42,
    "byKind": {
      "unanswered_issue": 1,
      "stale_issue": 1,
      "waiting_for_review": 1,
      "stale_pull_request": 1
    }
  },
  "findings": []
}
```

Every finding contains the item number, URL, author, labels, age, inactive days,
severity, points, and a human-readable reason.

The scan starts with the items that have gone longest without an update and
reads at most `maxItemsPerType` issues and as many pull requests.
`summary.truncated` is `true` when more items exist.

## Library API

```ts
import { scanRepository } from "attention-debt-radar";

const report = await scanRepository({
  repository: "octocat/Hello-World",
  output: "attention-debt-report.json",
});

console.log(report.score, report.grade);
```

The second argument accepts `token`, `apiUrl`, and an injectable `fetchClient`.
The domain analyzer and its ports are also exported for custom integrations, and
`renderMarkdownSummary(report)` returns the Markdown summary as a string.

## GitHub Actions

Copy [`examples/radar-scan.yml`](examples/radar-scan.yml) to
`.github/workflows/radar-scan.yml`. The example scans every weekday, publishes
the Markdown summary as the job summary and commits the refreshed report. Add
`--fail-on overloaded` to the scan step to make the job fail when attention debt
piles up.

The client uses GitHub REST API version `2026-03-10`, paginates open issues and
pull requests, and reads tokens only from the environment. When GitHub rate
limits a scan, the error says when the limit resets.

## Development

```bash
npm install
npm run check
```

The code separates domain rules, use cases, API access, and report persistence.
The analyzer depends only on a clock interface, keeping scoring deterministic and
straightforward to test.

## Support

See [SUPPORT.md](SUPPORT.md). Never include GitHub tokens in issues or logs.

## License

MIT

# Attention Debt Radar

Attention Debt Radar finds GitHub issues and pull requests that are quietly
waiting for maintainer attention. It produces a small, explainable score and a
JSON report that can feed a dashboard, scheduled workflow, or repository badge.

> Status: early MVP. The npm name is reserved only after the first publication.

## Signals

Each issue or pull request receives at most one primary finding:

| Finding | Default threshold | Points |
| --- | ---: | ---: |
| Issue with no comments | 7 days open | 10 / 15 / 20 |
| Inactive issue | 30 days inactive | 6 / 10 / 14 |
| Pull request waiting for review | 3 days | 12 / 18 / 24 |
| Inactive pull request | 14 days inactive | 10 / 15 / 20 |

Severity increases at two and four times the configured threshold. The repository
score is the sum of finding points, capped at 100:

- `0-19`: healthy
- `20-49`: watch
- `50-79`: overloaded
- `80-100`: critical

This first version treats an issue with zero comments as unanswered. It does not
yet distinguish maintainer comments from community comments.

## Quick start

Node.js 20 or newer is required.

```bash
npm install --save-dev attention-debt-radar
npx adradar init --repo OWNER/REPOSITORY
npx adradar scan
```

Public repositories work without authentication. Set `GITHUB_TOKEN` for private
repositories and higher API limits.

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
  "ignoreLabels": ["no-radar", "wontfix"]
}
```

Run with custom paths when needed:

```bash
npx adradar scan --config config/radar.json --output public/radar.json
```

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

The scan starts with the oldest open items and reads at most `maxItemsPerType`
issues and pull requests. `summary.truncated` is `true` when more items exist.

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
The domain analyzer and its ports are also exported for custom integrations.

## GitHub Actions

Copy [`examples/radar-scan.yml`](examples/radar-scan.yml) to
`.github/workflows/radar-scan.yml`. The example scans every weekday and commits
the report only when it changes.

The client uses GitHub REST API version `2026-03-10`, paginates open issues and
pull requests, and reads tokens only from the environment.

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

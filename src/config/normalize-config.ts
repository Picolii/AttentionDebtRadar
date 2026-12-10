import type {
  RadarConfig,
  RadarConfigInput,
  RepositoryRef,
} from "../domain/config.js";

const DEFAULTS: Omit<RadarConfig, "repository"> = {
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
};

const KNOWN_FIELDS = new Set<string>(["repository", "$schema", ...Object.keys(DEFAULTS)]);

const REPOSITORY_FORMAT_ERROR =
  'Config field "repository" must use the "owner/name" format.';
const GITHUB_URL_PREFIX = /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i;
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export function normalizeConfig(input: RadarConfigInput): RadarConfig {
  const unknownFields = Object.keys(input).filter((field) => !KNOWN_FIELDS.has(field));
  if (unknownFields.length > 0) {
    throw new Error(
      `Unknown config field(s): ${unknownFields.map((field) => `"${field}"`).join(", ")}.`,
    );
  }

  const repository = parseRepository(input.repository).fullName;

  return {
    repository,
    output: optionalString(input.output, DEFAULTS.output, "output"),
    unansweredIssueDays: positiveInteger(
      input.unansweredIssueDays,
      DEFAULTS.unansweredIssueDays,
      "unansweredIssueDays",
    ),
    staleIssueDays: positiveInteger(
      input.staleIssueDays,
      DEFAULTS.staleIssueDays,
      "staleIssueDays",
    ),
    reviewWaitDays: positiveInteger(
      input.reviewWaitDays,
      DEFAULTS.reviewWaitDays,
      "reviewWaitDays",
    ),
    approvedPullRequestDays: positiveInteger(
      input.approvedPullRequestDays,
      DEFAULTS.approvedPullRequestDays,
      "approvedPullRequestDays",
    ),
    stalePullRequestDays: positiveInteger(
      input.stalePullRequestDays,
      DEFAULTS.stalePullRequestDays,
      "stalePullRequestDays",
    ),
    maxItemsPerType: positiveInteger(
      input.maxItemsPerType,
      DEFAULTS.maxItemsPerType,
      "maxItemsPerType",
    ),
    ignoreDraftPullRequests: optionalBoolean(
      input.ignoreDraftPullRequests,
      DEFAULTS.ignoreDraftPullRequests,
      "ignoreDraftPullRequests",
    ),
    ignoreLabels: stringArray(input.ignoreLabels, DEFAULTS.ignoreLabels, "ignoreLabels"),
    ignoreAuthors: stringArray(
      input.ignoreAuthors,
      DEFAULTS.ignoreAuthors,
      "ignoreAuthors",
    ),
  };
}

export function parseRepository(value: unknown): RepositoryRef {
  if (typeof value !== "string") throw new Error(REPOSITORY_FORMAT_ERROR);

  // Accept a pasted repository URL as well as the short form.
  const parts = value
    .trim()
    .replace(GITHUB_URL_PREFIX, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "")
    .split("/");
  const [owner, name] = parts;
  if (
    parts.length !== 2 ||
    owner === undefined ||
    name === undefined ||
    !OWNER_PATTERN.test(owner) ||
    !NAME_PATTERN.test(name) ||
    name === "." ||
    name === ".."
  ) {
    throw new Error(REPOSITORY_FORMAT_ERROR);
  }

  return { owner, name, fullName: `${owner}/${name}` };
}

function optionalString(value: unknown, fallback: string, field: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Config field "${field}" must be a non-empty string.`);
  }
  return value.trim();
}

function positiveInteger(value: unknown, fallback: number, field: string): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new Error(`Config field "${field}" must be a positive integer.`);
  }
  return value as number;
}

function optionalBoolean(value: unknown, fallback: boolean, field: string): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw new Error(`Config field "${field}" must be a boolean.`);
  }
  return value;
}

function stringArray(
  value: unknown,
  fallback: string[],
  field: string,
): string[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Config field "${field}" must be an array of strings.`);
  }
  return value.map((item) => item.trim()).filter(Boolean);
}

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseRepository } from "./normalize-config.js";

const execFileAsync = promisify(execFile);

/**
 * Tries to infer the GitHub "owner/name" from the current directory's git remote.
 * Returns undefined if not inside a git repo or the remote is not a GitHub URL.
 */
export async function detectGitHubRepository(
  cwd = process.cwd(),
  remote = "origin",
): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["remote", "get-url", remote],
      { cwd, timeout: 3000 },
    );
    const url = stdout.trim();
    if (!url) return undefined;
    return parseRepository(url).fullName;
  } catch {
    return undefined;
  }
}

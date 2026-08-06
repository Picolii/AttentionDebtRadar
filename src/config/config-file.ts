import { constants } from "node:fs";
import { access, readFile, writeFile } from "node:fs/promises";
import type { RadarConfig, RadarConfigInput } from "../domain/config.js";
import { normalizeConfig } from "./normalize-config.js";

export const DEFAULT_CONFIG_PATH = "radar.config.json";

export async function loadConfig(path: string): Promise<RadarConfig> {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch (error) {
    if (isNodeError(error, "ENOENT")) throw new Error(`Config file not found: ${path}`);
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error(`Config file contains invalid JSON: ${path}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Config file must contain a JSON object.");
  }
  return normalizeConfig(parsed as RadarConfigInput);
}

export async function createConfigFile(path: string, repository: string): Promise<void> {
  try {
    await access(path, constants.F_OK);
    throw new Error(`Config file already exists: ${path}`);
  } catch (error) {
    if (!isNodeError(error, "ENOENT")) throw error;
  }

  const config = normalizeConfig({ repository });
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ReportWriter } from "../application/ports.js";
import type { AttentionDebtReport } from "../domain/report.js";

export class JsonReportWriter implements ReportWriter {
  public async write(path: string, report: AttentionDebtReport): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }
}

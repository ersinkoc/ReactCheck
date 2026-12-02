/**
 * Report command: regenerate HTML / JSON / Markdown reports from a JSON report
 * @packageDocumentation
 */

import type { ParsedArgs } from '../args.js';
import { getStringFlag, parseFormatList } from '../args.js';
import type { SessionReport } from '../../types.js';
import { parseJSONReport, validateJSONReport } from '../../report/json.js';
import { saveReport, type ReportFormat } from '../../report/index.js';
import { getBaseName, readTextFile } from '../../utils/fs.js';
import { Logger, LogLevel } from '../../utils/logger.js';

const logger = new Logger({ prefix: 'report', level: LogLevel.INFO });

/**
 * Run the report command
 * @param args - Parsed CLI arguments (`positional[0]` = input JSON report)
 * @returns Exit code (0 = reports written, 2 = invalid input)
 */
export async function runReportCommand(args: ParsedArgs): Promise<number> {
  const input = args.positional[0];
  if (!input) {
    logger.error('Input JSON report path is required: react-check report <file.json>');
    return 2;
  }

  let content: string;
  try {
    content = await readTextFile(input);
  } catch (error) {
    logger.error(`Cannot read ${input}: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }

  let report: SessionReport;
  try {
    report = parseJSONReport(content);
  } catch (error) {
    logger.error(
      `${input} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    );
    return 2;
  }

  const errors = validateJSONReport(report);
  if (errors.length > 0) {
    logger.error(`${input} is not a ReactCheck JSON report:`);
    for (const error of errors) {
      logger.error(`  - ${error}`);
    }
    return 2;
  }

  // Older/hand-made reports may omit optional collections
  report.chains = Array.isArray(report.chains) ? report.chains : [];
  report.suggestions = Array.isArray(report.suggestions) ? report.suggestions : [];
  report.timeline = Array.isArray(report.timeline) ? report.timeline : [];
  report.framework = report.framework ?? null;

  const formats = parseFormatList(getStringFlag(args, 'format') ?? 'all') as ReportFormat[];
  const output = getStringFlag(args, 'output') ?? './reactcheck-reports';
  const baseName = getBaseName(input);

  for (const format of formats) {
    const path = await saveReport(report, format, output, baseName);
    logger.info(`Report saved: ${path}`);
  }
  return 0;
}

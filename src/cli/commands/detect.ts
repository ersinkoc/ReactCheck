/**
 * Detect command: report the React framework used by a project
 * @packageDocumentation
 */

import type { ParsedArgs } from '../args.js';
import { getBooleanFlag } from '../args.js';
import { detectFramework } from '../../detect/framework.js';
import { exists, isDirectory, joinPath, resolvePath } from '../../utils/fs.js';
import { Logger, LogLevel } from '../../utils/logger.js';
import { colors } from '../../utils/colors.js';

const logger = new Logger({ prefix: 'detect', level: LogLevel.INFO });

/**
 * Run the detect command
 * @param args - Parsed CLI arguments (`positional[0]` = project directory or package.json)
 * @returns Exit code (0 = detected or unknown framework, 2 = no package.json)
 */
export async function runDetectCommand(args: ParsedArgs): Promise<number> {
  const target = resolvePath(process.cwd(), args.positional[0] ?? '.');
  const pkgPath = (await isDirectory(target)) ? joinPath(target, 'package.json') : target;

  if (!(await exists(pkgPath))) {
    logger.error(`No package.json found at ${pkgPath}`);
    return 2;
  }

  const framework = await detectFramework(pkgPath);
  if (!framework) {
    logger.error(`Could not read ${pkgPath}`);
    return 2;
  }

  if (getBooleanFlag(args, 'json')) {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(framework, null, 2));
    return 0;
  }

  const name = framework.name === 'unknown' ? 'No known React framework' : framework.name;
  const version = framework.version ? ` ${framework.version}` : '';
  // eslint-disable-next-line no-console
  console.log(`${colors.bold}Framework:${colors.reset} ${name}${version}`);
  if (framework.features.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`${colors.bold}Features:${colors.reset}  ${framework.features.join(', ')}`);
  }
  if (framework.tips.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`${colors.bold}Tips:${colors.reset}`);
    for (const tip of framework.tips) {
      // eslint-disable-next-line no-console
      console.log(`  - ${tip}`);
    }
  }
  return 0;
}

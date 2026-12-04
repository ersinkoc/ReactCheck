/**
 * Command line argument parser
 * @packageDocumentation
 */

/**
 * Supported CLI commands
 */
export type Command = 'scan' | 'init' | 'detect' | 'report' | 'help' | 'version';

/**
 * Parsed command line arguments
 */
export interface ParsedArgs {
  /** Command to execute */
  command: Command;
  /** Target URL (for scan command) */
  target?: string;
  /** Flag values */
  flags: Map<string, string | boolean>;
  /** Positional arguments after command */
  positional: string[];
  /** Original arguments */
  raw: string[];
  /** Flags that were given explicitly on the command line (not defaults) */
  provided?: Set<string>;
  /** Unrecognised flags (reported by validateArgs) */
  unknown?: string[];
}

/**
 * Argument definition for validation
 */
interface ArgDef {
  /** Short flag (single character) */
  short?: string;
  /** Description for help */
  description: string;
  /** Whether flag takes a value */
  takesValue?: boolean;
  /** Default value */
  default?: string | boolean;
  /** Value choices */
  choices?: string[];
  /** Flag is no longer supported: validateArgs rejects it with this message */
  unsupported?: string;
}

/**
 * Supported command line flags
 */
const FLAG_DEFINITIONS: Record<string, ArgDef> = {
  help: {
    short: 'h',
    description: 'Show help message',
    default: false,
  },
  version: {
    short: 'v',
    description: 'Show version number',
    default: false,
  },
  proxy: {
    short: 'P',
    description: 'Start proxy server for manual browser',
    default: false,
  },
  tui: {
    short: 't',
    description: 'Not supported',
    default: false,
    unsupported:
      'Option --tui (-t) is not supported. The terminal UI starts automatically when the scan runs in an interactive terminal; ' +
      'to scan without launching Chrome use --proxy and open the proxied URL in your own browser.',
  },
  silent: {
    short: 's',
    description: 'Headless mode for CI/CD',
    default: false,
  },
  report: {
    short: 'r',
    description: 'Generate reports',
    default: false,
  },
  format: {
    short: 'f',
    description: 'Report format(s)',
    takesValue: true,
    default: 'all',
    choices: ['html', 'json', 'md', 'all'],
  },
  output: {
    short: 'o',
    description: 'Report output directory',
    takesValue: true,
    default: './reactcheck-reports',
  },
  fix: {
    description: 'Show fix suggestions',
    default: false,
  },
  verbose: {
    description: 'Include detailed output',
    default: false,
  },
  config: {
    short: 'c',
    description: 'Config file path',
    takesValue: true,
  },
  port: {
    short: 'p',
    description: 'WebSocket server port',
    takesValue: true,
    default: '3099',
  },
  'threshold-critical': {
    description: 'Critical threshold for render count',
    takesValue: true,
    default: '50',
  },
  'threshold-warning': {
    description: 'Warning threshold for render count',
    takesValue: true,
    default: '20',
  },
  'fps-threshold': {
    description: 'FPS drop threshold',
    takesValue: true,
    default: '30',
  },
  headless: {
    description: 'Run browser in headless mode',
    default: false,
  },
  duration: {
    short: 'd',
    description: 'Maximum scan duration in seconds',
    takesValue: true,
  },
  watch: {
    short: 'w',
    description: 'Not supported',
    default: false,
    unsupported:
      'Option --watch (-w) is not supported. Without --duration a scan already keeps running until you quit (q or Ctrl+C).',
  },
  webui: {
    short: 'W',
    description: 'Enable WebUI dashboard',
    default: false,
  },
  'webui-port': {
    description: 'WebUI dashboard port',
    takesValue: true,
    default: '3199',
  },
  json: {
    description: 'Print machine-readable JSON (detect command)',
    default: false,
  },
};

/** Valid report formats */
const REPORT_FORMATS = ['html', 'json', 'md', 'all'] as const;

/**
 * Split a `--format` value such as `html,json` into individual formats
 * @param value - Raw flag value
 * @returns Formats (duplicates removed, `all` expanded)
 */
export function parseFormatList(value: string): string[] {
  const parts = value
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 0);
  if (parts.includes('all')) return ['html', 'json', 'md'];
  return [...new Set(parts)];
}

/**
 * Build a map of short flags to long flags
 */
function buildShortFlagMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [long, def] of Object.entries(FLAG_DEFINITIONS)) {
    if (def.short) {
      map.set(def.short, long);
    }
  }
  return map;
}

const SHORT_FLAGS = buildShortFlagMap();

/**
 * Parse command line arguments
 * @param argv - Arguments (typically process.argv.slice(2))
 * @returns Parsed arguments
 */
export function parseArgs(argv: string[]): ParsedArgs {
  const provided = new Set<string>();
  const unknown: string[] = [];
  const result: ParsedArgs = {
    command: 'scan',
    flags: new Map(),
    positional: [],
    raw: argv,
    provided,
    unknown,
  };

  const setFlag = (name: string, value: string | boolean, original: string): void => {
    // Own keys only: `--toString` / `--constructor` are not flags
    if (!Object.hasOwn(FLAG_DEFINITIONS, name)) {
      unknown.push(original);
      return;
    }
    result.flags.set(name, value);
    provided.add(name);
  };

  // Set defaults
  for (const [name, def] of Object.entries(FLAG_DEFINITIONS)) {
    if (def.default !== undefined) {
      result.flags.set(name, def.default);
    }
  }

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];

    if (arg === undefined) {
      i++;
      continue;
    }

    // Check for commands first (before any flags)
    if (i === 0 || (result.positional.length === 0 && !result.target)) {
      if (arg === 'scan') {
        // Explicit scan command - just skip it (scan is already default)
        result.command = 'scan';
        i++;
        continue;
      }
      if (arg === 'init' || arg === 'detect' || arg === 'report') {
        result.command = arg;
        i++;
        continue;
      }
      if (arg === 'help' || arg === '--help' || arg === '-h') {
        result.command = 'help';
        i++;
        continue;
      }
      if (arg === 'version' || arg === '--version' || arg === '-v') {
        result.command = 'version';
        i++;
        continue;
      }
    }

    // Long flag with value: --flag=value
    if (arg.startsWith('--') && arg.includes('=')) {
      const eqIndex = arg.indexOf('=');
      const flagName = arg.slice(2, eqIndex);
      const value = arg.slice(eqIndex + 1);
      setFlag(flagName, value, arg);
      i++;
      continue;
    }

    // Long flag: --flag or --flag value
    if (arg.startsWith('--')) {
      const flagName = arg.slice(2);
      const def = FLAG_DEFINITIONS[flagName];

      if (def?.takesValue) {
        // Check for next arg as value
        const nextArg = argv[i + 1];
        if (nextArg && !nextArg.startsWith('-')) {
          setFlag(flagName, nextArg, arg);
          i += 2;
          continue;
        }
      }

      // Boolean flag
      setFlag(flagName, true, arg);
      i++;
      continue;
    }

    // Short flag: -f or -f value or -abc (combined)
    if (arg.startsWith('-') && arg.length >= 2 && !arg.startsWith('--')) {
      const shortFlag = arg.slice(1, 2);
      const longFlag = SHORT_FLAGS.get(shortFlag);

      if (longFlag) {
        const def = FLAG_DEFINITIONS[longFlag];

        // Check for value attached: -fvalue (only if flag takes value)
        if (arg.length > 2 && def?.takesValue) {
          setFlag(longFlag, arg.slice(2), arg);
          i++;
          continue;
        }

        // Check for combined flags: -rst (multiple boolean flags)
        if (arg.length > 2 && !def?.takesValue) {
          // This is combined flags like -rst
          for (let j = 1; j < arg.length; j++) {
            const sf = arg[j];
            if (sf) {
              const lf = SHORT_FLAGS.get(sf);
              if (lf) {
                setFlag(lf, true, `-${sf}`);
              } else {
                unknown.push(`-${sf}`);
              }
            }
          }
          i++;
          continue;
        }

        if (def?.takesValue) {
          const nextArg = argv[i + 1];
          if (nextArg && !nextArg.startsWith('-')) {
            setFlag(longFlag, nextArg, arg);
            i += 2;
            continue;
          }
        }

        setFlag(longFlag, true, arg);
        i++;
        continue;
      }

      // Handle multiple short flags when first char is not a known flag: -abc
      if (arg.length > 2) {
        for (let j = 1; j < arg.length; j++) {
          const sf = arg[j];
          if (sf) {
            const lf = SHORT_FLAGS.get(sf);
            if (lf) {
              setFlag(lf, true, `-${sf}`);
            } else {
              unknown.push(`-${sf}`);
            }
          }
        }
        i++;
        continue;
      }
    }

    // Positional argument
    if (!arg.startsWith('-')) {
      // First positional is target URL
      if (!result.target && result.command === 'scan') {
        result.target = arg;
      } else {
        result.positional.push(arg);
      }
      i++;
      continue;
    }

    // Unknown flag (e.g. "-x" or a lone "-")
    unknown.push(arg);
    i++;
  }

  // Handle --help and --version flags as commands
  if (result.flags.get('help') === true) {
    result.command = 'help';
  }
  if (result.flags.get('version') === true) {
    result.command = 'version';
  }

  return result;
}

/**
 * Get a flag value as string
 * @param args - Parsed arguments
 * @param name - Flag name
 * @returns String value or undefined
 */
export function getStringFlag(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags.get(name);
  if (typeof value === 'string') {
    return value;
  }
  return undefined;
}

/**
 * Get a flag value as boolean
 * @param args - Parsed arguments
 * @param name - Flag name
 * @returns Boolean value
 */
export function getBooleanFlag(args: ParsedArgs, name: string): boolean {
  const value = args.flags.get(name);
  return value === true || value === 'true';
}

/**
 * Get a flag value as number
 * @param args - Parsed arguments
 * @param name - Flag name
 * @returns Number value or undefined
 */
export function getNumberFlag(args: ParsedArgs, name: string): number | undefined {
  const value = args.flags.get(name);
  if (typeof value === 'string') {
    // Same conversion as validateArgs(), so a validated value is used unchanged
    const num = value.trim() === '' ? Number.NaN : Number(value);
    return Number.isFinite(num) ? num : undefined;
  }
  return undefined;
}

/**
 * Validate parsed arguments
 * @param args - Parsed arguments
 * @returns Validation errors (empty if valid)
 */
export function validateArgs(args: ParsedArgs): string[] {
  const errors: string[] = [];

  for (const flag of args.unknown ?? []) {
    errors.push(`Unknown option: ${flag}`);
  }

  for (const [name, def] of Object.entries(FLAG_DEFINITIONS)) {
    if (
      def.unsupported !== undefined &&
      (args.provided?.has(name) ?? args.flags.get(name) === true)
    ) {
      errors.push(def.unsupported);
    }
  }

  // Flags that need a value but were given none (e.g. "--duration" at the end)
  for (const [name, def] of Object.entries(FLAG_DEFINITIONS)) {
    if (def.takesValue && args.flags.get(name) === true) {
      errors.push(`Option --${name} requires a value`);
    }
  }

  // Scan command requires target
  if (args.command === 'scan' && !args.target) {
    errors.push('Target URL is required for scan command');
  }

  // A bare word such as "watch" is a mistyped command, not a host name
  let targetIsCommandTypo = false;
  if (args.command === 'scan' && args.target !== undefined && looksLikeCommandWord(args.target)) {
    targetIsCommandTypo = true;
    errors.push(
      `Unknown command: ${args.target} (commands: scan, detect, report, init, help, version). ` +
        `To scan a host named "${args.target}", write http://${args.target}`
    );
  }
  if (args.command === 'scan' && !targetIsCommandTypo && args.positional.length > 0) {
    errors.push(`Unexpected argument: ${args.positional.join(' ')} (scan takes a single URL)`);
  }

  if (args.command === 'report' && args.positional.length === 0) {
    errors.push('Input JSON report path is required for report command');
  }

  // Validate URL format
  if (args.target && !targetIsCommandTypo) {
    try {
      const url = new URL(normalizeTarget(args.target));
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        errors.push(`Invalid URL: ${args.target} (only http and https are supported)`);
      }
    } catch {
      errors.push(`Invalid URL: ${args.target}`);
    }
  }

  // Validate format choice (comma-separated list allowed: html,json)
  const format = getStringFlag(args, 'format');
  if (format !== undefined) {
    const formats = parseFormatList(format);
    const invalid = formats.filter((f) => !(REPORT_FORMATS as readonly string[]).includes(f));
    if (formats.length === 0 || invalid.length > 0) {
      errors.push(
        `Invalid format: ${format}. Must be one or more of: html, json, md, all (comma-separated)`
      );
    }
  }

  // Validate numeric flags
  const integerFlag = (name: string, min: number, max: number): number | undefined => {
    const raw = getStringFlag(args, name);
    if (raw === undefined) return undefined;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(
        `Invalid value for --${name}: ${raw}. Must be an integer between ${min} and ${max}`
      );
      return undefined;
    }
    return value;
  };

  integerFlag('port', 1, 65535);
  integerFlag('webui-port', 1, 65535);
  integerFlag('fps-threshold', 1, 240);
  const critical = integerFlag('threshold-critical', 1, Number.MAX_SAFE_INTEGER);
  const warning = integerFlag('threshold-warning', 1, Number.MAX_SAFE_INTEGER);
  if (critical !== undefined && warning !== undefined && critical <= warning) {
    errors.push('Critical threshold must be greater than warning threshold');
  }

  const duration = getStringFlag(args, 'duration');
  if (duration !== undefined) {
    const value = Number(duration);
    if (!Number.isFinite(value) || value <= 0) {
      errors.push(
        `Invalid value for --duration: ${duration}. Must be a positive number of seconds`
      );
    }
  }

  return errors;
}

/**
 * Whether a scan target is a bare word (no scheme, dot, colon or slash) that
 * is not `localhost`, e.g. a mistyped or unsupported command such as `watch`
 * @param target - Raw target argument
 * @returns true when the target cannot be a URL the user meant to scan
 */
function looksLikeCommandWord(target: string): boolean {
  return /^[a-z][a-z0-9_-]*$/i.test(target) && target.toLowerCase() !== 'localhost';
}

/**
 * Generate help text
 * @returns Help message
 */
export function getHelpText(): string {
  const lines: string[] = [
    '',
    'ReactCheck - Scan, diagnose, and fix React performance issues',
    '',
    'Usage:',
    '  react-check <url> [options]     Scan a React application',
    '  react-check scan <url>          Same as above',
    '  react-check detect [path]       Detect the React framework of a project',
    '  react-check report <file.json>  Re-generate reports from a JSON report',
    '  react-check init                Create default config file',
    '  react-check help                Show this help message',
    '  react-check version             Show version number',
    '',
    'Options:',
  ];

  // Group flags
  const groups: Record<string, string[]> = {
    General: ['help', 'version', 'verbose', 'config', 'json'],
    Mode: ['proxy', 'silent', 'headless', 'webui', 'webui-port'],
    Report: ['report', 'format', 'output', 'fix'],
    Thresholds: ['threshold-critical', 'threshold-warning', 'fps-threshold'],
    Network: ['port', 'duration'],
  };

  for (const [group, flagNames] of Object.entries(groups)) {
    lines.push('');
    lines.push(`  ${group}:`);

    for (const name of flagNames) {
      const def = FLAG_DEFINITIONS[name];
      if (!def) continue;

      let flagStr = `    --${name}`;
      if (def.short) {
        flagStr = `    -${def.short}, --${name}`;
      }
      if (def.takesValue) {
        flagStr += ' <value>';
      }

      const padding = Math.max(0, 35 - flagStr.length);
      let desc = def.description;
      if (def.default !== undefined && def.default !== false) {
        desc += ` (default: ${def.default})`;
      }
      if (def.choices) {
        desc += ` [${def.choices.join(', ')}]`;
      }

      lines.push(`${flagStr}${' '.repeat(padding)}${desc}`);
    }
  }

  lines.push('');
  lines.push('Examples:');
  lines.push('  react-check localhost:3000');
  lines.push('  react-check https://myapp.dev --report --format=html');
  lines.push('  react-check localhost:3000 --proxy --fix --verbose');
  lines.push(
    '  react-check localhost:3000 --silent --headless --duration 30 --format json --output ./ci-reports'
  );
  lines.push('  react-check detect ./my-app');
  lines.push('  react-check report ./ci-reports/reactcheck-report-123.json --format html,md');
  lines.push('');
  lines.push('Exit codes:');
  lines.push('  0  scan finished without critical issues');
  lines.push('  1  scan finished and found critical issues');
  lines.push('  2  invalid usage or the scan could not run');
  lines.push('');
  lines.push('Documentation: https://reactcheck.oxog.dev');
  lines.push('');

  return lines.join('\n');
}

/**
 * Normalize target URL
 * @param target - Raw target string
 * @returns Normalized URL
 */
export function normalizeTarget(target: string): string {
  // Add protocol if missing
  if (!target.includes('://')) {
    return `http://${target}`;
  }
  return target;
}

/**
 * Get flag definitions for external use
 * @returns Flag definitions
 */
export function getFlagDefinitions(): Record<string, ArgDef> {
  return { ...FLAG_DEFINITIONS };
}

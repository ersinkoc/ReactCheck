/**
 * Scan option merging, report format lists and puppeteer auto-install policy
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseScanOptions,
  mergeScanOptions,
  canAutoInstall,
  installPuppeteer,
} from '../../../../src/cli/commands/scan.js';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, validateArgs } from '../../../../src/cli/args.js';
import { getDefaultConfig } from '../../../../src/cli/config.js';

const fileConfig = (): ReturnType<typeof getDefaultConfig> => ({
  ...getDefaultConfig(),
  include: ['App*'],
  thresholds: { critical: 200, warning: 100, fps: 45 },
  report: { formats: ['md'], output: './from-config', includeSourceCode: false },
});

describe('mergeScanOptions (regression: config file values were always overridden by CLI defaults)', () => {
  it('uses config values when the flags were not given', () => {
    const args = parseArgs(['localhost:3000']);
    const merged = mergeScanOptions(parseScanOptions(args), fileConfig(), args.provided);
    expect(merged.thresholdCritical).toBe(200);
    expect(merged.thresholdWarning).toBe(100);
    expect(merged.fpsThreshold).toBe(45);
    expect(merged.output).toBe('./from-config');
    expect(merged.formats).toEqual(['md']);
    expect(merged.include).toEqual(['App*']);
  });

  it('lets explicit flags win over the config file', () => {
    const args = parseArgs([
      'localhost:3000',
      '--threshold-critical',
      '9',
      '--threshold-warning=3',
      '--output',
      'out',
      '--format',
      'json',
    ]);
    const merged = mergeScanOptions(parseScanOptions(args), fileConfig(), args.provided);
    expect(merged.thresholdCritical).toBe(9);
    expect(merged.thresholdWarning).toBe(3);
    expect(merged.output).toBe('out');
    expect(merged.formats).toEqual(['json']);
  });

  it('uses built-in defaults without a config file', () => {
    const args = parseArgs(['localhost:3000']);
    const merged = mergeScanOptions(parseScanOptions(args), getDefaultConfig(), args.provided);
    expect(merged.thresholdCritical).toBe(50);
    expect(merged.thresholdWarning).toBe(20);
  });
});

describe('report format lists', () => {
  it('accepts comma-separated formats as documented in the README', () => {
    const args = parseArgs(['localhost:3000', '--format', 'html,json']);
    expect(validateArgs(args)).toEqual([]);
    const options = parseScanOptions(args);
    expect(options.formats).toEqual(['html', 'json']);
    // --format implies --report
    expect(options.report).toBe(true);
  });

  it('expands "all" and rejects unknown formats', () => {
    expect(parseScanOptions(parseArgs(['x.dev', '--format=all'])).formats).toEqual([
      'html',
      'json',
      'md',
    ]);
    expect(validateArgs(parseArgs(['x.dev', '--format', 'html,pdf'])).join()).toContain(
      'Invalid format'
    );
  });

  it('does not enable reports unless asked', () => {
    expect(parseScanOptions(parseArgs(['x.dev'])).report).toBe(false);
    expect(parseScanOptions(parseArgs(['x.dev', '-o', 'dir'])).report).toBe(true);
  });

  it('parses fractional durations in seconds', () => {
    expect(parseScanOptions(parseArgs(['x.dev', '-d', '1.5'])).duration).toBe(1.5);
    expect(validateArgs(parseArgs(['x.dev', '-d', '0']))).toContain(
      'Invalid value for --duration: 0. Must be a positive number of seconds'
    );
    expect(validateArgs(parseArgs(['x.dev', '-d', 'soon'])).join()).toContain('--duration');
  });
});

describe('validateArgs for CI usage', () => {
  it('rejects unknown and value-less options instead of hanging', () => {
    expect(validateArgs(parseArgs(['x.dev', '--duraton', '5']))).toContain(
      'Unknown option: --duraton'
    );
    expect(validateArgs(parseArgs(['x.dev', '--duration']))).toContain(
      'Option --duration requires a value'
    );
    expect(validateArgs(parseArgs(['x.dev', '-sZ']))).toContain('Unknown option: -Z');
  });

  it('rejects non-http targets', () => {
    expect(validateArgs(parseArgs(['file:///etc/passwd'])).join()).toContain('only http and https');
  });

  it('recognises detect and report commands', () => {
    const detect = parseArgs(['detect', './app']);
    expect(detect.command).toBe('detect');
    expect(detect.positional).toEqual(['./app']);
    expect(detect.target).toBeUndefined();
    const report = parseArgs(['report', 'r.json', '--format', 'md']);
    expect(report.command).toBe('report');
    expect(validateArgs(report)).toEqual([]);
    expect(validateArgs(parseArgs(['report']))).toContain(
      'Input JSON report path is required for report command'
    );
  });
});

describe('canAutoInstall', () => {
  it('only auto-installs puppeteer in an interactive terminal outside CI', () => {
    expect(canAutoInstall({}, true)).toBe(true);
    expect(canAutoInstall({}, false)).toBe(false);
    expect(canAutoInstall({ CI: 'true' }, true)).toBe(false);
    expect(canAutoInstall({ CI: '1' }, true)).toBe(false);
    expect(canAutoInstall({ CI: 'false' }, true)).toBe(true);
    expect(canAutoInstall({ REACTCHECK_NO_INSTALL: '1' }, true)).toBe(false);
  });
});

describe('installPuppeteer (1.3.1: no restart loop)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  const setup = (availableAfterInstall: boolean, fail = false) => {
    const installDir = join(mkdtempSync(join(tmpdir(), 'rc-install-')), 'puppeteer');
    dirs.push(join(installDir, '..'));
    const run = vi.fn((command: string, cwd: string) => {
      if (fail) throw new Error('npm ERR! network');
      return { command, cwd };
    });
    const isAvailable = vi.fn(async () => availableAfterInstall);
    const lines: string[] = [];
    return {
      installDir,
      run,
      isAvailable,
      lines,
      deps: { installDir, run, isAvailable, print: (l: string) => lines.push(l) },
    };
  };

  it('installs once into its own directory and continues in-process when puppeteer loads', async () => {
    const t = setup(true);
    await expect(installPuppeteer(t.deps)).resolves.toBe(true);
    expect(t.run).toHaveBeenCalledTimes(1);
    expect(t.run.mock.calls[0]![0]).toMatch(/^npm install puppeteer/);
    expect(t.run.mock.calls[0]![1]).toBe(t.installDir);
    expect(existsSync(join(t.installDir, 'package.json'))).toBe(true);
    expect(JSON.parse(readFileSync(join(t.installDir, 'package.json'), 'utf8')).private).toBe(true);
  });

  it('gives up with instructions when puppeteer is still not loadable after one install', async () => {
    const t = setup(false);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(installPuppeteer(t.deps)).resolves.toBe(false);
    expect(t.run).toHaveBeenCalledTimes(1);
    expect(t.isAvailable).toHaveBeenCalledTimes(1);
    error.mockRestore();
    log.mockRestore();
  });

  it('reports a failed npm install', async () => {
    const t = setup(true, true);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(installPuppeteer(t.deps)).resolves.toBe(false);
    expect(t.isAvailable).not.toHaveBeenCalled();
    error.mockRestore();
    log.mockRestore();
  });
});

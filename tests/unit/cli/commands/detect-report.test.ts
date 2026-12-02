/**
 * detect and report commands (documented in the README; 1.2.0 treated "detect"
 * and "report" as URLs and launched a browser at http://detect)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from '../../../../src/cli/args.js';
import { runDetectCommand } from '../../../../src/cli/commands/detect.js';
import { runReportCommand } from '../../../../src/cli/commands/report.js';
import { generateJSONReport } from '../../../../src/report/json.js';
import type { SessionReport } from '../../../../src/types.js';

let dir: string;
let logs: string[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'reactcheck-cli-'));
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
    logs.push(a.join(' '));
  });
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    logs.push(a.join(' '));
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation((...a: unknown[]) => {
    logs.push(a.join(' '));
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe('react-check detect', () => {
  it('detects the framework of a project directory', async () => {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ dependencies: { next: '^14.2.0' } })
    );
    await mkdir(join(dir, 'app'));
    expect(await runDetectCommand(parseArgs(['detect', dir, '--json']))).toBe(0);
    const info = JSON.parse(logs.join('\n')) as { name: string; features: string[] };
    expect(info.name).toBe('next');
    expect(info.features).toEqual(expect.arrayContaining(['app-router', 'rsc']));
  });

  it('prints a readable summary and accepts a package.json path', async () => {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ devDependencies: { vite: '^5.0.0', '@vitejs/plugin-react': '^4.0.0' } })
    );
    expect(await runDetectCommand(parseArgs(['detect', join(dir, 'package.json')]))).toBe(0);
    expect(logs.join('\n')).toContain('vite');
  });

  it('fails with exit code 2 when package.json is not valid JSON', async () => {
    await writeFile(join(dir, 'package.json'), '{nope');
    expect(await runDetectCommand(parseArgs(['detect', dir]))).toBe(2);
  });

  it('prints features and the version when known', async () => {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ dependencies: { next: '14.1.0' } })
    );
    expect(await runDetectCommand(parseArgs(['detect', dir]))).toBe(0);
    expect(logs.join('\n')).toContain('next 14.1.0');
    expect(logs.join('\n')).toContain('rsc');
  });

  it('fails with exit code 2 when there is no package.json', async () => {
    expect(await runDetectCommand(parseArgs(['detect', join(dir, 'missing')]))).toBe(2);
  });
});

describe('react-check report', () => {
  const report: SessionReport = {
    version: '1.3.0',
    generated: '2026-11-30T00:00:00.000Z',
    session: {
      url: 'http://localhost:3000',
      duration: 1000,
      timestamp: '2026-11-30T00:00:00.000Z',
      id: 'scan_1',
    },
    summary: {
      totalComponents: 1,
      totalRenders: 3,
      criticalIssues: 0,
      warnings: 0,
      healthy: 1,
      avgFps: 60,
      minFps: 60,
      unnecessaryRenders: 0,
    },
    components: [
      {
        name: 'App',
        renders: 3,
        expectedRenders: 1,
        avgRenderTime: 1,
        maxRenderTime: 1,
        minRenderTime: 1,
        totalRenderTime: 3,
        unnecessary: 0,
        severity: 'healthy',
        chain: [],
        fixes: [],
        parent: null,
      },
    ],
    chains: [],
    timeline: [],
    framework: null,
    suggestions: [],
  } as unknown as SessionReport;

  it('regenerates HTML and Markdown from a JSON report', async () => {
    const input = join(dir, 'scan.json');
    await writeFile(input, generateJSONReport(report));
    const out = join(dir, 'out');
    expect(
      await runReportCommand(parseArgs(['report', input, '--format', 'html,md', '--output', out]))
    ).toBe(0);
    expect((await readdir(out)).sort()).toEqual(['scan.html', 'scan.md']);
    expect(await readFile(join(out, 'scan.md'), 'utf8')).toContain('App');
  });

  it('writes all formats by default and tolerates reports without optional collections', async () => {
    const input = join(dir, 'minimal.json');
    const minimal = { ...report } as Record<string, unknown>;
    delete minimal['chains'];
    delete minimal['suggestions'];
    delete minimal['timeline'];
    delete minimal['framework'];
    await writeFile(input, JSON.stringify(minimal));
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      expect(await runReportCommand(parseArgs(['report', input]))).toBe(0);
    } finally {
      process.chdir(cwd);
    }
    expect((await readdir(join(dir, 'reactcheck-reports'))).sort()).toEqual([
      'minimal.html',
      'minimal.json',
      'minimal.md',
    ]);
  });

  it('rejects missing, invalid JSON and non-report files with exit code 2', async () => {
    expect(await runReportCommand(parseArgs(['report', join(dir, 'nope.json')]))).toBe(2);
    await writeFile(join(dir, 'bad.json'), '{oops');
    expect(await runReportCommand(parseArgs(['report', join(dir, 'bad.json')]))).toBe(2);
    await writeFile(join(dir, 'other.json'), '{"a":1}');
    expect(await runReportCommand(parseArgs(['report', join(dir, 'other.json')]))).toBe(2);
    expect(await runReportCommand(parseArgs(['report']))).toBe(2);
  });
});

/**
 * findUp directory walking and component pattern matching
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findUp } from '../../../src/utils/fs.js';
import { matchComponentPattern } from '../../../src/utils/pattern.js';
import {
  loadInjectionScript,
  getInjectionScriptCandidates,
} from '../../../src/server/inject-script.js';
import { VERSION } from '../../../src/version.js';
import { readFileSync } from 'node:fs';

describe('findUp', () => {
  let dir: string | null = null;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('finds a file several directories up (regression: only checked start dir and its parent)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'reactcheck-findup-'));
    await writeFile(join(dir, '.reactcheckrc.json'), '{}');
    const deep = join(dir, 'a', 'b', 'c');
    await mkdir(deep, { recursive: true });
    expect(await findUp('.reactcheckrc.json', deep)).toBe(join(dir, '.reactcheckrc.json'));
  });

  it('returns null when nothing is found up to the filesystem root', async () => {
    dir = await mkdtemp(join(tmpdir(), 'reactcheck-findup-'));
    expect(await findUp(`definitely-missing-${Date.now()}.json`, dir)).toBeNull();
  });
});

describe('matchComponentPattern', () => {
  it('supports * and ? and treats everything else literally', () => {
    expect(matchComponentPattern('AppShell', 'App*')).toBe(true);
    expect(matchComponentPattern('List1', 'List?')).toBe(true);
    expect(matchComponentPattern('List12', 'List?')).toBe(false);
    expect(matchComponentPattern('Memo(Foo)', 'Memo(Foo)')).toBe(true);
    expect(matchComponentPattern('MemoXFooX', 'Memo.Foo.')).toBe(false);
    expect(matchComponentPattern('a+b', 'a+b')).toBe(true);
  });

  it('stays fast on pathological patterns', () => {
    const start = performance.now();
    expect(matchComponentPattern('a'.repeat(5000) + 'b', '*'.repeat(200) + 'c')).toBe(false);
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('loadInjectionScript', () => {
  it('rejects invalid ports before touching the file system', async () => {
    await expect(loadInjectionScript(70000)).rejects.toThrow(RangeError);
    await expect(loadInjectionScript(Number.NaN)).rejects.toThrow(RangeError);
  });

  it('looks for the bundle next to the module and in dist/', () => {
    const candidates = getInjectionScriptCandidates();
    expect(candidates.some((c) => c.endsWith(join('dist', 'browser-inject.global.js')))).toBe(true);
  });
});

describe('VERSION', () => {
  it('matches package.json', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')
    ) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});

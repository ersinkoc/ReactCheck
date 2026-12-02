/**
 * Puppeteer lookup outside the package's own node_modules (1.3.1: an `npx`
 * auto-install went to the cwd, where the package could never resolve it, and
 * the CLI restarted itself forever).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('puppeteer', () => {
  throw new Error("Cannot find package 'puppeteer'");
});

const { getPuppeteerInstallDir, loadPuppeteer } =
  await import('../../../src/server/puppeteer-loader.js');

describe('getPuppeteerInstallDir', () => {
  it('uses REACTCHECK_PUPPETEER_DIR, then the platform cache directory', () => {
    expect(getPuppeteerInstallDir({ REACTCHECK_PUPPETEER_DIR: '/x/y' }, 'linux', '/home/u')).toBe(
      '/x/y'
    );
    expect(getPuppeteerInstallDir({}, 'linux', '/home/u')).toBe(
      join('/home/u', '.cache', 'react-check', 'puppeteer')
    );
    expect(getPuppeteerInstallDir({ XDG_CACHE_HOME: '/c' }, 'darwin', '/home/u')).toBe(
      join('/c', 'react-check', 'puppeteer')
    );
    expect(getPuppeteerInstallDir({ LOCALAPPDATA: 'C:\\L' }, 'win32', 'C:\\U')).toBe(
      join('C:\\L', 'react-check', 'puppeteer')
    );
    expect(getPuppeteerInstallDir({}, 'win32', '/u')).toBe(
      join('/u', 'AppData', 'Local', 'react-check', 'puppeteer')
    );
  });
});

describe('loadPuppeteer', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  const fakeInstall = (body: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'rc-puppeteer-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'node_modules', 'puppeteer'), { recursive: true });
    writeFileSync(
      join(dir, 'node_modules', 'puppeteer', 'package.json'),
      '{"name":"puppeteer","main":"index.js"}'
    );
    writeFileSync(join(dir, 'node_modules', 'puppeteer', 'index.js'), body);
    return dir;
  };

  it('loads puppeteer from the install directory when the package cannot resolve it', async () => {
    const dir = fakeInstall('exports.default = { launch: async () => "launched" };');
    const puppeteer = await loadPuppeteer(dir);
    expect(puppeteer).not.toBeNull();
    await expect(puppeteer!.launch()).resolves.toBe('launched');
  });

  it('accepts CommonJS exports without a default', async () => {
    const dir = fakeInstall('exports.launch = async () => "cjs";');
    await expect((await loadPuppeteer(dir))!.launch()).resolves.toBe('cjs');
  });

  it('returns null when nothing usable is installed', async () => {
    expect(await loadPuppeteer(join(tmpdir(), 'rc-puppeteer-does-not-exist'))).toBeNull();
    expect(await loadPuppeteer(fakeInstall('module.exports = {};'))).toBeNull();
  });
});

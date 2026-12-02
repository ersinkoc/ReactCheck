/**
 * README "Configuration" example: the config file block is taken from README.md
 * itself, written to a temporary directory, found and loaded by the CLI's config
 * loader, and type-checked (checkJs, strict) against the package source, so its
 * JSDoc `ReactCheckConfig` annotation holds. Runs in the Node environment
 * (happy-dom cannot import a file from disk); readme-examples.test.ts covers the
 * other blocks and the drift guard.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { loadConfig, validateConfig } from '../../src/cli/config.js';

const readme = readFileSync(resolve(process.cwd(), 'README.md'), 'utf8');
const block = [...readme.matchAll(/```typescript\n([\s\S]*?)```/g)]
  .map((m) => m[1] as string)
  .find((b) => b.includes("import('@oxog/react-check').ReactCheckConfig"));

function typeCheck(file: string): string[] {
  const program = ts.createProgram([file], {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    strict: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    paths: { '@oxog/react-check': [resolve(process.cwd(), 'src/index.ts')] },
  });
  const source = program.getSourceFile(file);
  return [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
  ].map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('README: Configuration', () => {
  it('the config file block is found, loaded and valid', async () => {
    expect(block).toBeDefined();
    const dir = mkdtempSync(join(tmpdir(), 'reactcheck-readme-'));
    try {
      const file = join(dir, 'reactcheck.config.mjs');
      writeFileSync(file, block as string);

      // Found by the CLI's search, as `react-check` run in that directory would
      const loaded = await loadConfig(undefined, dir);
      expect(loaded.fromFile).toBe(true);
      expect(loaded.configPath).toBe(file);
      expect(validateConfig(loaded.config)).toEqual([]);
      expect(loaded.config).toMatchObject({
        include: [],
        exclude: ['DebugPanel'],
        thresholds: { critical: 50, warning: 20, fps: 30 },
        report: { formats: ['html', 'json'], output: './reactcheck-reports' },
        rules: { 'state-too-high': 'off' },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('the JSDoc ReactCheckConfig annotation type-checks (checkJs, strict)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'reactcheck-readme-'));
    try {
      const file = join(dir, 'reactcheck.config.mjs');
      writeFileSync(file, block as string);
      expect(typeCheck(file)).toEqual([]);

      // The annotation is not ignored: a wrong rule level is reported
      writeFileSync(
        file,
        (block as string).replace("'state-too-high': 'off'", "'state-too-high': 'never'")
      );
      expect(typeCheck(file).length).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

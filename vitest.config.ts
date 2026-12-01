import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'html', 'lcov', 'json'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.d.ts',
        'src/types/**/*.ts',
        'src/**/*.test.ts',
        // Browser/server/integration code is exercised by tests/unit/browser,
        // tests/unit/server and tests/unit/core/scanner.test.ts, but kept out of
        // the percentage so the thresholds stay comparable with earlier releases.
        'src/browser/**/*.ts', // Browser-only code, requires DOM environment
        'src/server/**/*.ts', // Server code, requires network/WebSocket
        'src/core/scanner.ts', // Integration layer
        'src/quick-scan.ts', // Needs Chrome (puppeteer)
        'src/cli/tui/**/*.ts', // TUI code, requires terminal I/O
        'src/cli/commands/scan.ts', // Integration layer, tested via e2e
        'src/webui/**/*.ts', // WebUI code, requires HTTP/WebSocket server
        'src/cli/interactive.ts', // Interactive wizard, requires terminal I/O
        'src/cli/index.ts', // CLI entry point, tested via e2e
        'src/index.ts', // Main entry with quickScan, tested via e2e
        'src/types.ts', // Type definitions only
        'scripts/**',
      ],
      thresholds: {
        lines: 98.5,
        branches: 83,
        functions: 98.5,
        statements: 98.5,
      },
      clean: true,
    },
    testTimeout: 10000,
    hookTimeout: 10000,
    teardownTimeout: 5000,
    pool: 'forks',
    // Test files run one at a time in a single worker (was poolOptions.forks.singleFork).
    maxWorkers: 1,
  },
});

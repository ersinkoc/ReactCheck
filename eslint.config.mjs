import { oxogConfig } from './eslint.base.mjs';

export default [
  // Browser globals: src/browser runs inside the scanned page (overlay, injector).
  ...oxogConfig({ project: ['./tsconfig.test.json'], browser: true }),
  {
    // Repo policy kept from the 1.x config: library code reports through the
    // logger; console output is explicit (one-line disables in the CLI).
    files: ['src/**/*.ts'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
    },
  },
];

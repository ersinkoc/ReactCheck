# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Event listeners (`Scanner`, `StatsCollector`, `ChainAnalyzer`, `FixSuggester`,
  `BrowserLauncher`, the servers): an error thrown by a listener was silently lost
  when nothing listened to `'error'`, and an error thrown by the `'error'` listener
  itself escaped from the emitting code and was then lost as well. Both are now logged
  with `console.error` (`[ReactCheck] Error in "render" listener:`). A promise
  returned by a listener that rejects is handled like a thrown error instead of
  becoming an unhandled rejection. Calling `emit('error', ...)` yourself still throws
  the error of a throwing `'error'` listener.

## [1.4.5] - 2026-12-04

### Fixed

- The CLI accepted flags named after `Object.prototype` members (`--toString`,
  `--constructor`, `--__proto__`, `--hasOwnProperty`) as known options, so
  `validateArgs()` did not report them as `Unknown option`. Only the documented flags
  are accepted now.

## [1.4.4] - 2026-12-04

### Fixed

- `formatDuration()` rounded the seconds after splitting off the minutes, so
  durations that round up to the next unit were shown as `1m 60s` (119.5 s),
  `59m 60s`, `60.0s` (59.96 s) or `1000ms` (999.6 ms) in the report Duration
  line, the CLI summary and the TUI. They now read `2m`, `1h`, `1m` and `1.0s`.
- A threshold passed as `undefined` to `new Scanner({ thresholds })`,
  `new StatsCollector()` or `setThresholds()` (for example a wrapper forwarding its
  own optional setting) replaced the default, so no component ever became
  `critical` and FPS drops were never reported. Such entries now keep the default
  (or, for `setThresholds()`, the current value).
- `waitFor(event, Infinity)` rejected with a timeout after about 1 ms, as did any
  timeout above 2^31-1 ms, because `setTimeout` cannot hold such delays. An
  `Infinity` timeout now means no timeout, and longer finite timeouts are waited
  out in full.

## [1.4.3] - 2026-12-03

### Fixed

- `BrowserLauncher.close()` called while `launch()` was still starting
  Chromium did nothing, so the browser `launch()` then received stayed open and
  `isOpen()` reported `true`. That browser is now closed and `launch()` rejects
  with "Browser was closed while launching".
- `ProxyServer.stop()` called while `start()` was loading the injection script
  did not stop it: `start()` began listening afterwards and the port stayed
  open. `start()` now rejects instead.
- `ProxyServer.start()` and `WebSocketServer.start()` never settled when
  `stop()` closed the server before it was listening; they now reject.

## [1.4.2] - 2026-12-02

### Documentation

- README examples are now tested (`tests/readme/`): the Scanner, ChainAnalyzer, FixSuggester and `installReactCheck` examples run with their output checked, the `BrowserScanner` example runs against real React 18 in happy-dom, the configuration file is loaded from the README text by the CLI's config loader and type-checked with `checkJs`, and the `quickScan` and proxy examples are type-checked. A drift guard fails when the README changes without the test. All examples behaved as documented; no README change was needed.

## [1.4.1] - 2026-12-02

### Fixed

- `BrowserScanner` reported every render twice (three times after a second
  restart, and so on) when it was stopped and started again on a page without
  the React DevTools hook: `start()` wrapped the hook the scanner had installed
  itself. A restart now reuses that hook.
- A JavaScript config file given by a relative path (`--config
  reactcheck.config.js`) or located in a directory whose name contains `#` or
  `%` was not loaded: the scan warned and continued with the default settings.
  The config path is now converted to a proper `file:` URL.
- `react-check report <file.json> --format html` copied the report version,
  component and suggestion severities and numeric fields from the JSON file
  into the HTML report without escaping them, so an edited JSON report could
  put markup or script into the generated page. All values are now escaped.
- Numeric options accepted by validation were then read differently by the scan:
  `--port 0x0C1B` listened on a random port and `--threshold-critical 1e2` used 1
  instead of 100. The scan now uses exactly the value that was validated.
- A config file's `extends` inherited almost nothing: the built-in defaults were
  applied to the config file before the base config was merged in, so they
  overrode the base's thresholds, report settings, `include` and `exclude`
  (only `rules` came through). The order is now defaults, then the extended
  config, then the config file itself.
- With `--duration`, pressing q or Ctrl+C in the terminal UI did nothing until
  the duration was over. It now ends the scan right away; cleanup, the summary
  and the requested reports run as usual.
- The Markdown report inserted component names from the scanned page as they
  were: a `|` in a `displayName` split the table row, and backticks, brackets,
  emphasis markers and HTML were interpreted by Markdown viewers. Names and the
  texts that contain them are now escaped, and code blocks use a fence longer
  than any backtick run inside them.

## [1.4.0] - 2026-12-02

### Added

- `typesVersions` for TypeScript projects with `moduleResolution: "node"`
  (node10), which ignores `exports`: `@oxog/react-check/scanner`, `/chain`,
  `/fix` and `/detect` now resolve to their type declarations there.
- `"sideEffects": false`, so bundlers can drop unused exports of the library
  entries (the CLI and the browser injection script are not imported by them).

### Changed

- `engines.node` is written as `>=18` (was `>=18.0.0`; same range).
- Tooling: adopted oxog-standard (ESLint 10 with typescript-eslint type-checked
  rules, TypeScript 5.9, tsup 8.5, publint and Are The Types Wrong in
  `test:package`, managed CI and tag-triggered npm Trusted Publishing). Lint
  fixes in the sources are type-only (`import()` type annotations became
  `import type`); the declarations name `Socket` from `node:net` directly
  instead of through a namespace import, and the built JavaScript is unchanged.

## [1.3.2] - 2026-12-01

### Fixed

- `BrowserLauncher` re-emitted whatever a page threw (`throw 'boom'`) as its `error`
  event, although that event is typed as `Error`. Values that are not `Error`s are now
  wrapped in one (`new Error(String(value))`).

### Changed

- Development dependency: puppeteer 23 → 25 (types and the package smoke test). The
  optional peer dependency range (`puppeteer >=21`) is unchanged.

## [1.3.1] - 2026-12-01

### Fixed

- **Render chains were never detected in real scans.** The browser script did not send each
  component's parent, so `report.chains` was always empty, the TUI chain view (`c`) and the
  WebUI chains panel stayed blank and the `state-too-high` rule never fired. Renders now carry
  `parent` (new optional `RenderInfo.parent`), which `Scanner.addRender()` uses when no parent
  argument is given; reports also list each component's parent. Mount renders are no longer
  counted as state changes, so `state-too-high` only fires for components whose state changed.
- **Automatic Puppeteer install looped forever under `npx`.** The CLI installed Puppeteer into
  the current directory, where an `npx`-run ReactCheck cannot resolve it, and restarted itself
  again and again. Puppeteer is now installed once into ReactCheck's own directory
  (`~/.cache/react-check/puppeteer`, `%LOCALAPPDATA%\react-check\puppeteer` on Windows, or
  `$REACTCHECK_PUPPETEER_DIR`) and loaded from there in the same process. The CLI never
  restarts; if Puppeteer still cannot be loaded it exits with code 2 and explains how to install
  it. The check now runs before the TUI starts, so the messages stay visible, and scan errors
  are no longer hidden after the TUI closes.
- **TypeScript users without Puppeteer got TS2307.** `dist/index.d.ts` imported `puppeteer`
  types although Puppeteer is an optional peer. `BrowserLauncher.getPage()` / `getBrowser()` now
  return the structural `PuppeteerPageLike` / `PuppeteerBrowserLike` types (both exported); pass
  Puppeteer's type for the full API: `getPage<import('puppeteer').Page>()`.
- **Fix suggestions went stale.** A suggestion kept the numbers and severity from the moment it
  was created (e.g. "9 unnecessary renders out of 10, warning" for a component that ended at
  100 renders, critical). `getSuggestions()`, `getComponentSuggestions()`, `export()`, CLI
  reports, `--fix` output and `quickScan()` reports now regenerate them from the current stats.
- `--tui` / `-t` and `--watch` / `-w` were accepted and silently ignored. They are removed from
  the help and rejected with an explanation (the TUI starts automatically in an interactive
  terminal; without `--duration` a scan already runs until you quit).
- An unknown command word was scanned as a host name (`react-check watch http://x` scanned
  `http://watch`). Unknown commands and extra arguments are rejected with exit code 2.
- The CLI always logged `React detected: unknown` because the script is injected before React
  loads. The version is detected once React registers with the DevTools hook.
- The in-page overlay coloured renders with fixed 20/50 thresholds. It now uses the scan's
  `--threshold-warning` / `--threshold-critical` (or `quickScan` thresholds), with the same
  "at or above" meaning as the reports.
- `react-check detect` reported the Vite `ssr` feature for every project with a
  `vite.config.*`. It now needs real evidence: `vite build --ssr`, an `ssr` option in the Vite
  config, an `entry-server` module, or `vike` / `vite-plugin-ssr`.
- The CLI banner box was misaligned.
- README: removed `scanner.getReport()` and `ChainAnalyzer.getChains()` (they never existed),
  the WebUI overlay toggle button, "WebUI alongside TUI" and the `--tui` / `--watch` flags.

## [1.3.0] - 2026-11-30

### Fixed

- **Importing the package crashed in Node.js.** `import`/`require('@oxog/react-check')` threw
  `ReferenceError: window is not defined` in 1.2.0 (ESM and CommonJS) because the browser
  injection script, including its self-installing IIFE, was bundled into the main entry. The
  entry is now side-effect free and safe for Node.js, SSR and test runners; the IIFE only lives
  in `dist/browser-inject.global.js`.
- **Render counts were wrong.** Every commit was processed twice (the injected hook and
  `BrowserScanner.start()` both forwarded it) and the whole fiber tree was walked each time, so
  every mounted component was reported as rendering on every commit (e.g. a memoized child that
  rendered once was reported 61 times and flagged critical). Only fibers that actually rendered
  are counted now (React's `PerformedWork` flag, untouched subtrees skipped), `React.memo`
  wrappers are not double counted, and "unnecessary" renders are judged against the previous
  committed fiber instead of stale state. Works with development and production React builds.
- `quickScan()` never worked: it launched the browser without the ReactCheck script and always
  failed with `REACT_NOT_FOUND`. It now runs the same pipeline as the CLI (internal WebSocket
  server on a free port, injected script, scanner) and returns a real report.
- `--proxy` mode printed a `<script>` URL that nothing served. The CLI now starts the proxy on
  `--port + 1`, which serves the real browser script and injects it at the start of `<head>`.
  `ProxyServer` also served a stub instead of the scanner, injected after `</body>` (too late
  for React) and forwarded `Transfer-Encoding: chunked` together with `Content-Length`, which
  produced invalid HTTP responses for chunked upstream pages.
- Config file values (`thresholds`, `report.output`, `report.formats`) were always overridden
  by the CLI's built-in defaults. Precedence is now: command-line flag > config file > default.
  Config `include`/`exclude` and `rules` are applied too.
- Config file lookup (`findUp`) only checked the current directory and its parent; it now
  walks up to the filesystem root.
- `react-check detect` and `react-check report` (documented in the README) did not exist: the
  words were treated as URLs and a browser was launched at `http://detect`. Both commands are
  implemented.
- `--format html,json` (documented) was rejected; comma-separated formats are accepted.
- Unknown options and options missing a value were silently ignored (`--duraton 30` scanned
  forever in CI); they now exit with code 2. Non-http(s) targets are rejected.
- `--version` printed 1.1.6 and reports were stamped `1.1.6`; the exported `VERSION` was
  `1.0.0`. All now come from one constant that a test keeps equal to `package.json`.
- "Avg FPS" was renders per second (e.g. 232). FPS is now measured in the page with
  `requestAnimationFrame`; `Scanner.recordFps()` accepts external samples.
- `createScanner({ include, exclude })` ignored both options.
- Framework detection: `rsc` was reported for every Next.js version (and `^9.5.0` was parsed
  as 95), Gatsby 4 was reported as `v5`, and `middleware.js` / `vite.config.js` were never
  detected (`Promise || Promise`).
- Render chains were missed at random when two renders 1 ms apart straddled a 16 ms bucket.
- Browser cleanup: `ReactCheckInjector.destroy()` reconnected right after closing the socket,
  left the DevTools hook wrapped and timers running; `Overlay.destroy()` left document
  listeners behind and a pending init retry could re-create the overlay; `BrowserScanner.stop()`
  kept processing commits when it had installed its own hook and restored a bound copy of the
  original hook function. The offline message queue is now bounded.
- Very wide component trees (100k siblings) overflowed the stack; traversal is iterative.
- Component names and chain triggers were inserted into the overlay HTML unescaped.
- The WebSocket server buffered frames of any announced size; frames over 16 MiB now close
  the connection. Handler exceptions are no longer hidden by the JSON parse `try`.
- `Scanner` timers no longer keep a Node.js process alive.
- `EventEmitter<T>` rejected plain `interface` event maps (index signature required).
- `FiberType` rejected class components; `ReactDevToolsHook` lacked the optional React hooks;
  `RuleOptions` only allowed three rule ids that did not exist.
- A leftover debug `console.log` ("Overlay check") was printed during every scan.

### Added

- `react-check detect [path] [--json]` and `react-check report <file.json>` commands.
- Exit codes are documented: `0` clean, `1` critical issues found, `2` usage or runtime error.
- `quickScan` options `thresholds`, `include`, `exclude`, `port`, `browserArgs`.
- `installReactCheck(window)`, `loadInjectionScript(port)`, `matchComponentPattern()` and
  `Scanner.recordFps()` / `isComponentIncluded()` exports; `WebSocketServer` and
  `ProxyServer` accept port `0` and report the real port.
- `"./package.json"` export.

### Changed

- Puppeteer is only auto-installed in an interactive terminal outside CI. In CI, without a
  TTY, or with `REACTCHECK_NO_INSTALL=1` the scan exits with code 2 and explains what to
  install. Missing `browser-inject.global.js` is now an error instead of a silent no-op script.
- Shared code is split into chunks, so `@oxog/react-check` and its subpath entries
  (`/scanner`, `/chain`, `/fix`, `/detect`) share one copy of each class (`instanceof` works
  across entries).
- `--output` or `--format` imply `--report`.
- `BrowserLauncher`/`ProxyServer` no longer print debug-level logs.
- Fix-suggestion rule ids in generated configs are the real ones
  (`unnecessary-rerenders-memo`, `function-prop-stability`, ...).
- Tooling: lint covers `src` and `tests` with zero warnings, tests are type-checked, coverage
  thresholds are enforced, `npm run test:package` verifies the packed archive (ESM, CJS,
  NodeNext types, CLI bins, and an end-to-end scan when Chrome is available), CI runs on
  Node 18–24 and publishing is a manual workflow.

## [1.2.0] - 2025-12-31

### Added

- WebUI mode now automatically shows visible browser window for user interaction
- Improved headless mode prompt with clearer default (No = visible browser)

### Changed

- WebUI mode skips headless browser question (always shows browser for interaction)
- Default headless answer changed from Yes to No for better user experience
- Updated homepage URL to reactcheck.oxog.dev
- Reorganized documentation files into /docs folder

### Fixed

- Fixed browser window not appearing in WebUI mode due to default headless=true
- Memory leak from excessive WebSocket broadcasts (throttled to 500ms intervals)
- Render event flooding (limited to max 10 broadcasts per second)
- Overlay initialization infinite loop (added max 10 retries)

## [1.1.6] - 2025-12-31

### Fixed

- Improved React DevTools hook integration for better render detection
- Fixed overlay initialization timing issues

## [1.1.5] - 2025-12-31

### Fixed

- Fixed port conflict on puppeteer auto-install restart: WebSocket server now properly stops before process restart

## [1.1.4] - 2025-12-31

### Fixed

- Fixed puppeteer auto-install: Process now restarts after installation to pick up newly installed module (ESM import cache issue)

## [1.1.3] - 2025-12-31

### Added

- Automatic puppeteer installation: If puppeteer is not installed, ReactCheck will automatically install it on first run

### Fixed

- Removed debug console.log statements from production build

## [1.1.2] - 2025-12-31

### Fixed

- SSL/HTTPS support: Browser now ignores certificate errors for self-signed certs
- Improved scan stability: Better signal handling for Windows and non-TTY environments
- TUI now properly detects TTY availability and falls back gracefully
- Added automatic retry (3 attempts) when target app is not ready
- Better error messages for common issues (connection refused, port in use)

## [1.1.1] - 2025-12-31

### Added

- Comprehensive documentation for TUI keyboard shortcuts
- Browser overlay documentation with toggle instructions
- Website documentation updates for WebUI and overlay features

## [1.1.0] - 2025-12-31

### Added

- **WebUI Dashboard**: Real-time web-based dashboard for monitoring React performance
  - Live updating summary cards (components, renders, FPS, issues)
  - Sortable/filterable component list with severity indicators
  - Real-time render events stream
  - Render chain visualization
  - WebSocket-based live updates
  - Auto-opens in default browser
  - `--webui` flag to enable dashboard
  - `--webui-port` option for custom port (default: 3099)

- **Browser Overlay Enhancements**: Visual feedback for component renders
  - Flash effect with colored background on each render
  - Pulsing border highlight shows render boundaries
  - Render badges showing component name and count
  - Severity-based colors (critical=red, warning=yellow, healthy=green)
  - Toggle overlay on/off with `o` key in TUI
  - Console access via `__REACTCHECK__.toggleOverlay()`

- **TUI Keyboard Shortcuts**:
  - `o` - Toggle browser overlay on/off
  - `j/k` or arrows - Navigate component list
  - `Enter` - View component details
  - `f` - Show fix suggestions
  - `c` - Show render chain view
  - `r` - Generate report
  - `p` - Pause/resume scanning
  - `q` - Quit

- **Demo Scripts**: Added npm scripts for running demo React app
  - `npm run demo` - Install and start demo app
  - `npm run demo:dev` - Start demo development server
  - `npm run demo:scan` - Build and scan demo app with TUI
  - `npm run demo:scan:webui` - Build and scan demo app with WebUI

### Fixed

- TUI now correctly displays real-time data via data provider pattern
- Force full screen redraws for proper TUI updates

## [1.0.2] - 2025-12-30

### Fixed

- Install React DevTools hook before React loads for proper detection

## [1.0.1] - 2025-12-30

### Fixed

- Check listener count before emitting specific key events

## [1.0.0] - 2025-12-30

### Added

- Initial release
- Real-time render detection via React DevTools hook
- Render chain analysis for cascade effect detection
- Fix suggestions (memo, useMemo, useCallback, context splitting)
- Multiple report formats (HTML, JSON, Markdown)
- Framework detection (Next.js, Remix, Vite, CRA, Gatsby)
- Interactive TUI for terminal-based monitoring
- Browser overlay for visual component statistics
- Zero-dependency core functionality
- CLI commands: scan, report, detect

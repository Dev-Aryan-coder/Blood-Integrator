'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { scanProject, detectToolchain } = require('../lib/scan.cjs');
const { formatReport } = require('../lib/report.cjs');

const CLI = path.resolve(__dirname, '..', 'bin', 'bloody-code.cjs');

function makeTempProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('empty directory returns empty verdict with zero files scanned', () => {
  const dir = makeTempProject({});
  try {
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'empty');
    assert.equal(res.stats.filesScanned, 0);
    assert.deepEqual(res.stacks, []);
    assert.deepEqual(res.databases, []);
    assert.equal(res.warnings.length, 0);
  } finally {
    cleanup(dir);
  }
});

test('React + Spring Boot + MySQL + PostgreSQL app with no hot paths returns skip verdict', () => {
  const dir = makeTempProject({
    'frontend/package.json': JSON.stringify({
      dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
      devDependencies: { typescript: '^5.0.0', vitest: '^3.0.0' },
    }),
    'frontend/src/App.tsx': 'export function App() { return null; }',
    'backend/pom.xml': '<project><dependencies><dependency>spring-boot-starter-data-jpa</dependency><dependency>mysql-connector-j</dependency></dependencies></project>',
    'backend/src/main/java/App.java': 'public class App {}',
    'docker-compose.yml': 'services:\n  db:\n    image: postgres:16\n',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'skip');
    assert.ok(res.stacks.includes('React'));
    assert.ok(res.stacks.includes('TypeScript'));
    assert.ok(res.stacks.includes('Spring Boot'));
    assert.ok(res.databases.includes('MySQL'));
    assert.ok(res.databases.includes('PostgreSQL'));
    assert.ok(res.skipTests.some((s) => s.includes('React')));
    assert.ok(res.skipTests.some((s) => s.includes('Spring Boot')));
    assert.ok(res.skipTests.some((s) => s.includes('MySQL / PostgreSQL')));
    const text = formatReport(res);
    assert.match(text, /VERDICT \[SKIP\]/);
    assert.match(text, /Skip Blood here/);
  } finally {
    cleanup(dir);
  }
});

test('separates auth/payment risk areas from hot-path and spec candidates', () => {
  const dir = makeTempProject({
    'package.json': JSON.stringify({ dependencies: { express: '^5.0.0', pg: '^8.0.0' } }),
    'src/parser/csvParser.ts': 'export function parseCsv() {}',
    'src/booking/slotState.java': 'public class SlotState {}',
    'src/auth/jwtParser.ts': 'export function verifyJwt() {}',
    'src/payments/billing.ts': 'export function charge() {}',
    'src/parser/csvParser.test.ts': 'test("csv", () => {});',
    'src/booking/SlotStateTest.java': 'class SlotStateTest {}',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'maybe');
    assert.deepEqual(res.candidates.hotPaths.items, ['src/parser/csvParser.ts']);
    assert.deepEqual(res.candidates.specCandidates.items, ['src/booking/slotState.java']);
    assert.deepEqual(res.doNotUseBlood.items, ['src/auth/jwtParser.ts', 'src/payments/billing.ts']);
    assert.equal(res.candidates.hotPaths.total, 1);
    assert.equal(res.candidates.specCandidates.total, 1);
  } finally {
    cleanup(dir);
  }
});

test('detects existing Blood projects and advises using upstream Blood skill', () => {
  const dir = makeTempProject({
    'package.blood': 'name: demo\n',
    'main.blood': 'pub fn main() -> u8 { 0 }\n',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'already-blood');
    assert.ok(res.stacks.includes('Blood'));
    assert.match(res.verdict.summary, /skills\/blood\/SKILL\.md/);
  } finally {
    cleanup(dir);
  }
});

test('ignores node_modules, .git, target, and dist folders', () => {
  const dir = makeTempProject({
    'src/index.js': 'console.log("ok");',
    'node_modules/evil/csvParser.js': 'x',
    '.git/config': 'x',
    'target/auth/login.java': 'x',
    'dist/payment/stripe.js': 'x',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.stats.filesScanned, 1);
    assert.equal(res.candidates.hotPaths.total, 0);
    assert.equal(res.doNotUseBlood.total, 0);
    assert.equal(res.verdict.code, 'skip');
  } finally {
    cleanup(dir);
  }
});

test('does not flag ordinary index.js, search.tsx, target.js, or json.ts as hot-path candidates', () => {
  const dir = makeTempProject({
    'src/index.js': 'export default 1;',
    'src/pages/search.tsx': 'export function SearchPage() { return null; }',
    'src/utils/json.ts': 'export const fmt = (v) => JSON.stringify(v);',
    'src/target.js': 'export const t = 1;',
    'src/parsed.js': 'export const p = 1;',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.candidates.hotPaths.total, 0);
    assert.equal(res.verdict.code, 'skip');
  } finally {
    cleanup(dir);
  }
});

test('handles invalid package.json gracefully with a warning', () => {
  const dir = makeTempProject({
    'package.json': '{ broken json ',
    'src/app.js': 'export const x = 1;',
  });
  try {
    const res = scanProject(dir);
    assert.equal(res.stats.filesScanned, 2);
    assert.ok(res.warnings.some((w) => w.includes('Invalid JSON in package.json')));
  } finally {
    cleanup(dir);
  }
});

test('respects maxFiles scan cap and reports truncation', () => {
  const files = {};
  for (let i = 0; i < 6; i += 1) files[`src/file${i}.js`] = 'export default 1;';
  const dir = makeTempProject(files);
  try {
    const res = scanProject(dir, { limits: { maxFiles: 3 } });
    assert.equal(res.stats.filesScanned, 3);
    assert.equal(res.stats.truncated, true);
    assert.ok(res.warnings.some((w) => w.includes('maxFiles=3')));
  } finally {
    cleanup(dir);
  }
});

test('detects existing coding-agent config files and directories', () => {
  const dir = makeTempProject({
    'AGENTS.md': '# rules',
    'CLAUDE.md': '# rules',
    '.agents/rules/a.md': '# rule',
    '.cursor/rules/b.mdc': '# rule',
    'opencode.json': '{}',
  });
  try {
    const res = scanProject(dir);
    assert.deepEqual(res.agentConfigs, [
      'AGENTS.md',
      'CLAUDE.md',
      '.agents/',
      '.cursor/rules/',
      'opencode.json',
    ]);
  } finally {
    cleanup(dir);
  }
});

test('throws clear errors for missing path or file path', () => {
  const dir = makeTempProject({ 'a.txt': 'hi' });
  try {
    assert.throws(() => scanProject(path.join(dir, 'does-not-exist')), /Path not found/);
    assert.throws(() => scanProject(path.join(dir, 'a.txt')), /not a directory/);
  } finally {
    cleanup(dir);
  }
});

test('detectToolchain distinguishes missing, incomplete, ready, and Windows experimental states', () => {
  const winMissingWsl = detectToolchain({
    platform: 'win32',
    probeTool: (name) => ({ found: name === 'wsl', path: null, version: null }),
  });
  assert.equal(winMissingWsl.status, 'missing');
  assert.match(winMissingWsl.note, /WSL/);

  const winIncomplete = detectToolchain({
    platform: 'win32',
    probeTool: (name) => ({ found: name === 'blood', path: 'C:/blood.exe', version: 'blood 0.0.30' }),
  });
  assert.equal(winIncomplete.status, 'incomplete');

  const winReady = detectToolchain({
    platform: 'win32',
    probeTool: (name) => ({
      found: ['blood', 'clang', 'lld-link'].includes(name),
      path: name,
      version: name === 'blood' ? 'blood 0.0.30' : null,
    }),
  });
  assert.equal(winReady.status, 'ready-experimental');

  const linuxReady = detectToolchain({
    platform: 'linux',
    probeTool: (name) => ({
      found: ['blood', 'clang'].includes(name),
      path: `/usr/bin/${name}`,
      version: name === 'blood' ? 'blood 0.0.30' : null,
    }),
  });
  assert.equal(linuxReady.status, 'ready');
});

test('CLI handles --check --json, --help, --version, unknown flag, and missing dir without modifying target', () => {
  const dir = makeTempProject({
    'pyproject.toml': '[project]\ndependencies = ["fastapi", "psycopg2", "pytest"]\n',
    'src/log_scanner.py': 'def scan(): pass\n',
  });
  const before = fs.readFileSync(path.join(dir, 'src/log_scanner.py'), 'utf8');
  try {
    const jsonRun = spawnSync(process.execPath, [CLI, '--check', dir, '--json'], { encoding: 'utf8' });
    assert.equal(jsonRun.status, 0);
    const parsed = JSON.parse(jsonRun.stdout);
    assert.equal(parsed.verdict.code, 'maybe');
    assert.ok(parsed.stacks.includes('Python'));
    assert.ok(parsed.databases.includes('PostgreSQL'));
    assert.deepEqual(parsed.candidates.hotPaths.items, ['src/log_scanner.py']);

    const helpRun = spawnSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
    assert.equal(helpRun.status, 0);
    assert.match(helpRun.stdout, /Usage:/);

    const verRun = spawnSync(process.execPath, [CLI, '--version'], { encoding: 'utf8' });
    assert.equal(verRun.status, 0);
    assert.equal(verRun.stdout.trim(), '0.1.0');

    const badFlag = spawnSync(process.execPath, [CLI, '--nope'], { encoding: 'utf8' });
    assert.equal(badFlag.status, 2);

    const badDir = spawnSync(process.execPath, [CLI, '--check', path.join(dir, 'missing')], { encoding: 'utf8' });
    assert.equal(badDir.status, 1);

    const after = fs.readFileSync(path.join(dir, 'src/log_scanner.py'), 'utf8');
    assert.equal(after, before);
  } finally {
    cleanup(dir);
  }
});

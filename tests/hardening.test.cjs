'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const { scanProject } = require('../lib/scan.cjs');
const { manageRules, resolveAgentList } = require('../lib/install.cjs');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'bloody-code.cjs');
const NODE_CALLER = pathToFileURL(path.join(ROOT, 'templates', 'sidecar-cli', 'call-sidecar.mjs')).href;
const PY_CALLER_DIR = path.join(ROOT, 'templates', 'sidecar-cli');
const JAVA_CALLER = path.join(ROOT, 'templates', 'sidecar-cli', 'SidecarCaller.java');

function makeTempDir(files = {}, prefix = 'bloody-code-harden-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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

test('ignores test-prefix files like test-video.cjs and test_parser.py', () => {
  const dir = makeTempDir({
    'test-video.cjs': 'test("v", () => {});',
    'test_parser.py': 'def test_parse(): pass',
    'src/csv_parser.py': 'def parse(): pass',
  });
  try {
    const res = scanProject(dir);
    assert.deepEqual(res.candidates.hotPaths.items, ['src/csv_parser.py']);
  } finally {
    cleanup(dir);
  }
});

test('handles target directories containing spaces and special punctuation', () => {
  const dir = makeTempDir({ 'AGENTS.md': '# Existing\n', 'src/app.js': 'export const a = 1;' }, 'bloody code (space) ');
  try {
    const scan = scanProject(dir);
    assert.equal(scan.stats.filesScanned, 2);
    const inst = manageRules(dir, { mode: 'install' });
    assert.equal(inst.actions[0].status, 'append');
    const rem = manageRules(dir, { mode: 'remove' });
    assert.equal(rem.actions.find((a) => a.agent === 'agents').status, 'remove');
    assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), '# Existing\n');
  } finally {
    cleanup(dir);
  }
});

test('Node and Python sidecar callers reject non-positive timeout and maxBytes', async (t) => {
  const { runSidecar } = await import(NODE_CALLER);
  await assert.rejects(() => runSidecar(process.execPath, [], { timeoutMs: 0 }), /positive/);
  await assert.rejects(() => runSidecar(process.execPath, [], { timeoutMs: -5 }), /positive/);
  await assert.rejects(() => runSidecar(process.execPath, [], { maxBytes: 0 }), /positive/);

  const pyCheck = spawnSync('python', ['--version'], { encoding: 'utf8' });
  if (pyCheck.status !== 0) {
    t.skip('python not available');
    return;
  }
  const py = [
    'import sys',
    `sys.path.insert(0, ${JSON.stringify(PY_CALLER_DIR)})`,
    'from call_sidecar import run_sidecar',
    'for kw in [{"timeout_s": 0}, {"timeout_s": -1}, {"max_bytes": 0}]:',
    '  try:',
    '    run_sidecar("x", **kw)',
    '    raise AssertionError(str(kw) + " accepted")',
    '  except ValueError:',
    '    pass',
    'print("ok")',
  ].join('\n');
  const res = spawnSync('python', ['-c', py], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.trim(), 'ok');
});

test('Java SidecarCaller streams 128 KB stdin/stdout without deadlock and validates bounds', (t) => {
  const jc = spawnSync('javac', ['-version'], { encoding: 'utf8' });
  if (jc.status !== 0) {
    t.skip('javac not available');
    return;
  }
  const dir = makeTempDir();
  try {
    const driver = path.join(dir, 'Driver.java');
    const echo = path.join(dir, 'echo.cjs');
    fs.writeFileSync(echo, 'process.stdin.pipe(process.stdout);');
    fs.writeFileSync(driver, [
      'import java.util.List;',
      'public class Driver {',
      '  public static void main(String[] args) throws Exception {',
      '    try { SidecarCaller.run(args[0], List.of(), "", 0, 100); throw new AssertionError("accepted 0 timeout"); } catch (IllegalArgumentException expected) {}',
      '    String big = "A".repeat(131072);',
      '    String out = SidecarCaller.run(args[0], List.of(args[1]), big, 5000, 262144);',
      '    if (out.length() != big.length()) throw new AssertionError("len=" + out.length());',
      '    System.out.print("java-big-ok");',
      '  }',
      '}',
    ].join('\n'));
    const compile = spawnSync('javac', ['-d', dir, JAVA_CALLER, driver], { encoding: 'utf8' });
    assert.equal(compile.status, 0, compile.stderr);
    const run = spawnSync('java', ['-cp', dir, 'Driver', process.execPath, echo], { encoding: 'utf8', timeout: 10000 });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, 'java-big-ok');

    const overflowDriver = path.join(dir, 'OverflowDriver.java');
    fs.writeFileSync(overflowDriver, [
      'import java.util.List;',
      'public class OverflowDriver {',
      '  public static void main(String[] args) throws Exception {',
      '    try { SidecarCaller.run(args[0], List.of(), "", 5000, Integer.MAX_VALUE); throw new AssertionError("accepted MAX_VALUE"); } catch (IllegalArgumentException expected) {}',
      '    System.out.print("max-rejected");',
      '  }',
      '}',
    ].join('\n'));
    const comp2 = spawnSync('javac', ['-d', dir, JAVA_CALLER, overflowDriver], { encoding: 'utf8' });
    assert.equal(comp2.status, 0, comp2.stderr);
    const run2 = spawnSync('java', ['-cp', dir, 'OverflowDriver', process.execPath], { encoding: 'utf8', timeout: 10000 });
    assert.equal(run2.status, 0, run2.stderr);
    assert.equal(run2.stdout, 'max-rejected');
  } finally {
    cleanup(dir);
  }
});

test('Python sidecar caller rejects NaN/Inf/bool and kills runaway stdout early', (t) => {
  const pyCheck = spawnSync('python', ['--version'], { encoding: 'utf8' });
  if (pyCheck.status !== 0) {
    t.skip('python not available');
    return;
  }
  const py = [
    'import math, sys, time',
    `sys.path.insert(0, ${JSON.stringify(PY_CALLER_DIR)})`,
    'from call_sidecar import run_sidecar',
    `node = ${JSON.stringify(process.execPath)}`,
    'for kw in [',
    '  {"timeout_s": float("inf")}, {"timeout_s": float("-inf")}, {"timeout_s": float("nan")}, {"timeout_s": True},',
    '  {"max_bytes": float("inf")}, {"max_bytes": float("nan")}, {"max_bytes": 1.5}, {"max_bytes": True},',
    ']:',
    '  try:',
    '    run_sidecar(node, **kw)',
    '    raise AssertionError(f"accepted {kw}")',
    '  except ValueError:',
    '    pass',
    'start = time.monotonic()',
    'try:',
    '  run_sidecar(node, ["-e", "setInterval(() => process.stdout.write(\'x\'.repeat(1024)), 5)"], timeout_s=5.0, max_bytes=1024)',
    '  raise AssertionError("runaway stdout succeeded")',
    'except RuntimeError as exc:',
    '  assert "exceeded 1024 bytes" in str(exc), str(exc)',
    'elapsed = time.monotonic() - start',
    'assert elapsed < 3.0, f"took {elapsed:.2f}s instead of killing early"',
    'print("py-bounds-ok")',
  ].join('\n');
  const res = spawnSync('python', ['-c', py], { encoding: 'utf8', timeout: 10000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.trim(), 'py-bounds-ok');
});

test('backup writer refuses non-file and symlink .bak paths on --update', () => {
  const dir = makeTempDir();
  try {
    manageRules(dir, { mode: 'install', agents: 'agents', coreText: 'Old block' });
    fs.mkdirSync(path.join(dir, 'AGENTS.md.bak'));
    const dirRes = manageRules(dir, { mode: 'update', agents: 'agents' });
    assert.equal(dirRes.actions[0].status, 'kept');
    assert.match(dirRes.actions[0].reason, /symlink or not a regular file/);
    assert.match(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /Old block/);

    const dir2 = makeTempDir({ 'secret.txt': 'DO NOT OVERWRITE' });
    try {
      manageRules(dir2, { mode: 'install', agents: 'agents', coreText: 'Old block' });
      let symlinkCreated = false;
      try {
        fs.symlinkSync(path.join(dir2, 'secret.txt'), path.join(dir2, 'AGENTS.md.bak'));
        symlinkCreated = true;
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
          symlinkCreated = false;
        } else {
          throw err;
        }
      }
      if (symlinkCreated) {
        const symRes = manageRules(dir2, { mode: 'update', agents: 'agents' });
        assert.equal(symRes.actions[0].status, 'kept');
        assert.equal(fs.readFileSync(path.join(dir2, 'secret.txt'), 'utf8'), 'DO NOT OVERWRITE');
      }
    } finally {
      cleanup(dir2);
    }
  } finally {
    cleanup(dir);
  }
});

test('CLI and resolveAgentList reject empty or whitespace-only --agent values', () => {
  const dir = makeTempDir({ 'AGENTS.md': '# User\n' });
  try {
    assert.throws(() => resolveAgentList(dir, ''), /empty/i);
    assert.throws(() => resolveAgentList(dir, '   '), /empty/i);

    for (const args of [
      ['--install', dir, '--agent', ''],
      ['--install', dir, '--agent=   '],
      ['--remove', dir, '--agent', ''],
      ['--remove', dir, '--agent='],
    ]) {
      const res = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
      assert.equal(res.status, 2, `expected exit 2 for ${JSON.stringify(args)}, got ${res.status}`);
      assert.match(res.stderr, /non-empty value/);
    }
    assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), '# User\n');
  } finally {
    cleanup(dir);
  }
});

test('evals.json contains 5 well-formed prompts covering good fit, refusals, race spec, and Windows check', () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'evals', 'evals.json'), 'utf8'));
  assert.equal(data.evals.length, 5);
  assert.equal(data.testedBloodBaseline, 'v0.0.30');
  const categories = new Set(data.evals.map((e) => e.category));
  for (const required of ['good-fit', 'refusal', 'security-refusal', 'design-time-spec', 'platform-safety']) {
    assert.ok(categories.has(required), `missing eval category: ${required}`);
  }
  for (const e of data.evals) {
    assert.ok(e.id && e.prompt);
    assert.ok(Array.isArray(e.mustInclude) && e.mustInclude.length >= 2);
    assert.ok(Array.isArray(e.mustNever) && e.mustNever.length >= 2);
  }
});

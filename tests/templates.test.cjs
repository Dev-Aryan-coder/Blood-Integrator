'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE_CALLER = pathToFileURL(path.join(ROOT, 'templates', 'sidecar-cli', 'call-sidecar.mjs')).href;
const PY_CALLER_DIR = path.join(ROOT, 'templates', 'sidecar-cli');
const JAVA_CALLER = path.join(ROOT, 'templates', 'sidecar-cli', 'SidecarCaller.java');
const WASM_LOADER = pathToFileURL(path.join(ROOT, 'templates', 'wasm-kernel', 'load-wasm.mjs')).href;

// Minimal valid WebAssembly module: (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))
const ADD_WASM = Buffer.from([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
  0x03, 0x02, 0x01, 0x00,
  0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,
  0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,
]);

// Minimal Wasm module importing env.log: () -> ()
const IMPORT_WASM = Buffer.from([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x02, 0x0b, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x03, 0x6c, 0x6f, 0x67, 0x00, 0x00,
]);

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-tpl-'));
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('all 4 playbooks exist with Status, Use when, and Do NOT use when sections', () => {
  const names = [
    '01-design-time-spec.md',
    '02-sidecar-cli.md',
    '03-wasm-kernel.md',
    '04-native-test-speed.md',
  ];
  for (const name of names) {
    const text = fs.readFileSync(path.join(ROOT, 'playbooks', name), 'utf8');
    assert.match(text, /\*\*Status:\*\*/);
    assert.match(text, /## Use when/);
    assert.match(text, /## Do NOT use when/);
  }
});

test('Node sidecar caller handles stdout/stdin, errors, missing binary, timeout, and maxBytes', async () => {
  const { runSidecar } = await import(NODE_CALLER);
  const dir = makeTempDir();
  try {
    const echoScript = path.join(dir, 'echo.cjs');
    fs.writeFileSync(echoScript, [
      'const mode = process.argv[2];',
      'if (mode === "fail") { process.stderr.write("bad input"); process.exit(3); }',
      'if (mode === "hang") { setTimeout(() => {}, 10000); return; }',
      'if (mode === "big") { process.stdout.write("x".repeat(200)); return; }',
      'let data = "";',
      'process.stdin.on("data", c => data += c);',
      'process.stdin.on("end", () => process.stdout.write(`${mode}:${data}`));',
    ].join('\n'));

    const ok = await runSidecar(process.execPath, [echoScript, 'hi'], { input: 'blood' });
    assert.equal(ok, 'hi:blood');

    await assert.rejects(() => runSidecar(process.execPath, [echoScript, 'fail']), /code 3.*bad input/);
    await assert.rejects(() => runSidecar(path.join(dir, 'missing-bin')), /Failed to start sidecar/);
    await assert.rejects(() => runSidecar(process.execPath, [echoScript, 'hang'], { timeoutMs: 150 }), /timed out/);
    await assert.rejects(() => runSidecar(process.execPath, [echoScript, 'big'], { maxBytes: 50 }), /exceeded 50 bytes/);
  } finally {
    cleanup(dir);
  }
});

test('Wasm loader runs pure module, checks required exports, and rejects unexpected imports', async () => {
  const { loadWasmKernel } = await import(WASM_LOADER);
  const dir = makeTempDir();
  try {
    const addPath = path.join(dir, 'add.wasm');
    const impPath = path.join(dir, 'imp.wasm');
    fs.writeFileSync(addPath, ADD_WASM);
    fs.writeFileSync(impPath, IMPORT_WASM);

    const exports = await loadWasmKernel(addPath, { requiredExports: ['add'] });
    assert.equal(exports.add(2, 5), 7);

    await assert.rejects(() => loadWasmKernel(addPath, { requiredExports: ['missing'] }), /missing required export "missing"/);
    await assert.rejects(() => loadWasmKernel(impPath), /unexpectedly requires host imports: env\.log/);
    await assert.rejects(() => loadWasmKernel(path.join(dir, 'nope.wasm')), /ENOENT/);
  } finally {
    cleanup(dir);
  }
});

test('Python sidecar caller handles success, non-zero exit, missing binary, and byte cap', (t) => {
  const pyCheck = spawnSync('python', ['--version'], { encoding: 'utf8' });
  if (pyCheck.status !== 0) {
    t.skip('python not available');
    return;
  }
  const dir = makeTempDir();
  try {
    const script = [
      'import sys',
      `sys.path.insert(0, ${JSON.stringify(PY_CALLER_DIR)})`,
      'from call_sidecar import run_sidecar',
      `node = ${JSON.stringify(process.execPath)}`,
      'out = run_sidecar(node, ["-e", "process.stdout.write(require(\'fs\').readFileSync(0,\'utf8\').toUpperCase())"], input_text="ok")',
      'assert out == "OK", repr(out)',
      'for label, fn in [',
      '  ("fail", lambda: run_sidecar(node, ["-e", "process.stderr.write(\'boom\'); process.exit(4)"])),',
      '  ("missing", lambda: run_sidecar("definitely-no-such-binary-xyz")),',
      '  ("cap", lambda: run_sidecar(node, ["-e", "process.stdout.write(\'a\'*200)"], max_bytes=50)),',
      ']:',
      '  try:',
      '    fn()',
      '    raise AssertionError(label + " did not raise")',
      '  except RuntimeError:',
      '    pass',
      'print("py-ok")',
    ].join('\n');
    const res = spawnSync('python', ['-c', script], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), 'py-ok');
  } finally {
    cleanup(dir);
  }
});

test('Java SidecarCaller compiles with javac and runs against Node process', (t) => {
  const jc = spawnSync('javac', ['-version'], { encoding: 'utf8' });
  if (jc.status !== 0) {
    t.skip('javac not available');
    return;
  }
  const dir = makeTempDir();
  try {
    const compile = spawnSync('javac', ['-d', dir, JAVA_CALLER], { encoding: 'utf8' });
    assert.equal(compile.status, 0, compile.stderr);

    const scriptPath = path.join(dir, 'echo.cjs');
    fs.writeFileSync(scriptPath, 'if (process.argv[2] === "fail") { process.stderr.write("err"); process.exit(5); } process.stdout.write("java-ok");');

    const ok = spawnSync('java', ['-cp', dir, 'SidecarCaller', process.execPath, scriptPath, 'ok'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.stdout, 'java-ok');

    const fail = spawnSync('java', ['-cp', dir, 'SidecarCaller', process.execPath, scriptPath, 'fail'], { encoding: 'utf8' });
    assert.notEqual(fail.status, 0);
    assert.match(fail.stderr, /code 5.*err/);
  } finally {
    cleanup(dir);
  }
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { STARTERS, addStarter, formatAddReport } = require('../lib/add.cjs');

const { scanProject } = require('../lib/scan.cjs');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'bloody-code.cjs');

function withProject(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-add-'));
  const done = () => fs.rmSync(dir, { recursive: true, force: true });
  let result;
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
    result = fn(dir);
  } catch (err) {
    done();
    throw err;
  }
  if (result && typeof result.then === 'function') return result.finally(done);
  done();
  return result;
}

// Every file under dir with its exact bytes, so "nothing changed" really means nothing.
function snapshot(dir) {
  const out = {};
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath || entry.path, entry.name);
    const rel = path.relative(dir, full).split(path.sep).join('/');
    out[entry.isDirectory() ? `${rel}/` : rel] = entry.isFile() ? fs.readFileSync(full).toString('base64') : null;
  }
  return out;
}

const filesOf = (dir) => Object.keys(snapshot(dir)).filter((f) => !f.endsWith('/')).sort();
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

const SIDECAR_BASE = [
  'blood/sidecar/.gitignore',
  'blood/sidecar/README.md',
  'blood/sidecar/blood-wordcount/main.blood',
  'blood/sidecar/blood-wordcount/package.blood',
];

test('sidecar: adds the Blood program plus calling code only for the languages in the project', () => {
  const cases = [
    [{ 'src/app.ts': 'x' }, ['call-sidecar.mjs', 'try-sidecar.mjs']],
    [{ 'app/main.py': 'x' }, ['call_sidecar.py', 'try_sidecar.py']],
    [{ 'src/App.java': 'x' }, ['SidecarCaller.java']],
    [{ 'a.js': 'x', 'b.py': 'x', 'C.java': 'x' }, ['SidecarCaller.java', 'call-sidecar.mjs', 'call_sidecar.py', 'try-sidecar.mjs', 'try_sidecar.py']],
    [{ 'App.cs': 'x' }, ['SidecarCaller.cs']],
    [{ 'main.go': 'x' }, ['call_sidecar.go', 'call_sidecar_test.go']],
    [{ 'src/main.rs': 'x' }, ['call_sidecar.rs', 'try_sidecar.rs']],
    [{ 'index.php': 'x' }, ['call_sidecar.php', 'try_sidecar.php']],
    [{ 'app.rb': 'x' }, ['call_sidecar.rb', 'try_sidecar.rb']],
    [{ 'app.ex': 'x' }, []],
  ];
  for (const [files, callers] of cases) {
    withProject(files, (dir) => {
      const res = addStarter(dir, { starter: 'sidecar' });
      assert.equal(res.ok, true);
      const expected = [...Object.keys(files), ...SIDECAR_BASE, ...callers.map((c) => `blood/sidecar/${c}`)].sort();
      assert.deepEqual(filesOf(dir), expected);
    });
  }
});

test('wasm and spec starters add the expected files', () => {
  withProject({ 'src/app.js': 'x' }, (dir) => {
    addStarter(dir, { starter: 'wasm' });
    addStarter(dir, { starter: 'spec' });
    assert.deepEqual(filesOf(dir), [
      'blood/spec/README.md',
      'blood/spec/blood-booking-spec/main.blood',
      'blood/spec/blood-booking-spec/package.blood',
      'blood/wasm/.gitignore',
      'blood/wasm/README.md',
      'blood/wasm/blood-checksum/lib.blood',
      'blood/wasm/blood-checksum/package.blood',
      'blood/wasm/load-wasm.mjs',
      'blood/wasm/try-wasm.mjs',
      'src/app.js',
    ]);
  });
});

test('existing project files are never changed', () => {
  const files = { 'package.json': '{"name":"x"}\r\n', 'src/app.js': Buffer.from([0xff, 0x00, 0x41]), '.gitignore': 'node_modules\n', 'blood/notes.txt': 'mine' };
  withProject(files, (dir) => {
    const before = snapshot(dir);
    for (const starter of Object.keys(STARTERS)) assert.equal(addStarter(dir, { starter }).ok, true);
    const after = snapshot(dir);
    for (const [rel, bytes] of Object.entries(before)) assert.equal(after[rel], bytes, rel);
  });
});

test('writes nothing at all when one file in the way is different', () => {
  for (const rel of ['blood/sidecar/README.md', 'blood/sidecar/blood-wordcount/main.blood', 'blood/sidecar/call-sidecar.mjs']) {
    withProject({ 'src/app.js': 'x', [rel]: 'my own work' }, (dir) => {
      const before = snapshot(dir);
      const res = addStarter(dir, { starter: 'sidecar' });
      assert.equal(res.ok, false);
      assert.deepEqual(res.actions.filter((a) => a.status === 'conflict').map((a) => a.target), [rel]);
      assert.equal(res.actions.some((a) => a.status === 'create'), false);
      assert.deepEqual(snapshot(dir), before);
      assert.match(formatAddReport(res), /Nothing was added/);
    });
  }
});

test('refuses when a folder is in place of a file, or a file in place of a folder', () => {
  withProject({ 'blood/sidecar/README.md/keep.txt': 'x' }, (dir) => {
    const before = snapshot(dir);
    assert.equal(addStarter(dir, { starter: 'sidecar' }).ok, false);
    assert.deepEqual(snapshot(dir), before);
  });
  // A compiled program called "blood" in the project root is a realistic clash.
  withProject({ blood: 'binary' }, (dir) => {
    const before = snapshot(dir);
    const res = addStarter(dir, { starter: 'sidecar' });
    assert.equal(res.ok, false);
    assert.match(res.actions.map((a) => a.reason).join(' '), /not a folder/);
    assert.deepEqual(snapshot(dir), before);
  });
});

test('refuses to write through a linked folder', (t) => {
  withProject({ 'src/app.js': 'x' }, (dir) => withProject({}, (outside) => {
    try {
      // A junction needs no special rights on Windows; the type is ignored elsewhere.
      fs.symlinkSync(outside, path.join(dir, 'blood'), 'junction');
    } catch (err) {
      t.skip(`cannot create a link here: ${err.code}`);
      return;
    }
    const res = addStarter(dir, { starter: 'sidecar' });
    assert.equal(res.ok, false);
    assert.deepEqual(fs.readdirSync(outside), []);
    fs.unlinkSync(path.join(dir, 'blood'));
  }));
});

test('running it twice is safe, even after Git turned the files into CRLF', () => {
  withProject({ 'src/app.js': 'x' }, (dir) => {
    addStarter(dir, { starter: 'sidecar' });
    const first = snapshot(dir);
    const again = addStarter(dir, { starter: 'sidecar' });
    assert.equal(again.ok, true);
    assert.ok(again.actions.every((a) => a.status === 'skip'));
    assert.deepEqual(snapshot(dir), first);

    const file = path.join(dir, 'blood/sidecar/blood-wordcount/main.blood');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    assert.ok(addStarter(dir, { starter: 'sidecar' }).actions.every((a) => a.status === 'skip'));
  });
});

test('--dry-run reports the same files and writes nothing', () => {
  withProject({ 'src/app.js': 'x' }, (dir) => {
    const before = snapshot(dir);
    const plan = addStarter(dir, { starter: 'sidecar', dryRun: true });
    assert.deepEqual(snapshot(dir), before);
    const real = addStarter(dir, { starter: 'sidecar' });
    assert.deepEqual(plan.actions.map((a) => a.target), real.actions.map((a) => a.target));
    assert.match(formatAddReport(plan), /dry run/);
  });
});

test('undoes its own files if writing fails halfway, and leaves the rest alone', () => {
  withProject({ 'src/app.js': 'x', 'blood/notes.txt': 'mine' }, (dir) => {
    const before = snapshot(dir);
    let calls = 0;
    const writeFile = (...args) => {
      calls += 1;
      if (calls === 3) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
      fs.writeFileSync(...args);
    };
    assert.throws(() => addStarter(dir, { starter: 'sidecar', writeFile }), /disk full/);
    assert.equal(calls, 3);
    assert.deepEqual(snapshot(dir), before);
  });
});

test('the added README matches the project and has no dead links or unfilled parts', () => {
  const read = (files, starter) => withProject(files, (dir) => {
    addStarter(dir, { starter });
    const folder = path.join(dir, 'blood', starter);
    const text = fs.readFileSync(path.join(folder, 'README.md'), 'utf8');
    assert.doesNotMatch(text, /\{\{|\}\}|undefined/);
    for (const [, link] of text.matchAll(/\]\((?!https:)([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(folder, link)), link);
    return text;
  });
  const js = read({ 'a.js': 'x' }, 'sidecar');
  assert.match(js, /try-sidecar\.mjs/);
  assert.doesNotMatch(js, /try_sidecar\.py|SidecarCaller/);
  const elixir = read({ 'a.ex': 'x' }, 'sidecar');
  assert.match(elixir, /no ready-made calling code for Elixir/i);
  assert.match(elixir, /timeout/i);
  assert.match(read({ 'a.php': 'x' }, 'sidecar'), /UNTESTED/);
  assert.doesNotMatch(js, /UNTESTED/);
  assert.doesNotMatch(read({ 'a.cs': 'x' }, 'sidecar'), /UNTESTED|TrySidecar/);
  for (const starter of Object.keys(STARTERS)) assert.match(read({ 'a.js': 'x' }, starter), /measure|throwaway/i);
});

test('added JavaScript and Python examples really run a program and print its answer', async (t) => {
  await withProject({ 'a.js': 'x', 'b.py': 'x' }, (dir) => {
    addStarter(dir, { starter: 'sidecar' });
    const fake = path.join(dir, 'fake.cjs');
    fs.writeFileSync(fake, 'const d=require("fs").readFileSync(0,"utf8");console.log(JSON.stringify({bytes:d.length,words:d.trim().split(/\\s+/).length}))');
    const js = spawnSync(process.execPath, [path.join(dir, 'blood/sidecar/try-sidecar.mjs'), process.execPath, fake], { encoding: 'utf8' });
    assert.equal(js.status, 0, js.stderr);
    assert.equal(js.stdout.trim(), '{"bytes":24,"words":4}');
    if (spawnSync('python', ['--version']).status !== 0) { t.diagnostic('python not available; Python example not run'); return; }
    const py = spawnSync('python', ['-B', path.join(dir, 'blood/sidecar/try_sidecar.py'), process.execPath, fake], { encoding: 'utf8' });
    assert.equal(py.status, 0, py.stderr);
    assert.equal(py.stdout.trim(), '{"bytes":24,"words":4}');
  });
});

test('a few helper scripts do not add noise to the README', () => {
  withProject({ 'a.js': 'x', 'build.sh': 'x', 'deploy.ps1': 'x' }, (dir) => {
    assert.deepEqual(addStarter(dir, { starter: 'sidecar' }).languagesWithoutCaller, []);
  });
});

test('--check still lists other candidates after a starter was added', () => {
  withProject({ 'src/csv_parser.php': 'x' }, (dir) => {
    addStarter(dir, { starter: 'sidecar' });
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'already-blood');
    assert.match(res.verdict.summary, /1 more place/);
    assert.deepEqual(res.candidates.hotPaths.items, ['src/csv_parser.php']);
    assert.deepEqual(res.doNotUseBlood.items, []);
  });
});

test('CLI: adds, previews, prints JSON, and uses clear exit codes', () => {
  withProject({ 'src/app.js': 'x' }, (dir) => {
    const before = snapshot(dir);
    const dry = cli('--add', 'sidecar', dir, '--dry-run');
    assert.equal(dry.status, 0, dry.stderr);
    assert.deepEqual(snapshot(dir), before);

    for (const args of [['--add'], ['--add', 'nope', dir], ['--add', '--dry-run'], ['--add='], ['--add', 'sidecar', dir, '--agent', 'all'], ['--add', 'sidecar', '--install', dir]]) {
      const bad = cli(...args);
      assert.equal(bad.status, 2, `${args.join(' ')}: ${bad.stdout}`);
    }
    assert.match(cli('--add', 'nope', dir).stderr, /sidecar, wasm, spec/);
    assert.equal(cli('--add', 'sidecar', path.join(dir, 'missing')).status, 1);
    assert.deepEqual(snapshot(dir), before);

    const json = cli('--add=sidecar', dir, '--json');
    assert.equal(json.status, 0, json.stderr);
    assert.equal(JSON.parse(json.stdout).ok, true);

    fs.writeFileSync(path.join(dir, 'blood/sidecar/README.md'), 'edited');
    const clash = cli('--add', 'sidecar', dir);
    assert.equal(clash.status, 1);
    assert.match(clash.stdout, /CONFLICT.*README\.md/);
  });
});

test('works in a folder with spaces, with the project path left out', () => {
  withProject({ 'my app/src/app.js': 'x' }, (dir) => {
    const cwd = path.join(dir, 'my app');
    const res = spawnSync(process.execPath, [CLI, '--add', 'spec'], { encoding: 'utf8', cwd });
    assert.equal(res.status, 0, res.stderr);
    assert.ok(fs.existsSync(path.join(cwd, 'blood/spec/README.md')));
  });
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanProject } = require('../lib/scan.cjs');
const { formatReport } = require('../lib/report.cjs');
const { BLOCK_START, manageRules } = require('../lib/install.cjs');

function withTempProject(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-accuracy-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function scanNames(names) {
  const files = Object.fromEntries(names.map((name) => [name, 'x']));
  return withTempProject(files, (dir) => scanProject(dir, { limits: { maxSampleItems: 100 } }));
}

const sorted = (list) => [...list].sort();

test('flags security files by name in any naming style, even outside auth/ or payments/ folders', () => {
  const names = [
    'src/main/java/com/acme/AuthController.java',
    'src/main/java/com/acme/PaymentService.java',
    'src/main/java/com/acme/JwtTokenFilter.java',
    'src/main/java/com/acme/JWTParser.java',
    'src/main/java/com/acme/OAuth2Client.java',
    'src/main/java/com/acme/SecurityConfig.java',
    'src/main/java/com/acme/CustomUserAuthenticationProvider.java',
    'src/user_auth_parser.py',
    'src/password-hash.ts',
    'src/stripeWebhookParser.ts',
    'src/signInForm.tsx',
    'src/log_in.py',
    'src/refreshTokenCodec.ts',
    'src/x509Parser.go',
    'src/encryptionQueue.js',
  ];
  const res = scanNames(names);
  assert.deepEqual(sorted(res.doNotUseBlood.items), sorted(names));
  assert.equal(res.candidates.hotPaths.total, 0);
  assert.equal(res.candidates.specCandidates.total, 0);
});

test('does not mistake ordinary words for security, hot-path, or spec names', () => {
  const res = scanNames([
    'src/AuthorService.java',
    'src/authorList.ts',
    'src/blogIndex.ts',
    'src/Blockchain.java',
    'src/clockUtils.ts',
    'src/targetList.js',
    'src/different.js',
    'src/ZipCodeField.java',
    'src/zip_code.py',
    'src/service-worker.js',
  ]);
  assert.deepEqual(res.doNotUseBlood.items, []);
  assert.deepEqual(res.candidates.hotPaths.items, []);
  assert.deepEqual(res.candidates.specCandidates.items, []);
});

test('detects Java class names as hot-path and spec candidates', () => {
  const hot = ['com/acme/CsvParser.java', 'com/acme/CSVReader.java', 'com/acme/LogScanner.java', 'com/acme/FastGzipCodec.java'];
  const spec = ['com/acme/BookingService.java', 'com/acme/InventoryLedger.java', 'com/acme/OrderStateMachine.java', 'com/acme/IdempotencyKeys.java'];
  const res = scanNames([...hot, ...spec, 'com/acme/BookingServiceTest.java', 'com/acme/CsvParserTests.java']);
  assert.deepEqual(sorted(res.candidates.hotPaths.items), sorted(hot));
  assert.deepEqual(sorted(res.candidates.specCandidates.items), sorted(spec));
  assert.equal(res.verdict.code, 'maybe');
});

test('does not suggest Blood for React component files', () => {
  const res = scanNames(['src/VideoPlayer.tsx', 'src/BookingForm.jsx', 'src/booking/SlotPicker.tsx']);
  assert.equal(res.candidates.hotPaths.total, 0);
  assert.equal(res.candidates.specCandidates.total, 0);
});

test('scans realistically deep folders', () => {
  const deep = 'services/booking-api/modules/core/src/main/java/com/acme/platform/internal/impl/CsvParser.java';
  const res = scanNames([deep]);
  assert.equal(res.stats.filesScanned, 1);
  assert.equal(res.stats.skippedDeepDirs, 0);
  assert.deepEqual(res.candidates.hotPaths.items, [deep]);
  assert.deepEqual(res.warnings, []);
});

test('warns when folders are too deep to scan instead of skipping them silently', () => {
  withTempProject({ 'a/top.js': 'x', 'a/b/c/auth.js': 'x', 'a/b/d/other.js': 'x' }, (dir) => {
    const res = scanProject(dir, { limits: { maxDepth: 2 } });
    assert.equal(res.stats.filesScanned, 1);
    assert.equal(res.stats.skippedDeepDirs, 2);
    const warning = res.warnings.find((w) => w.includes('maxDepth=2'));
    assert.ok(warning, 'expected a maxDepth warning');
    assert.match(warning, /2 folder\(s\)/);
    assert.match(warning, /a\/b\/c/);
    assert.ok(formatReport(res).includes(warning));
  });
});

const ROUND_TRIPS = {
  'CRLF': '# Rules\r\n\r\nLine two\r\n',
  'LF': '# Rules\n\nLine two\n',
  'mixed line endings': '# Rules\r\nunix line\nLine three\r\n',
  'extra blank lines at the end': '# Rules\r\n\r\n\r\n',
  'leading blank lines': '\n\n# Rules\n',
  'UTF-8 BOM': '\uFEFF# Rules\r\nLine two\r\n',
};

for (const [label, original] of Object.entries(ROUND_TRIPS)) {
  test(`install then remove restores a shared file exactly: ${label}`, () => {
    withTempProject({ 'AGENTS.md': original }, (dir) => {
      const file = path.join(dir, 'AGENTS.md');
      assert.equal(manageRules(dir, { mode: 'install', agents: 'agents' }).actions[0].status, 'append');
      const installed = fs.readFileSync(file, 'utf8');
      assert.ok(installed.startsWith(original), 'existing text must be untouched');
      assert.equal(manageRules(dir, { mode: 'install', agents: 'agents' }).actions[0].status, 'skip');
      manageRules(dir, { mode: 'remove', agents: 'agents' });
      assert.equal(fs.readFileSync(file, 'utf8'), original);
    });
  });
}

test('the inserted block uses the CRLF line endings of the file around it', () => {
  withTempProject({ 'AGENTS.md': '# Rules\r\nLine two\r\n' }, (dir) => {
    manageRules(dir, { mode: 'install', agents: 'agents' });
    const text = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(text.includes(BLOCK_START));
    assert.equal(/(?<!\r)\n/.test(text), false, 'no bare LF expected');
  });
});

test('update changes only the block in a CRLF file, and remove keeps text on both sides', () => {
  const before = '# Top\r\n\r\n';
  const after = '\r\n\r\n## Added later\r\nmore\r\n';
  withTempProject({ 'AGENTS.md': before }, (dir) => {
    const file = path.join(dir, 'AGENTS.md');
    manageRules(dir, { mode: 'install', agents: 'agents', coreText: 'Old rule\nsecond line' });
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8').trimEnd()}${after}`, 'utf8');

    assert.equal(manageRules(dir, { mode: 'update', agents: 'agents' }).actions[0].status, 'update');
    const updated = fs.readFileSync(file, 'utf8');
    assert.ok(updated.startsWith(before));
    assert.ok(updated.endsWith(after));
    assert.equal(updated.includes('Old rule'), false);
    assert.equal(/(?<!\r)\n/.test(updated), false, 'no bare LF expected');
    assert.equal(manageRules(dir, { mode: 'update', agents: 'agents' }).actions[0].status, 'skip');

    manageRules(dir, { mode: 'remove', agents: 'agents' });
    // Exactly the user's own text: the blank line they had before the block, and the one they typed after it.
    assert.equal(fs.readFileSync(file, 'utf8'), '# Top\r\n\r\n\r\n## Added later\r\nmore\r\n');
  });
});

test('remove keeps paragraphs apart when text was typed directly under the block', () => {
  withTempProject({ 'AGENTS.md': 'First paragraph.\n' }, (dir) => {
    const file = path.join(dir, 'AGENTS.md');
    manageRules(dir, { mode: 'install', agents: 'agents' });
    fs.appendFileSync(file, 'Second paragraph.\n');
    manageRules(dir, { mode: 'remove', agents: 'agents' });
    assert.equal(fs.readFileSync(file, 'utf8'), 'First paragraph.\n\nSecond paragraph.\n');
  });
});

const utf16le = (text) => Buffer.from(text, 'utf16le');
const NOT_UTF8 = {
  'UTF-16 LE with BOM (Windows PowerShell 5.1 ">")': Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le('# Rules\r\n')]),
  'UTF-16 BE with BOM': Buffer.concat([Buffer.from([0xfe, 0xff]), utf16le('# Rules\r\n').swap16()]),
  'UTF-16 LE without BOM': utf16le('# Rules\r\n'),
  'Windows-1252': Buffer.from('# Caf\xe9 rules\r\n', 'latin1'),
};

for (const [label, bytes] of Object.entries(NOT_UTF8)) {
  test(`never touches a shared file that is not UTF-8 and says why: ${label}`, () => {
    withTempProject({}, (dir) => {
      const file = path.join(dir, 'AGENTS.md');
      fs.writeFileSync(file, bytes);
      for (const options of [{ mode: 'install', dryRun: true }, { mode: 'install' }, { mode: 'update' }, { mode: 'remove' }]) {
        const [action] = manageRules(dir, { ...options, agents: 'agents' }).actions;
        assert.equal(action.status, 'kept', JSON.stringify(options));
        assert.match(action.reason, /not UTF-8/);
        assert.match(action.reason, /save it as UTF-8/i);
        assert.deepEqual(fs.readFileSync(file), bytes);
      }
      assert.deepEqual(fs.readdirSync(dir), ['AGENTS.md'], 'no backup or extra file expected');
    });
  });
}

test('never updates or removes a managed rule file that is no longer valid UTF-8', () => {
  withTempProject({}, (dir) => {
    manageRules(dir, { mode: 'install', agents: 'cursor', coreText: 'Old rule' });
    const file = path.join(dir, '.cursor', 'rules', 'bloody-code.mdc');
    const bytes = Buffer.concat([fs.readFileSync(file), Buffer.from('my caf\xe9 note\n', 'latin1')]);
    fs.writeFileSync(file, bytes);
    for (const mode of ['install', 'update', 'remove']) {
      const [action] = manageRules(dir, { mode, agents: 'cursor' }).actions;
      assert.equal(action.status, 'kept', mode);
      assert.match(action.reason, /not UTF-8/);
      assert.deepEqual(fs.readFileSync(file), bytes);
    }
    assert.equal(fs.existsSync(`${file}.bak`), false);
  });
});

test('still installs into UTF-8 files with accents, Hindi, and emoji, and restores them exactly', () => {
  const original = '# Café नियम 🩸\r\n\r\nAlways run tests.\r\n';
  withTempProject({ 'AGENTS.md': original }, (dir) => {
    const file = path.join(dir, 'AGENTS.md');
    assert.equal(manageRules(dir, { mode: 'install', agents: 'agents' }).actions[0].status, 'append');
    assert.ok(fs.readFileSync(file, 'utf8').startsWith(original));
    manageRules(dir, { mode: 'remove', agents: 'agents' });
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  });
});

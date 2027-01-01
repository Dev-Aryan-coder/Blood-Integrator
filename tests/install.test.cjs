'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  BLOCK_END,
  BLOCK_START,
  MANAGED_MARKER,
  formatInstallReport,
  loadCoreRule,
  manageRules,
  resolveAgentList,
} = require('../lib/install.cjs');

const CLI = path.resolve(__dirname, '..', 'bin', 'bloody-code.cjs');

function makeTempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-install-'));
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

function snapshotDir(dir) {
  const out = {};
  function walk(cur) {
    for (const e of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, e.name);
      const rel = path.relative(dir, full).split(path.sep).join('/');
      if (e.isDirectory()) walk(full);
      else out[rel] = fs.readFileSync(full, 'utf8');
    }
  }
  walk(dir);
  return out;
}

test('core rule points to upstream Blood skill, v0.0.30, and stays concise', () => {
  const rule = loadCoreRule();
  assert.match(rule, /https:\/\/github\.com\/anomalyco\/blood\/blob\/dev\/skills\/blood\/SKILL\.md/);
  assert.match(rule, /v0\.0\.30/);
  assert.match(rule, /Spring Boot/);
  assert.match(rule, /MySQL/);
  assert.match(rule, /PostgreSQL/);
  assert.ok(rule.split('\n').length < 60);
});

test('fresh directory defaults to AGENTS.md and second install is idempotent', () => {
  const dir = makeTempDir();
  try {
    const first = manageRules(dir, { mode: 'install' });
    assert.deepEqual(first.agents, ['agents']);
    assert.equal(first.actions[0].status, 'create');
    const content = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(content.includes(BLOCK_START));
    assert.ok(content.includes(MANAGED_MARKER));
    assert.ok(content.includes(BLOCK_END));

    const second = manageRules(dir, { mode: 'install' });
    assert.equal(second.actions[0].status, 'skip');
    assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), content);
  } finally {
    cleanup(dir);
  }
});

test('auto-detects existing agent configs and supports --agent all', () => {
  const dir = makeTempDir({
    'CLAUDE.md': '# My Claude rules\n',
    '.agents/rules/existing.md': '# keep me\n',
    '.cursor/rules/other.mdc': '# keep me too\n',
    'opencode.json': '{}\n',
  });
  try {
    assert.deepEqual(resolveAgentList(dir, 'auto'), ['claude', 'antigravity', 'cursor', 'opencode']);
    const res = manageRules(dir, { mode: 'install', agents: 'all' });
    assert.equal(res.agents.length, 5);
    assert.ok(fs.existsSync(path.join(dir, 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(dir, 'CLAUDE.md')));
    assert.ok(fs.existsSync(path.join(dir, '.agents', 'rules', 'bloody-code.md')));
    assert.ok(fs.existsSync(path.join(dir, '.cursor', 'rules', 'bloody-code.mdc')));
    assert.ok(fs.existsSync(path.join(dir, '.opencode', 'skills', 'bloody-code', 'SKILL.md')));
    assert.equal(fs.readFileSync(path.join(dir, '.agents', 'rules', 'existing.md'), 'utf8'), '# keep me\n');
  } finally {
    cleanup(dir);
  }
});

test('appends to existing AGENTS.md without overwriting user text and removes cleanly', () => {
  const original = '# Team Rules\n\nAlways run npm test before PR.\n';
  const dir = makeTempDir({ 'AGENTS.md': original });
  try {
    const installed = manageRules(dir, { mode: 'install', agents: 'agents' });
    assert.equal(installed.actions[0].status, 'append');
    const afterInstall = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(afterInstall.startsWith('# Team Rules\n\nAlways run npm test before PR.\n'));
    assert.ok(afterInstall.includes(BLOCK_START));

    const removed = manageRules(dir, { mode: 'remove' });
    const agentsAction = removed.actions.find((a) => a.agent === 'agents');
    assert.equal(agentsAction.status, 'remove');
    const afterRemove = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.equal(afterRemove, original);
  } finally {
    cleanup(dir);
  }
});

test('refuses to touch malformed marker blocks in shared files', () => {
  const broken = `# User notes\n${BLOCK_START}\nleft open on purpose\n`;
  const dir = makeTempDir({ 'CLAUDE.md': broken });
  try {
    const res = manageRules(dir, { mode: 'install', agents: 'claude' });
    assert.equal(res.actions[0].status, 'kept');
    assert.match(res.actions[0].reason, /Malformed/);
    assert.equal(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), broken);

    const rem = manageRules(dir, { mode: 'remove', agents: 'claude' });
    assert.equal(rem.actions[0].status, 'kept');
    assert.equal(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), broken);
  } finally {
    cleanup(dir);
  }
});

test('never overwrites or deletes unmanaged user files with matching names', () => {
  const userRule = '# My own handwritten rule\n';
  const rel = '.agents/rules/bloody-code.md';
  const dir = makeTempDir({ [rel]: userRule });
  try {
    assert.equal(manageRules(dir, { mode: 'install', agents: 'antigravity' }).actions[0].status, 'kept');
    assert.equal(manageRules(dir, { mode: 'update', agents: 'antigravity' }).actions[0].status, 'kept');
    assert.equal(manageRules(dir, { mode: 'remove', agents: 'antigravity' }).actions[0].status, 'kept');
    assert.equal(fs.readFileSync(path.join(dir, rel), 'utf8'), userRule);
  } finally {
    cleanup(dir);
  }
});

test('update refreshes outdated managed file and saves .bak; remove cleans empty dirs', () => {
  const dir = makeTempDir();
  try {
    manageRules(dir, { mode: 'install', agents: 'opencode', coreText: 'Old rule v0' });
    const skillPath = path.join(dir, '.opencode', 'skills', 'bloody-code', 'SKILL.md');
    const oldContent = fs.readFileSync(skillPath, 'utf8');

    const skipInstall = manageRules(dir, { mode: 'install', agents: 'opencode' });
    assert.equal(skipInstall.actions[0].status, 'kept');
    assert.equal(fs.readFileSync(skillPath, 'utf8'), oldContent);

    const updated = manageRules(dir, { mode: 'update', agents: 'opencode' });
    assert.equal(updated.actions[0].status, 'update');
    assert.equal(fs.readFileSync(`${skillPath}.bak`, 'utf8'), oldContent);
    assert.match(fs.readFileSync(skillPath, 'utf8'), /bloody-code v0\.1\.0/);

    const removed = manageRules(dir, { mode: 'remove', agents: 'opencode' });
    assert.equal(removed.actions[0].status, 'remove');
    assert.equal(fs.existsSync(skillPath), false);
    assert.ok(fs.existsSync(`${skillPath}.bak`));
    assert.equal(fs.existsSync(path.join(dir, '.opencode', 'skills')), true);
  } finally {
    cleanup(dir);
  }
});

test('remove deletes Bloody Code-only AGENTS.md and prunes empty managed dirs', () => {
  const dir = makeTempDir();
  try {
    manageRules(dir, { mode: 'install', agents: 'agents,cursor' });
    assert.ok(fs.existsSync(path.join(dir, 'AGENTS.md')));
    assert.ok(fs.existsSync(path.join(dir, '.cursor', 'rules', 'bloody-code.mdc')));

    manageRules(dir, { mode: 'remove' });
    assert.equal(fs.existsSync(path.join(dir, 'AGENTS.md')), false);
    assert.equal(fs.existsSync(path.join(dir, '.cursor')), false);
  } finally {
    cleanup(dir);
  }
});

test('dry-run makes zero filesystem changes', () => {
  const dir = makeTempDir({ 'AGENTS.md': '# Existing\n' });
  const before = snapshotDir(dir);
  try {
    const res = manageRules(dir, { mode: 'install', agents: 'all', dryRun: true });
    assert.equal(res.dryRun, true);
    assert.match(formatInstallReport(res), /dry run, no files changed/);
    assert.deepEqual(snapshotDir(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('CLI handles --install --dry-run --json, conflicting modes, unknown agent, and --dry-run with --check', () => {
  const dir = makeTempDir();
  try {
    const dry = spawnSync(process.execPath, [CLI, '--install', dir, '--agent', 'agents,cursor', '--dry-run', '--json'], { encoding: 'utf8' });
    assert.equal(dry.status, 0);
    const parsed = JSON.parse(dry.stdout);
    assert.equal(parsed.dryRun, true);
    assert.equal(parsed.actions.length, 2);
    assert.equal(fs.existsSync(path.join(dir, 'AGENTS.md')), false);

    const conflict = spawnSync(process.execPath, [CLI, '--install', '--remove', dir], { encoding: 'utf8' });
    assert.equal(conflict.status, 2);

    const badAgent = spawnSync(process.execPath, [CLI, '--install', dir, '--agent=bogus'], { encoding: 'utf8' });
    assert.equal(badAgent.status, 2);

    const checkDry = spawnSync(process.execPath, [CLI, '--check', dir, '--dry-run'], { encoding: 'utf8' });
    assert.equal(checkDry.status, 2);

    const missing = spawnSync(process.execPath, [CLI, '--install', path.join(dir, 'nope')], { encoding: 'utf8' });
    assert.equal(missing.status, 1);
  } finally {
    cleanup(dir);
  }
});

test('a file where a folder is needed is left alone and explained, and the other targets still install', () => {
  const dir = makeTempDir({ '.cursor': 'my file', 'AGENTS.md': '# Mine\n' });
  try {
    for (const mode of ['install', 'update', 'remove']) {
      const { actions } = manageRules(dir, { mode, agents: 'agents,cursor' });
      const cursor = actions.find((a) => a.agent === 'cursor');
      assert.equal(cursor.status, 'kept', mode);
      assert.match(cursor.reason, /"\.cursor" exists and is not a folder/);
      assert.notEqual(actions.find((a) => a.agent === 'agents').status, 'kept');
    }
    assert.equal(fs.readFileSync(path.join(dir, '.cursor'), 'utf8'), 'my file');
    assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), '# Mine\n');
  } finally {
    cleanup(dir);
  }
});

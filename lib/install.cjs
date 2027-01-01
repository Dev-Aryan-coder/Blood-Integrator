'use strict';

const fs = require('fs');
const path = require('path');

const pkg = require('../package.json');

const CORE_RULE_PATH = path.resolve(__dirname, '..', 'rules', 'bloody-code-core.md');
const BLOCK_START = '<!-- bloody-code:start -->';
const BLOCK_END = '<!-- bloody-code:end -->';
const MANAGED_MARKER = `<!-- bloody-code:managed v${pkg.version} -->`;
const MANAGED_RE = /<!--\s*bloody-code:managed\s+v[\w.-]+\s*-->/;

const AGENT_TARGETS = {
  agents: {
    id: 'agents',
    label: 'AGENTS.md (universal)',
    rel: 'AGENTS.md',
    kind: 'block',
    detectRel: 'AGENTS.md',
  },
  claude: {
    id: 'claude',
    label: 'CLAUDE.md (Claude Code)',
    rel: 'CLAUDE.md',
    kind: 'block',
    detectRel: 'CLAUDE.md',
  },
  antigravity: {
    id: 'antigravity',
    label: '.agents/rules/bloody-code.md (Antigravity)',
    rel: path.join('.agents', 'rules', 'bloody-code.md'),
    kind: 'file',
    frontmatter: [
      '---',
      'trigger: always_on',
      'description: "Bloody Code: honest decision gate for when to use or skip Blood (anomalyco/blood)."',
      '---',
    ].join('\n'),
    detectRel: '.agents',
  },
  cursor: {
    id: 'cursor',
    label: '.cursor/rules/bloody-code.mdc (Cursor)',
    rel: path.join('.cursor', 'rules', 'bloody-code.mdc'),
    kind: 'file',
    frontmatter: [
      '---',
      'description: "Bloody Code: honest decision gate for when to use or skip Blood (anomalyco/blood)."',
      'alwaysApply: true',
      '---',
    ].join('\n'),
    detectRel: '.cursor',
  },
  opencode: {
    id: 'opencode',
    label: '.opencode/skills/bloody-code/SKILL.md (OpenCode)',
    rel: path.join('.opencode', 'skills', 'bloody-code', 'SKILL.md'),
    kind: 'file',
    frontmatter: [
      '---',
      'name: bloody-code',
      'description: Decide honestly whether and how to integrate Blood (anomalyco/blood) into an existing project.',
      '---',
    ].join('\n'),
    detectRel: ['opencode.json', 'opencode.jsonc', '.opencode'],
  },
};

const VALID_AGENT_IDS = Object.keys(AGENT_TARGETS);

function normalizeNewlines(text) {
  return String(text).replace(/\r\n/g, '\n');
}

const NOT_UTF8_REASON = 'File is not UTF-8 text (it may be UTF-16 or an older Windows encoding); left untouched so it is not damaged. Save it as UTF-8 and run this again.';

// Returns null unless the file can be written back as UTF-8 without changing a byte of the user's text.
// UTF-16 without a byte order mark decodes as UTF-8 full of NUL characters, so those are refused too.
function readUtf8OrNull(absFile) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(absFile));
    return text.includes('\0') ? null : text;
  } catch (err) {
    if (err instanceof TypeError) return null;
    throw err;
  }
}

// The line ending most lines of an existing file use, so inserted text matches it.
function detectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/\n/g) || []).length - crlf;
  return crlf > lf ? '\r\n' : '\n';
}

// Undoes appendBlock: drops the block, its line break, and the one blank line added before it.
function cutBlock(text, found) {
  const before = text.slice(0, found.startIdx);
  const after = text.slice(found.endIdx).replace(/^\r?\n/, '');
  if (!before.trim()) return before + after.replace(/^(?:\r?\n)+/, '');
  // Text typed directly under the block still needs the blank line, or two paragraphs would merge.
  if (after && !/^\r?\n/.test(after)) return before + after;
  return before.replace(/(\r?\n)\r?\n$/, '$1') + after;
}

function appendBlock(text, block, eol) {
  if (!text.trim()) return `${block}${eol}`;
  const gap = text.endsWith('\n') ? eol : eol + eol;
  return `${text}${gap}${block}${eol}`;
}

function loadCoreRule(rulePath = CORE_RULE_PATH) {
  return normalizeNewlines(fs.readFileSync(rulePath, 'utf8')).trim();
}

function renderBlock(coreText) {
  return `${BLOCK_START}\n${MANAGED_MARKER}\n${coreText}\n${BLOCK_END}`;
}

function renderDedicatedFile(target, coreText) {
  return `${target.frontmatter}\n\n${MANAGED_MARKER}\n\n${coreText}\n`;
}

function pathExists(absPath) {
  try {
    fs.lstatSync(absPath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

function resolveAgentList(rootDir, agentSpec = 'auto') {
  if (agentSpec !== undefined && !String(agentSpec).trim()) {
    throw new Error('Agent list is empty. Use auto, all, or a comma-separated list.');
  }
  const raw = String(agentSpec === undefined ? 'auto' : agentSpec).trim().toLowerCase();
  if (raw === 'auto') {
    const detected = [];
    for (const id of VALID_AGENT_IDS) {
      const target = AGENT_TARGETS[id];
      const checks = Array.isArray(target.detectRel) ? target.detectRel : [target.detectRel];
      if (checks.some((rel) => pathExists(path.join(rootDir, rel)))) {
        detected.push(id);
      }
    }
    return detected.length ? detected : ['agents'];
  }
  if (raw === 'all') return [...VALID_AGENT_IDS];

  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) throw new Error('Agent list is empty. Use auto, all, or a comma-separated list.');
  const unique = [];
  for (const id of ids) {
    if (!AGENT_TARGETS[id]) {
      throw new Error(`Unknown agent "${id}". Valid agents: ${VALID_AGENT_IDS.join(', ')}, all, auto.`);
    }
    if (!unique.includes(id)) unique.push(id);
  }
  return unique;
}

function isSymlink(absPath) {
  try {
    return fs.lstatSync(absPath).isSymbolicLink();
  } catch (err) {
    // ENOTDIR: a parent is a file. Windows reports that as ENOENT, Linux and macOS do not.
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return false;
    throw err;
  }
}

function isInsideRoot(rootDir, candidate) {
  const rel = path.relative(path.resolve(rootDir), path.resolve(candidate));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function hasSymlinkAncestor(rootDir, absFile) {
  let cur = path.dirname(absFile);
  while (isInsideRoot(rootDir, cur)) {
    if (isSymlink(cur)) return true;
    cur = path.dirname(cur);
  }
  return false;
}

// The first parent of absFile that exists but is not a folder, as a path relative to the project, or null.
function findBlockingFile(rootDir, absFile) {
  for (let dir = path.dirname(absFile); isInsideRoot(rootDir, dir); dir = path.dirname(dir)) {
    if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) return path.relative(rootDir, dir).split(path.sep).join('/');
  }
  return null;
}

function findMarkerBlock(text) {
  const startIdx = text.indexOf(BLOCK_START);
  const endIdx = text.indexOf(BLOCK_END);
  if (startIdx === -1 && endIdx === -1) return { state: 'none' };
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return { state: 'malformed' };
  if (text.indexOf(BLOCK_START, startIdx + BLOCK_START.length) !== -1) return { state: 'malformed' };
  if (text.indexOf(BLOCK_END, endIdx + BLOCK_END.length) !== -1) return { state: 'malformed' };
  return { state: 'ok', startIdx, endIdx: endIdx + BLOCK_END.length };
}

function pruneEmptyDirs(rootDir, startDir) {
  let cur = path.resolve(startDir);
  while (isInsideRoot(rootDir, cur)) {
    let entries;
    try {
      entries = fs.readdirSync(cur);
    } catch (err) {
      break;
    }
    if (entries.length > 0) break;
    fs.rmdirSync(cur);
    cur = path.dirname(cur);
  }
}

function backupPathFor(absFile) {
  return `${absFile}.bak`;
}

function isUnsafeBackupPath(absFile) {
  const backupPath = backupPathFor(absFile);
  try {
    const stat = fs.lstatSync(backupPath);
    return stat.isSymbolicLink() || !stat.isFile();
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

function writeBackup(absFile, originalText) {
  const backupPath = backupPathFor(absFile);
  if (isUnsafeBackupPath(absFile)) {
    throw new Error(`Refused to write backup ${path.basename(backupPath)}: path is a symlink or not a regular file.`);
  }
  fs.writeFileSync(backupPath, originalText, 'utf8');
  return path.basename(backupPath);
}

function applyBlockTarget({ rootDir, target, mode, dryRun, coreText }) {
  const abs = path.join(rootDir, target.rel);
  const relPosix = target.rel.split(path.sep).join('/');
  const block = renderBlock(coreText);

  if (isSymlink(abs) || hasSymlinkAncestor(rootDir, abs)) {
    return { target: relPosix, status: 'kept', reason: 'Refused to modify symlink path.' };
  }

  if (!fs.existsSync(abs)) {
    if (mode === 'remove') return { target: relPosix, status: 'skip', reason: 'File does not exist.' };
    if (!dryRun) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, `${block}\n`, 'utf8');
    }
    return { target: relPosix, status: 'create', reason: 'Created with Bloody Code rule block.' };
  }

  const stat = fs.lstatSync(abs);
  if (!stat.isFile()) {
    return { target: relPosix, status: 'kept', reason: 'Target exists and is not a regular file.' };
  }

  // Work on the original text, never a normalized copy, so the user's own lines stay byte-for-byte the same.
  const original = readUtf8OrNull(abs);
  if (original === null) return { target: relPosix, status: 'kept', reason: NOT_UTF8_REASON };
  const eol = detectEol(original);
  const localBlock = block.replace(/\n/g, eol);
  const found = findMarkerBlock(original);

  if (found.state === 'malformed') {
    return { target: relPosix, status: 'kept', reason: 'Malformed or duplicate bloody-code markers; left untouched.' };
  }

  if (mode === 'remove') {
    if (found.state === 'none') {
      return { target: relPosix, status: 'skip', reason: 'No Bloody Code block found.' };
    }
    const remaining = cutBlock(original, found);
    const hasUserText = Boolean(remaining.trim());
    if (!dryRun) {
      if (hasUserText) {
        fs.writeFileSync(abs, remaining, 'utf8');
      } else {
        fs.unlinkSync(abs);
      }
    }
    return {
      target: relPosix,
      status: 'remove',
      reason: hasUserText ? 'Removed Bloody Code block; preserved existing content.' : 'Removed file (contained only Bloody Code block).',
    };
  }

  if (found.state === 'none') {
    if (!dryRun) {
      fs.writeFileSync(abs, appendBlock(original, localBlock, eol), 'utf8');
    }
    return { target: relPosix, status: 'append', reason: 'Appended Bloody Code block; preserved existing content.' };
  }

  const currentBlock = original.slice(found.startIdx, found.endIdx);
  if (normalizeNewlines(currentBlock) === block) {
    return { target: relPosix, status: 'skip', reason: 'Already up to date.' };
  }
  if (mode === 'install') {
    return { target: relPosix, status: 'kept', reason: 'Existing Bloody Code block differs; run --update to refresh.' };
  }

  const next = `${original.slice(0, found.startIdx)}${localBlock}${original.slice(found.endIdx)}`;
  if (isUnsafeBackupPath(abs)) {
    return { target: relPosix, status: 'kept', reason: `Refused to write backup ${path.basename(backupPathFor(abs))}: path is a symlink or not a regular file.` };
  }
  let backup = null;
  if (!dryRun) {
    backup = writeBackup(abs, original);
    fs.writeFileSync(abs, next, 'utf8');
  }
  return {
    target: relPosix,
    status: 'update',
    reason: backup ? `Updated Bloody Code block (saved backup ${backup}).` : 'Would update Bloody Code block and save .bak backup.',
  };
}

function applyDedicatedTarget({ rootDir, target, mode, dryRun, coreText }) {
  const abs = path.join(rootDir, target.rel);
  const relPosix = target.rel.split(path.sep).join('/');
  const content = renderDedicatedFile(target, coreText);

  if (isSymlink(abs) || hasSymlinkAncestor(rootDir, abs)) {
    return { target: relPosix, status: 'kept', reason: 'Refused to modify symlink path.' };
  }
  const blocking = findBlockingFile(rootDir, abs);
  if (blocking) return { target: relPosix, status: 'kept', reason: `"${blocking}" exists and is not a folder; left untouched.` };

  if (!fs.existsSync(abs)) {
    if (mode === 'remove') return { target: relPosix, status: 'skip', reason: 'File does not exist.' };
    if (!dryRun) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
    }
    return { target: relPosix, status: 'create', reason: 'Created managed Bloody Code rule file.' };
  }

  const stat = fs.lstatSync(abs);
  if (!stat.isFile()) {
    return { target: relPosix, status: 'kept', reason: 'Target exists and is not a regular file.' };
  }

  const original = readUtf8OrNull(abs);
  if (original === null) return { target: relPosix, status: 'kept', reason: NOT_UTF8_REASON };
  const normalized = normalizeNewlines(original);
  const isManaged = MANAGED_RE.test(normalized);

  if (!isManaged) {
    return { target: relPosix, status: 'kept', reason: 'Existing file is not managed by Bloody Code; left untouched.' };
  }

  if (mode === 'remove') {
    if (!dryRun) {
      fs.unlinkSync(abs);
      pruneEmptyDirs(rootDir, path.dirname(abs));
    }
    return { target: relPosix, status: 'remove', reason: 'Removed managed Bloody Code rule file.' };
  }

  if (normalized === content) {
    return { target: relPosix, status: 'skip', reason: 'Already up to date.' };
  }

  if (mode === 'install') {
    return { target: relPosix, status: 'kept', reason: 'Managed file differs from current template; run --update to refresh.' };
  }

  if (isUnsafeBackupPath(abs)) {
    return { target: relPosix, status: 'kept', reason: `Refused to write backup ${path.basename(backupPathFor(abs))}: path is a symlink or not a regular file.` };
  }
  let backup = null;
  if (!dryRun) {
    backup = writeBackup(abs, original);
    fs.writeFileSync(abs, content, 'utf8');
  }
  return {
    target: relPosix,
    status: 'update',
    reason: backup ? `Updated managed rule file (saved backup ${backup}).` : 'Would update managed rule file and save .bak backup.',
  };
}

function manageRules(targetDir, options = {}) {
  const mode = options.mode;
  if (!['install', 'update', 'remove'].includes(mode)) {
    throw new Error(`Invalid mode: ${mode}`);
  }
  const dryRun = Boolean(options.dryRun);
  const resolved = path.resolve(targetDir || process.cwd());

  let rootStat;
  try {
    rootStat = fs.statSync(resolved);
  } catch (err) {
    throw new Error(`Path not found: ${resolved}`);
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`);
  }

  const coreText = options.coreText ? normalizeNewlines(options.coreText).trim() : loadCoreRule();
  const agentIds = mode === 'remove' && (!options.agents || options.agents === 'auto')
    ? [...VALID_AGENT_IDS]
    : resolveAgentList(resolved, options.agents);

  const actions = [];
  for (const id of agentIds) {
    const target = AGENT_TARGETS[id];
    const action = target.kind === 'block'
      ? applyBlockTarget({ rootDir: resolved, target, mode, dryRun, coreText })
      : applyDedicatedTarget({ rootDir: resolved, target, mode, dryRun, coreText });
    actions.push({ agent: id, ...action });
  }

  return {
    tool: 'bloody-code',
    version: pkg.version,
    testedBloodVersion: 'v0.0.30',
    mode,
    dryRun,
    target: resolved,
    agents: agentIds,
    actions,
  };
}

function formatInstallReport(result) {
  const title = result.dryRun
    ? `Bloody Code v${result.version} — ${result.mode} (dry run, no files changed)`
    : `Bloody Code v${result.version} — ${result.mode}`;
  const lines = [title, `Target: ${result.target}`, ''];
  for (const a of result.actions) {
    lines.push(`  [${a.status.toUpperCase()}] ${a.target} — ${a.reason}`);
  }
  lines.push('');
  const changed = result.actions.filter((a) => ['create', 'append', 'update', 'remove'].includes(a.status)).length;
  const kept = result.actions.filter((a) => a.status === 'kept').length;
  lines.push(`Summary: ${changed} ${result.dryRun ? 'planned change(s)' : 'change(s)'}, ${kept} kept/conflict(s).`);
  if (result.mode !== 'remove') {
    lines.push('Note: Rules point to upstream anomalyco/blood skills/blood/SKILL.md (no stale syntax copy).');
  }
  return lines.join('\n');
}

module.exports = {
  AGENT_TARGETS,
  BLOCK_END,
  BLOCK_START,
  CORE_RULE_PATH,
  MANAGED_MARKER,
  VALID_AGENT_IDS,
  findBlockingFile,
  formatInstallReport,
  hasSymlinkAncestor,
  isSymlink,
  loadCoreRule,
  manageRules,
  normalizeNewlines,
  readUtf8OrNull,
  resolveAgentList,
};

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  CONNECT_TEMPLATES, DATABASES, NATIVE_LANGUAGES, NO_CONNECT_LANGUAGES, NOT_AN_ENGINE, NPM_STACKS, UNTESTED_CALLERS, findManifest, languageOf,
} = require('./stacks.cjs');
const { RACE_LANGUAGES, findRaces } = require('./races.cjs');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'target',
  'build',
  'dist',
  'out',
  '.next',
  '.nuxt',
  '.venv',
  'venv',
  '__pycache__',
  '.gradle',
  '.idea',
  '.vscode',
  '.cache',
  'coverage',
  'vendor',
  '.coderoof',
  '.qodo',
  'bower_components',
  '.svelte-kit',
  '.turbo',
  '.tox',
  'site-packages',
  'Pods',
  'Carthage',
  'DerivedData',
  '.build',
  '.dart_tool',
  '_build',
  'obj',
  '.zig-cache',
  'zig-cache',
]);

const DEFAULT_LIMITS = {
  maxFiles: 5000,
  maxDepth: 20,
  maxReadBytes: 256 * 1024,
  maxManifestDepth: 3,
  maxSampleItems: 12,
};

const TOOLCHAIN_NAMES = ['blood', 'clang', 'lld-link', 'wasm-ld', 'cl', 'wsl'];

const AGENT_CONFIG_TARGETS = [
  { label: 'AGENTS.md', rel: 'AGENTS.md', kind: 'file' },
  { label: 'CLAUDE.md', rel: 'CLAUDE.md', kind: 'file' },
  { label: '.agents/', rel: '.agents', kind: 'dir' },
  { label: '.cursor/rules/', rel: path.join('.cursor', 'rules'), kind: 'dir' },
  { label: '.github/copilot-instructions.md', rel: path.join('.github', 'copilot-instructions.md'), kind: 'file' },
  { label: 'opencode.json', rel: 'opencode.json', kind: 'file' },
  { label: 'opencode.jsonc', rel: 'opencode.jsonc', kind: 'file' },
];

// Names are split into whole words first (see pathTerms), so "AuthController", "user_auth" and
// "auth/" all match "auth", while "AuthorService" does not. Two-word names are listed joined ("signin").
const NEVER_TERMS = new Set([
  'auth', 'authn', 'authz', 'authentication', 'authenticate', 'authenticator', 'authorization', 'authorize', 'authorizer',
  'login', 'logout', 'signin', 'signup', 'signout', 'session', 'sessions', 'oauth', 'oidc', 'saml', 'sso', 'mfa', 'otp', 'totp',
  'jwt', 'rbac', 'acl', 'security', 'credential', 'credentials', 'accesstoken', 'refreshtoken', 'apikey', 'apikeys',
  'crypto', 'crypt', 'cryptography', 'bcrypt', 'scrypt', 'argon', 'hmac', 'cipher', 'encrypt', 'encryption', 'encryptor',
  'decrypt', 'decryption', 'decryptor', 'tls', 'ssl', 'cert', 'certs', 'certificate', 'certificates', 'x509',
  'keypair', 'privatekey', 'secret', 'secrets', 'vault', 'password', 'passwords', 'passwd',
  'payment', 'payments', 'payout', 'payouts', 'refund', 'refunds', 'billing', 'invoice', 'invoices', 'checkout',
  'stripe', 'razorpay', 'paypal', 'webhook', 'webhooks',
]);
const HOT_TERMS = new Set([
  'parse', 'parser', 'lexer', 'tokenizer', 'csv', 'tsv', 'yaml', 'toml', 'xml', 'regex', 'grep', 'searchindex', 'indexer', 'diff',
  'compress', 'compressor', 'decompress', 'decompressor', 'gzip', 'zstd', 'zip', 'tar', 'hash', 'digest', 'logscan', 'scanner',
  'benchmark', 'bench', 'codec', 'encode', 'encoder', 'decode', 'decoder', 'imageresize', 'audio', 'video',
]);
const SPEC_TERMS = new Set([
  'booking', 'bookings', 'reservation', 'reservations', 'schedule', 'schedules', 'scheduler', 'slot', 'slots', 'inventory', 'stock',
  'ledger', 'ledgers', 'queue', 'queues', 'worker', 'workers', 'retry', 'retries', 'lock', 'locks', 'mutex', 'raft', 'consensus',
  'workflow', 'workflows', 'statemachine', 'transfer', 'transfers', 'balance', 'balances', 'idempotent', 'idempotency',
]);
// Word pairs whose parts would otherwise match the lists above with an unrelated meaning.
const UNRELATED_PAIRS = new Set(['zipcode', 'zipcodes', 'serviceworker']);
// Blood cannot render UI, so UI files are never candidates (they are still checked for security names).
const UI_EXT_RE = /\.(?:[jt]sx|vue|svelte|astro|razor|cshtml|blade\.php)$/i;
// Dart, Swift, Kotlin, and C# UI files have no extension of their own, so go by the last word of the name.
const UI_NAME_EXT_RE = /\.(?:dart|swift|kt|java|cs|mm?)$/i;
const UI_NAME_WORDS = new Set(['screen', 'view', 'widget', 'page', 'activity', 'fragment', 'dialog']);
// Scripts such as "retry-build.sh" or "check-lock.ps1" drive other tools; they hold no state worth model checking.
const SCRIPT_EXT_RE = /\.(?:sh|bash|zsh|ps1|psm1)$/i;
const TEST_PATH_RE = /(?:^|\/)(?:tests?|__tests__|spec|e2e|cypress|playwright)(?:\/|$)|(?:^|\/)test[_-][^/]+\.\w+$|[._-](?:test|spec)\.\w+$/i;
// "CsvParserTest.kt", "ShopTests/", "Shop.Tests/" (case matters: "latest.java" and "contests/" are not tests).
const TEST_NAME_RE = /(?:^|[a-z0-9.])Tests?(?:\/|\.(?:java|kt|cs|fs|vb|swift|scala|groovy|php|dart|mm?)$)/;

function toPosix(rel) {
  return rel.split(path.sep).join('/');
}

function splitWords(name) {
  return name
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Every word in the path, plus each adjacent pair joined ("sign", "in" -> "signin").
function pathTerms(rel) {
  const terms = new Set();
  const segments = rel.replace(/\.[^./]+$/, '').split('/');
  for (const segment of segments) {
    const words = splitWords(segment);
    for (let i = 0; i < words.length; i += 1) {
      const pair = i + 1 < words.length ? words[i] + words[i + 1] : null;
      if (pair && UNRELATED_PAIRS.has(pair)) {
        i += 1;
        continue;
      }
      terms.add(words[i]);
      terms.add(words[i].replace(/\d+$/, ''));
      if (pair) terms.add(pair);
    }
  }
  return terms;
}

function isUiFile(rel) {
  if (UI_EXT_RE.test(rel)) return true;
  if (!UI_NAME_EXT_RE.test(rel)) return false;
  const words = splitWords(path.posix.basename(rel).replace(/\.[^.]+$/, ''));
  const last = words[words.length - 1];
  return UI_NAME_WORDS.has(last) || (last === 'controller' && words[words.length - 2] === 'view');
}

function classifyPath(rel) {
  const terms = pathTerms(rel);
  const matches = (list) => [...terms].some((term) => list.has(term));
  if (matches(NEVER_TERMS)) return { never: true, hot: false, spec: false };
  const isUi = isUiFile(rel);
  return { never: false, hot: !isUi && matches(HOT_TERMS), spec: !isUi && !SCRIPT_EXT_RE.test(rel) && matches(SPEC_TERMS) };
}

function readTextSafe(filePath, maxBytes, warnings, relLabel) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    warnings.push(`Could not stat ${relLabel}: ${err.code || err.message}`);
    return null;
  }
  if (!stat.isFile()) return null;
  if (stat.size > maxBytes) {
    warnings.push(`Skipped reading ${relLabel} (${stat.size} bytes exceeds ${maxBytes}-byte limit)`);
    return null;
  }
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    warnings.push(`Could not read ${relLabel}: ${err.code || err.message}`);
    return null;
  }
}

function addUnique(list, value) {
  if (!list.includes(value)) list.push(value);
}

function addSampled(bucket, item, maxItems) {
  bucket.total += 1;
  if (bucket.items.length < maxItems) bucket.items.push(item);
}

function findExecutableOnPath(toolName, env = process.env, platform = process.platform) {
  const pathVal = env.PATH || env.Path || '';
  if (!pathVal) return null;
  const dirs = pathVal.split(path.delimiter).filter(Boolean);
  const exts = platform === 'win32'
    ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
    : [''];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, platform === 'win32' && !path.extname(toolName) ? toolName + ext : toolName);
      try {
        const stat = fs.statSync(candidate);
        if (!stat.isFile()) continue;
        if (platform !== 'win32') {
          fs.accessSync(candidate, fs.constants.X_OK);
        }
        return candidate;
      } catch (err) {
        if (err && err.code !== 'ENOENT' && err.code !== 'ENOTDIR' && err.code !== 'EACCES') {
          continue;
        }
      }
    }
  }
  return null;
}

function probeBloodVersion(binaryPath) {
  try {
    const res = spawnSync(binaryPath, ['--version'], {
      shell: false,
      timeout: 3000,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (res.error || res.status !== 0) return null;
    const line = String(res.stdout || '').trim().split(/\r?\n/)[0];
    return line ? line.slice(0, 80) : null;
  } catch (err) {
    return null;
  }
}

function detectToolchain(options = {}) {
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const probeTool = options.probeTool || ((name) => {
    const foundPath = findExecutableOnPath(name, env, platform);
    if (!foundPath) return { found: false, path: null, version: null };
    const version = name === 'blood' ? probeBloodVersion(foundPath) : null;
    return { found: true, path: foundPath, version };
  });

  const tools = {};
  for (const name of TOOLCHAIN_NAMES) {
    const info = probeTool(name);
    tools[name] = {
      found: Boolean(info && info.found),
      path: info && info.path ? info.path : null,
      version: info && info.version ? info.version : null,
    };
  }

  let status = 'missing';
  let note = 'Blood CLI is not installed on this machine.';
  if (tools.blood.found) {
    if (platform === 'win32') {
      const hasWinToolchain = tools.clang.found && tools['lld-link'].found;
      status = hasWinToolchain ? 'ready-experimental' : 'incomplete';
      note = hasWinToolchain
        ? 'Blood found on Windows (experimental target). Verify MSVC Build Tools & Windows SDK before building.'
        : 'Blood found on Windows, but clang or lld-link is missing (required for native builds).';
    } else {
      status = tools.clang.found ? 'ready' : 'incomplete';
      note = tools.clang.found
        ? 'Blood and clang found.'
        : 'Blood found, but clang is missing (required for native builds).';
    }
  } else if (platform === 'win32' && tools.wsl.found) {
    note = 'Blood is not installed on Windows. WSL is present; Linux inside WSL2 is generally smoother than experimental native Windows if you have free disk space.';
  }

  return {
    platform,
    status,
    note,
    tools,
  };
}

// For package.json pass one dependency name per line; for other manifests the text itself.
function addDatabases(text, databases) {
  for (const [pattern, label] of DATABASES) {
    if (pattern.test(text)) addUnique(databases, label);
  }
}

function inspectPackageJson(text, relLabel, stacks, databases, skipTests, warnings) {
  let pkg;
  try {
    pkg = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    warnings.push(`Invalid JSON in ${relLabel}: ${err.message}`);
    return;
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    warnings.push(`Unexpected JSON shape in ${relLabel}: expected object`);
    return;
  }
  const deps = {
    ...(pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}),
    ...(pkg.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {}),
  };
  const depNames = Object.keys(deps);
  const has = (re) => depNames.some((d) => re.test(d));

  addUnique(stacks, 'Node.js / JS');
  for (const [pattern, label] of NPM_STACKS) {
    if (has(pattern)) addUnique(stacks, label);
  }
  if (has(/^react$|^react-dom$/)) {
    addUnique(skipTests, 'React UI tests (stay in Vitest / Jest / Playwright; Blood cannot execute JS/DOM components)');
  }
  if (has(/^(?:vitest|jest|mocha|playwright|@playwright\/test|cypress)$/)) {
    addUnique(skipTests, 'JS/TS test runner (keep unit/UI/E2E tests in JS/TS)');
  }
  addDatabases(depNames.join('\n'), databases);
}

function inspectManifest(manifest, text, stacks, databases, skipTests) {
  for (const [pattern, label] of manifest.stacks) {
    if (!pattern || pattern.test(text)) addUnique(stacks, label);
  }
  for (const [pattern, advice] of manifest.tests || []) {
    if (!pattern || pattern.test(text)) addUnique(skipTests, advice);
  }
  addDatabases(text, databases);
}

// How each language in the project could call a Blood program, and whether calling code is ready to copy.
function buildConnect(languages) {
  return languages
    .filter(({ name }) => !NO_CONNECT_LANGUAGES.has(name))
    .map(({ name }) => ({ language: name, templates: CONNECT_TEMPLATES[name] || [], untested: UNTESTED_CALLERS.has(name), alreadyNative: NATIVE_LANGUAGES.has(name) }));
}

function detectAgentConfigs(rootDir) {
  const found = [];
  for (const target of AGENT_CONFIG_TARGETS) {
    const abs = path.join(rootDir, target.rel);
    try {
      const stat = fs.lstatSync(abs);
      if (target.kind === 'file' && stat.isFile()) found.push(target.label);
      if (target.kind === 'dir' && stat.isDirectory()) found.push(target.label);
    } catch (err) {
      if (err && err.code !== 'ENOENT') continue;
    }
  }
  return found;
}

function buildVerdict({ stacks, databases, languages, bloodFiles, riskAreas, hotPaths, specCandidates, races, totalFiles, codeFiles }) {
  if (totalFiles === 0) {
    return {
      code: 'empty',
      summary: 'Empty directory — nothing to integrate yet. Only use Blood here if you intentionally want a greenfield pre-alpha experiment.',
    };
  }
  if (bloodFiles > 0) {
    const others = hotPaths.total + specCandidates.total + races.total;
    return {
      code: 'already-blood',
      summary: `Already contains ${bloodFiles} Blood file(s). Use anomalyco/blood's official skills/blood/SKILL.md directly for coding help; keep pre-alpha and unaudited-crypto warnings active.${others ? ` ${others} more place(s) where Blood might fit are listed below.` : ''}`,
    };
  }
  if (codeFiles === 0) {
    return {
      code: 'skip',
      summary: 'No source code in a language Bloody Code knows, so there is nothing to judge. This is not a "no" to Blood; check the project yourself.',
    };
  }
  if (hotPaths.total > 0 || specCandidates.total > 0 || races.total > 0) {
    const extras = riskAreas.total > 0 ? ` Keep Blood strictly out of ${riskAreas.total} sensitive file(s).` : '';
    return {
      code: 'maybe',
      summary: `Blood might fit in isolated parts of this project: ${hotPaths.total} hot-path file(s), ${specCandidates.total} state/concurrency spec candidate(s), ${races.total} possible race(s) seen in the code. Measure your current code first. Do NOT use Blood for the main app, its UI, or its database tests.${extras}`,
    };
  }
  const label = (stacks.length ? stacks : languages.map((l) => l.name)).join(' / ');
  return {
    code: 'skip',
    summary: `No clear place for Blood in this ${label} project${databases.length ? ` (${databases.join(', ')})` : ''}, going by file names and simple code patterns. Stay in the existing stack unless a benchmark proves a CPU-heavy bottleneck.`,
  };
}

function scanProject(targetDir, options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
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

  const warnings = [];
  const stacks = [];
  const databases = [];
  const skipTests = [];
  const riskAreas = { total: 0, items: [] };
  const hotPaths = { total: 0, items: [] };
  const specCandidates = { total: 0, items: [] };
  const races = { total: 0, items: [] };
  const languageCounts = new Map();
  let totalFiles = 0;
  let codeFiles = 0;
  let skippedSymlinks = 0;
  let skippedDeepDirs = 0;
  let firstDeepDir = null;
  let truncated = false;
  let bloodFiles = 0;

  function walk(dir, depth) {
    if (truncated) return;
    if (depth > limits.maxDepth) {
      skippedDeepDirs += 1;
      if (!firstDeepDir) firstDeepDir = toPosix(path.relative(resolved, dir));
      return;
    }
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      warnings.push(`Could not read directory ${toPosix(path.relative(resolved, dir)) || '.'}: ${err.code || err.message}`);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (totalFiles >= limits.maxFiles) {
        truncated = true;
        break;
      }
      const abs = path.join(dir, entry.name);
      const rel = toPosix(path.relative(resolved, abs));

      if (entry.isSymbolicLink()) {
        skippedSymlinks += 1;
        continue;
      }
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(abs, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;

      totalFiles += 1;
      const lowerName = entry.name.toLowerCase();

      if (lowerName.endsWith('.blood') || lowerName === 'package.blood' || lowerName === 'workspace.blood') {
        bloodFiles += 1;
        addUnique(stacks, 'Blood');
      }

      if (depth <= limits.maxManifestDepth) {
        if (lowerName === 'package.json') {
          const text = readTextSafe(abs, limits.maxReadBytes, warnings, rel);
          if (text !== null) inspectPackageJson(text, rel, stacks, databases, skipTests, warnings);
        } else {
          const manifest = findManifest(lowerName);
          const text = manifest ? readTextSafe(abs, limits.maxReadBytes, warnings, rel) : null;
          if (text !== null) inspectManifest(manifest, text, stacks, databases, skipTests);
        }
      }

      if (lowerName === 'docker-compose.yml' || lowerName === 'docker-compose.yaml' || lowerName === 'compose.yml' || lowerName === 'compose.yaml') {
        const text = readTextSafe(abs, limits.maxReadBytes, warnings, rel);
        if (text !== null) addDatabases(text, databases);
      }

      const language = languageOf(lowerName);
      if (language) {
        codeFiles += 1;
        languageCounts.set(language, (languageCounts.get(language) || 0) + 1);
      }
      if (language && !TEST_PATH_RE.test(rel) && !TEST_NAME_RE.test(rel)) {
        const kind = classifyPath(rel);
        if (kind.never) addSampled(riskAreas, rel, limits.maxSampleItems);
        if (kind.hot) addSampled(hotPaths, rel, limits.maxSampleItems);
        if (kind.spec) addSampled(specCandidates, rel, limits.maxSampleItems);
        if (!kind.never && RACE_LANGUAGES.has(language)) {
          const text = readTextSafe(abs, limits.maxReadBytes, warnings, rel);
          for (const found of text === null ? [] : findRaces(text, language)) addSampled(races, { file: rel, ...found }, limits.maxSampleItems);
        }
      }
    }
  }

  walk(resolved, 0);

  const engines = databases.filter((name) => !NOT_AN_ENGINE.has(name));
  if (engines.length) {
    addUnique(skipTests, `${engines.join(' / ')} query tests (Blood cannot stand in for a database; keep these against the real engine)`);
  }
  if (truncated) {
    warnings.push(`Scan stopped at maxFiles=${limits.maxFiles}. Counts reflect scanned files only.`);
  }
  if (skippedDeepDirs > 0) {
    warnings.push(`Skipped ${skippedDeepDirs} folder(s) nested deeper than maxDepth=${limits.maxDepth} (first: ${firstDeepDir}). Files inside were not checked.`);
  }

  const agentConfigs = detectAgentConfigs(resolved);
  const toolchain = detectToolchain(options.toolchainOptions);
  const languages = [...languageCounts]
    .map(([name, files]) => ({ name, files }))
    .sort((a, b) => b.files - a.files || a.name.localeCompare(b.name));
  const verdict = buildVerdict({ stacks, databases, languages, bloodFiles, riskAreas, hotPaths, specCandidates, races, totalFiles, codeFiles });

  return {
    tool: 'bloody-code',
    version: '0.1.0',
    testedBloodVersion: 'v0.0.30',
    target: resolved,
    stats: {
      filesScanned: totalFiles,
      codeFiles,
      skippedSymlinks,
      skippedDeepDirs,
      truncated,
    },
    languages,
    stacks,
    databases,
    agentConfigs,
    toolchain,
    verdict,
    skipTests,
    connect: buildConnect(languages),
    candidates: {
      hotPaths,
      specCandidates,
      races,
    },
    doNotUseBlood: riskAreas,
    warnings,
  };
}

module.exports = {
  DEFAULT_LIMITS,
  IGNORED_DIRS,
  TOOLCHAIN_NAMES,
  detectToolchain,
  findExecutableOnPath,
  scanProject,
};

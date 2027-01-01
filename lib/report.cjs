'use strict';

const { KINDS } = require('./races.cjs');

function formatSampleList(bucket, emptyText) {
  if (!bucket || bucket.total === 0) return `  - ${emptyText}`;
  const lines = bucket.items.map((item) => `  - ${item}`);
  if (bucket.total > bucket.items.length) {
    lines.push(`  - ... and ${bucket.total - bucket.items.length} more`);
  }
  return lines.join('\n');
}

function formatReport(result) {
  const lines = [];
  lines.push(`Bloody Code v${result.version} — Blood Fit Report (read-only)`);
  lines.push(`Target: ${result.target}`);
  lines.push(`Scanned: ${result.stats.filesScanned} file(s)${result.stats.truncated ? ' [truncated]' : ''}${result.stats.skippedSymlinks ? `, ${result.stats.skippedSymlinks} symlink(s) skipped` : ''}`);
  lines.push('');

  lines.push(`VERDICT [${result.verdict.code.toUpperCase()}]: ${result.verdict.summary}`);
  lines.push('');

  lines.push(`Languages: ${result.languages.length ? result.languages.map((l) => `${l.name} (${l.files})`).join(', ') : 'none recognised'}`);
  lines.push(`Stacks: ${result.stacks.length ? result.stacks.join(', ') : 'none detected'}`);
  lines.push(`Databases: ${result.databases.length ? result.databases.join(', ') : 'none detected'}`);
  lines.push(`Agent configs: ${result.agentConfigs.length ? result.agentConfigs.join(', ') : 'none detected'}`);
  lines.push('');

  lines.push('Local toolchain:');
  const toolEntries = Object.entries(result.toolchain.tools).map(([name, info]) => {
    const label = info.found ? (info.version ? `found (${info.version})` : 'found') : 'missing';
    return `  - ${name}: ${label}`;
  });
  lines.push(...toolEntries);
  lines.push(`  Note: ${result.toolchain.note}`);
  lines.push('');

  lines.push('Maybe — hot-path candidates (benchmark baseline first; single source of truth via CLI or Wasm):');
  lines.push(formatSampleList(result.candidates.hotPaths, 'None detected.'));
  lines.push('');

  lines.push('Maybe — design-time model-check candidates (check races/states before coding in native stack):');
  lines.push(formatSampleList(result.candidates.specCandidates, 'None detected.'));
  lines.push('');

  if (result.candidates.races.total) {
    lines.push('Maybe — possible races seen in the code (a hint from text patterns, not proof; read the code yourself):');
    lines.push(formatSampleList({ ...result.candidates.races, items: result.candidates.races.items.map((r) => `${r.file}:${r.line} ${r.name} — ${KINDS[r.kind]}.`) }, ''));
    lines.push('  Try one in a small model with --add spec, then fix it in your own code and add a real test.');
    lines.push('');
  }

  lines.push('How this project could call Blood:');
  lines.push(formatConnect(result.connect));
  if (result.connect.length) lines.push('  Add a working starter to this project: --add sidecar, --add wasm, or --add spec (never overwrites a file)');
  lines.push('');

  lines.push('Skip Blood here (keep native tests):');
  if (result.skipTests.length) {
    for (const item of result.skipTests) lines.push(`  - ${item}`);
  } else {
    lines.push('  - None flagged from manifests (still never duplicate business logic just to test in Blood).');
  }
  lines.push('');

  lines.push('Do NOT use Blood here (security / auth / payments):');
  lines.push(formatSampleList(result.doNotUseBlood, 'None detected by path name (manual review still required).'));
  lines.push('');

  if (result.warnings.length) {
    lines.push('Warnings:');
    for (const w of result.warnings) lines.push(`  - ${w}`);
    lines.push('');
  }

  lines.push(`Reference: upstream Blood skill https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md (tested baseline: ${result.testedBloodVersion})`);
  lines.push('Safety note: Blood is pre-alpha (no back-compat before 1.0) and its crypto/TLS bindings are unaudited.');

  return lines.join('\n');
}

function formatConnect(connect) {
  if (!connect.length) return '  - Nothing to connect yet.';
  return connect.map(({ language, templates, untested, alreadyNative }) => {
    const ready = templates.length ? `ready-made calling code${untested ? ' (UNTESTED)' : ''} in ${templates.join(', ')}` : 'no ready-made calling code yet; start the Blood program as a subprocess';
    return `  - ${language}: ${ready}${alreadyNative ? ' (already compiled, so Blood may gain nothing here)' : ''}`;
  }).join('\n');
}

module.exports = { formatReport };
